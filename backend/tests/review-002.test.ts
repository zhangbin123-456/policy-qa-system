import { describe, expect, test } from "bun:test";
import type { Pool } from "pg";
import { createApp, parseProviderSpec, parseThreshold } from "../src/app";
import { LlmGateway } from "../src/services/llm-gateway";
import { QA_SYSTEM_PROMPT } from "../src/services/qa-service";

// 审查 I-1 回归：断连取消链在生产装配处断裂（generate 适配器曾丢弃 signal）
// 审查 I-2 回归：检索失败必须走 error 事件，不得裸抛断流

describe("app 装配层（审查修复回归）", () => {
  const HIT = {
    doc_no: "郑政〔2025〕14号",
    title: "提取办法",
    status: "现行有效",
    score: 0.9,
    clause: "第五条",
    excerpt: "原文",
    source_url: "https://x",
    needs_disclaimer: false,
    publish_date: "2025-01-01",
    repeal_date: null,
    validity_note: null,
    supersedes: null,
  };

  test("I-1：断连 signal 从路由透传到 gateway fetch（上游 LLM 请求被取消）", async () => {
    let aborted = false;
    const gateway = new LlmGateway({
      providers: [{ name: "p", model: "m", baseUrl: "https://p.example.com", apiKey: "k" }],
      systemPrompt: "s",
      fetchFn: (url, init) =>
        new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          });
          // 挂起：模拟 LLM 流未返回（首字节前）
        }),
    });
    const app = createApp({} as Pool, {
      qaGateway: gateway,
      qaRetrieve: async () => [HIT],
      qaThreshold: 0.1,
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取" }),
    });
    const reader = res.body!.getReader();
    await reader.read(); // 读到 start 事件
    await reader.cancel(); // 断连 → onAbort → ctrl.abort → gateway fetch signal
    await Bun.sleep(50);
    expect(aborted).toBe(true);
  });

  test("I-2：检索抛错 → error 事件（契约事件而非裸抛断流）", async () => {
    const gateway = new LlmGateway({
      providers: [{ name: "p", model: "m", baseUrl: "https://p.example.com", apiKey: "k" }],
      systemPrompt: "s",
      fetchFn: async () => new Response("{}", { status: 200 }),
    });
    const app = createApp({} as Pool, {
      qaGateway: gateway,
      qaRetrieve: async () => {
        throw new Error("检索服务 HTTP 500");
      },
      qaThreshold: 0.1,
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取" }),
    });
    const text = await res.text();
    const events = text
      .split("\n\n")
      .filter((b) => b.startsWith("data:"))
      .map((b) => JSON.parse(b.slice(5).trim()));
    expect(events.map((e) => e.type)).toEqual(["start", "error", "done"]);
    expect(events[1].message).toContain("检索");
  });

  test("I-4：system 前缀含 R2 层级指令（郑州优先 + 注明层级差异）", () => {
    expect(QA_SYSTEM_PROMPT).toContain("优先引用郑州版并注明层级差异");
  });

  test("评测修复：system 前缀含废止/修订声明指令（陷阱题拦截，评测标定 2026-11-10）", () => {
    expect(QA_SYSTEM_PROMPT).toContain("已废止");
    expect(QA_SYSTEM_PROMPT).toContain("不得将其作为现行政策依据");
    expect(QA_SYSTEM_PROMPT).toContain("禁止在答案中给出任何");
  });

  test("评测修复：system 前缀含数字-引用一致性指令（评测标定 2026-11-11）", () => {
    expect(QA_SYSTEM_PROMPT).toContain("每个数字必须来自");
    expect(QA_SYSTEM_PROMPT).toContain("改引");
  });

  test("M-6：parseThreshold 非数字回退标定值 0.43（NaN 会使阈值兜底恒失效）", () => {
    expect(parseThreshold("0.3")).toBe(0.3);
    expect(parseThreshold("abc")).toBe(0.43);
    expect(parseThreshold(undefined)).toBe(0.43);
    expect(parseThreshold("")).toBe(0.43);
    expect(parseThreshold("0")).toBe(0); // "0"=合法禁用值（审查 N-5 补断言）
  });

  test("M-2：JSON 字面 null body 走空输入校验（不裸抛）", async () => {
    const app = createApp({} as Pool, {
      qaGateway: new LlmGateway({
        providers: [{ name: "p", model: "m", baseUrl: "https://p.example.com", apiKey: "k" }],
        systemPrompt: "s",
      }),
      qaRetrieve: async () => [HIT],
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "null",
    });
    const text = await res.text();
    const events = text
      .split("\n\n")
      .filter((b) => b.startsWith("data:"))
      .map((b) => JSON.parse(b.slice(5).trim()));
    expect(events.map((e) => e.type)).toEqual(["start", "error"]);
    expect(events[1].message).toBe("请输入政策问题");
  });
});
