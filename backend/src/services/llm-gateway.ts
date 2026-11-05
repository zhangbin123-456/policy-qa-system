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

  constructor(opts: LlmGatewayOptions) {
    this.providers = opts.providers;
    this.systemPrompt = opts.systemPrompt;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = opts.fetchFn ?? fetch;
  }

  async generate(userContent: string): Promise<GenerateResult> {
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
