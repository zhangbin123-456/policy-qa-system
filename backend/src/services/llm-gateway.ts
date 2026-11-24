/**
 * llm-gateway：生成网关抽象（FR-009）。
 *
 * - 主备模型配置：按 providers 顺序尝试，失败（非 2xx / 网络错误 / 超时）自动切下一通道。
 * - 30 秒超时中断（可配置）：AbortController 中止挂起请求，视作该通道失败。
 * - 稳定 system 前缀：systemPrompt 构造时注入，每次调用逐字节复用（DeepSeek
 *   上下文缓存命中红利，plan.md R6 缓解）。
 * - 全部通道失败抛 LlmGatewayError，由 qa-service 捕获转 001 契约 §4 降级卡片。
 */
export interface ProviderConfig {
  name: string;
  model: string;
  baseUrl: string;
  apiKey: string;
}

export interface GenerateResult {
  text: string;
  provider: string;
}

export interface LlmGatewayOptions {
  providers: ProviderConfig[]; // [0]=主，其余=备
  systemPrompt: string;
  timeoutMs?: number; // 默认 30000
  fetchFn?: typeof fetch;
}

export class LlmGatewayError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmGatewayError";
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;

export class LlmGateway {
  private providers: ProviderConfig[];
  private systemPrompt: string;
  private timeoutMs: number;
  private fetchFn: typeof fetch;

  /** 可用通道数（008 裁决 4：零通道=密钥缺配，问答须发缺配提示） */
  get providerCount(): number {
    return this.providers.length;
  }

  constructor(opts: LlmGatewayOptions) {
    this.providers = opts.providers;
    this.systemPrompt = opts.systemPrompt;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = opts.fetchFn ?? fetch;
  }

  async generate(userContent: string): Promise<GenerateResult> {
    if (this.providers.length === 0) {
      throw new LlmGatewayError("未配置生成通道（LLM_PRIMARY 等缺失）");
    }
    let lastError: unknown = null;
    for (const p of this.providers) {
      try {
        const text = await this.call(p, userContent);
        return { text, provider: p.name };
      } catch (e) {
        lastError = e;
      }
    }
    throw new LlmGatewayError(
      `全部生成通道失败：${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
  }

  /**
   * 流式生成（FR-011 首字符 <2s 依赖真流式）。
   * 切换语义：首字节前失败 → 自动切下一通道；已 yield 增量后失败 → 直接抛
   * （避免前端已收到部分 delta 后重发另一通道的完整答案）。
   */
  async *generateStream(
    userContent: string,
    externalSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    if (this.providers.length === 0) {
      throw new LlmGatewayError("未配置生成通道（LLM_PRIMARY 等缺失）");
    }
    let lastError: unknown = null;
    for (const p of this.providers) {
      try {
        const it = this.callStream(p, userContent, externalSignal);
        const first = await it.next();
        if (first.done) return;
        yield first.value;
        yield* it;
        return;
      } catch (e) {
        lastError = e;
      }
    }
    throw new LlmGatewayError(
      `全部生成通道失败：${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
  }

  private async *callStream(
    p: ProviderConfig,
    userContent: string,
    externalSignal?: AbortSignal,
  ): AsyncGenerator<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const onExternalAbort = () => ctrl.abort(); // 客户端断连 → 取消上游请求
    externalSignal?.addEventListener("abort", onExternalAbort);
    try {
      const res = await this.fetchFn(`${p.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${p.apiKey}`,
        },
        body: JSON.stringify({
          model: p.model,
          messages: [
            { role: "system", content: this.systemPrompt },
            { role: "user", content: userContent },
          ],
          stream: true,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${p.name}`);
      }
      if (!res.body) {
        throw new Error(`无响应体 from ${p.name}`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let gotAny = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n"); // 审查 M-5：CRLF 归一
        let idx: number;
        while ((idx = buf.indexOf("\n\n")) !== -1) {
          const raw = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          for (const line of raw.split("\n")) {
            if (!line.startsWith("data:")) continue;
            const data = line.slice(5).trim();
            if (data === "[DONE]") {
              if (!gotAny) throw new Error(`空流 from ${p.name}`); // 审查 M-5
              return;
            }
            try {
              const j = JSON.parse(data) as {
                choices?: { delta?: { content?: string } }[];
              };
              const c = j.choices?.[0]?.delta?.content;
              if (typeof c === "string" && c) {
                gotAny = true;
                yield c;
              }
            } catch {
              // 坏行忽略（SSE 心跳/注释行）
            }
          }
        }
      }
      if (!gotAny) {
        throw new Error(`空流 from ${p.name}`); // 审查 M-5：200 空流视作失败（切备）
      }
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    }
  }

  private async call(p: ProviderConfig, userContent: string): Promise<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      const res = await this.fetchFn(`${p.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${p.apiKey}`,
        },
        body: JSON.stringify({
          model: p.model,
          messages: [
            { role: "system", content: this.systemPrompt },
            { role: "user", content: userContent },
          ],
          stream: false,
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} from ${p.name}`);
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = data.choices?.[0]?.message?.content;
      if (typeof text !== "string") {
        throw new Error(`空响应 from ${p.name}`);
      }
      return text;
    } finally {
      clearTimeout(timer);
    }
  }
}
