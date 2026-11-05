import { describe, expect, test } from "bun:test";
import { LlmGateway, type ProviderConfig } from "../src/services/llm-gateway";

// T004 验证（FR-009）：主备切换 / 30s 超时中断 / 正常调用返回 / 稳定 system 前缀

const SYSTEM = "你是郑州政策问答助手，答案必须带引用标记。";
const USER = "租房提取公积金需要什么材料";

const PRIMARY: ProviderConfig = {
  name: "primary",
  model: "primary-model",
  baseUrl: "https://primary.example.com/v1",
  apiKey: "pk-1",
};
const BACKUP: ProviderConfig = {
  name: "backup",
  model: "backup-model",
  baseUrl: "https://backup.example.com/v1",
  apiKey: "pk-2",
};

type FetchCall = { url: string; body: Record<string, unknown> };

function okFetch(text: string) {
  return async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(
      JSON.stringify({ choices: [{ message: { content: text } }] }),
      { status: 200 },
    );
  };
}

let calls: FetchCall[] = [];

describe("llm-gateway 生成网关", () => {
  test("正常调用返回文本，走主通道", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      fetchFn: okFetch("答案正文"),
    });
    const r = await gw.generate(USER);
    expect(r.text).toBe("答案正文");
    expect(r.provider).toBe("primary");
    expect(calls).toHaveLength(1);
  });

  test("请求体含稳定 system 前缀 + 用户内容 + 模型名", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY],
      systemPrompt: SYSTEM,
      fetchFn: okFetch("x"),
    });
    await gw.generate(USER);
    expect(calls[0].url).toBe("https://primary.example.com/v1/chat/completions");
    expect(calls[0].body.model).toBe("primary-model");
    const messages = calls[0].body.messages as { role: string; content: string }[];
    expect(messages[0]).toEqual({ role: "system", content: SYSTEM });
    expect(messages[1]).toEqual({ role: "user", content: USER });
  });

  test("主通道 500 → 自动切备通道", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      fetchFn: async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        if (String(url).startsWith("https://primary.")) {
          return new Response("{}", { status: 500 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "备用答案" } }] }),
          { status: 200 },
        );
      },
    });
    const r = await gw.generate(USER);
    expect(r.text).toBe("备用答案");
    expect(r.provider).toBe("backup");
    expect(calls.map((c) => c.url)).toEqual([
      "https://primary.example.com/v1/chat/completions",
      "https://backup.example.com/v1/chat/completions",
    ]);
  });

  test("主通道超时 → 中断并切备（timeoutMs 可注入缩短验证）", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      timeoutMs: 100,
      fetchFn: async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        if (String(url).startsWith("https://primary.")) {
          // 挂起直到被 abort（模拟超时）
          return new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: "备用答案" } }] }),
          { status: 200 },
        );
      },
    });
    const r = await gw.generate(USER);
    expect(r.provider).toBe("backup");
    expect(calls).toHaveLength(2);
  });

  test("全部通道失败 → 抛错（qa-service 转 degrade）", async () => {
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      fetchFn: async () => new Response("{}", { status: 503 }),
    });
    await expect(gw.generate(USER)).rejects.toThrow();
  });
});

// ---- 流式生成（T006 主链路消费；FR-011 首字符 <2s 依赖真流式） ----

function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const chunk of chunks) c.enqueue(enc.encode(chunk));
      c.close();
    },
  });
}

function streamFetch(chunks: string[]) {
  return async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(sseStream(chunks), { status: 200 });
  };
}

describe("llm-gateway 流式生成", () => {
  test("SSE 流解析为字符增量（data 行 + [DONE] 终止）", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY],
      systemPrompt: SYSTEM,
      fetchFn: streamFetch([
        'data: {"choices":[{"delta":{"content":"结论："}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"可以提取。"}}]}\n\n',
        "data: [DONE]\n\n",
      ]),
    });
    const chunks: string[] = [];
    for await (const c of gw.generateStream(USER)) chunks.push(c);
    expect(chunks).toEqual(["结论：", "可以提取。"]);
    // 流式请求体 stream: true
    expect(calls[0].body.stream).toBe(true);
  });

  test("流式主通道失败 → 自动切备通道", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      fetchFn: async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        if (String(url).startsWith("https://primary.")) {
          return new Response("{}", { status: 500 });
        }
        return new Response(
          sseStream(['data: {"choices":[{"delta":{"content":"备用"}}]}\n\n', "data: [DONE]\n\n"]),
          { status: 200 },
        );
      },
    });
    const chunks: string[] = [];
    for await (const c of gw.generateStream(USER)) chunks.push(c);
    expect(chunks).toEqual(["备用"]);
    expect(calls).toHaveLength(2);
  });

  test("主通道 200 空流 → 视作失败切备（审查 M-5）", async () => {
    calls = [];
    const gw = new LlmGateway({
      providers: [PRIMARY, BACKUP],
      systemPrompt: SYSTEM,
      fetchFn: async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
        if (String(url).startsWith("https://primary.")) {
          return new Response(sseStream(["data: [DONE]\n\n"]), { status: 200 });
        }
        return new Response(
          sseStream(['data: {"choices":[{"delta":{"content":"备用"}}]}\n\n', "data: [DONE]\n\n"]),
          { status: 200 },
        );
      },
    });
    const chunks: string[] = [];
    for await (const c of gw.generateStream(USER)) chunks.push(c);
    expect(chunks).toEqual(["备用"]);
  });

  test("CRLF 分隔的 SSE 正常解析（审查 M-5）", async () => {
    const gw = new LlmGateway({
      providers: [PRIMARY],
      systemPrompt: SYSTEM,
      fetchFn: async () =>
        new Response(
          sseStream(['data: {"choices":[{"delta":{"content":"甲"}}]}\r\n\r\n', "data: [DONE]\r\n\r\n"]),
          { status: 200 },
        ),
    });
    const chunks: string[] = [];
    for await (const c of gw.generateStream(USER)) chunks.push(c);
    expect(chunks).toEqual(["甲"]);
  });
});
