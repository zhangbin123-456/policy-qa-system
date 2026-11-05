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
