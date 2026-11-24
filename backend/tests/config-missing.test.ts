import { describe, expect, test } from "bun:test";
import { Pool } from "pg";
import { createApp } from "../src/app";
import { LlmGateway } from "../src/services/llm-gateway";
import { QA_SYSTEM_PROMPT, type RetrieverResult } from "../src/services/qa-service";

/**
 * 008 裁决 4（2026-11-24 用户裁决）RED→GREEN：
 * 模型密钥全部缺失（gateway 零通道）时，问答 MUST 发 error 缺配提示——
 * 而非降级卡（降级卡语义=临时故障，缺配是配置问题，修复前永远不可用，
 * 用户应得到「缺哪个环节」的明确提示）。
 * 装配层测试（LEARNINGS 002：卡住装配点——hasProviders 必须由 app.ts 注入）。
 */

function hit(): RetrieverResult {
  return {
    doc_no: "郑政〔2025〕14号",
    title: "郑州市住房公积金提取管理办法",
    status: "现行有效",
    score: 0.8,
    clause: "第五条",
    excerpt: "租房提取公积金的，应当提供……",
    source_url: "https://example.com/sample",
    needs_disclaimer: false,
    publish_date: "2025-01-01",
    repeal_date: null,
    validity_note: null,
    supersedes: null,
    issuing_org: "郑州市人民政府办公厅",
  };
}

function parseSse(text: string): { type: string; message?: string }[] {
  return text
    .split("\n\n")
    .filter((block) => block.startsWith("data:"))
    .map((block) => JSON.parse(block.slice(5).trim()));
}

describe("缺配提示（gateway 零通道）", () => {
  test("装配层：POST /qa 事件序列含 error 且消息明示配置缺失", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port: 1,
      user: "u",
      password: "p",
      database: "d",
      connectionTimeoutMillis: 500,
    });
    const app = createApp(pool, {
      qaGateway: new LlmGateway({ providers: [], systemPrompt: QA_SYSTEM_PROMPT }),
      qaRetrieve: async () => [hit()],
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: "租房提取公积金需要什么材料",
        session_id: "s1",
      }),
    });
    expect(res.status).toBe(200);
    const events = parseSse(await res.text());
    const err = events.find((e) => e.type === "error");
    expect(err).toBeDefined();
    expect(err!.message).toContain("配置缺失");
  });

  test("回归：非缺配的生成失败仍走 degrade（FR-009 降级卡契约不变）", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port: 1,
      user: "u",
      password: "p",
      database: "d",
      connectionTimeoutMillis: 500,
    });
    // 有通道但通道全失败（如模型故障）：仍应降级卡，非缺配 error
    const app = createApp(pool, {
      qaGateway: new LlmGateway({
        providers: [
          {
            name: "qwen-plus",
            model: "qwen-plus",
            baseUrl: "http://127.0.0.1:1",
            apiKey: "sk-fake",
          },
        ],
        systemPrompt: QA_SYSTEM_PROMPT,
      }),
      qaRetrieve: async () => [hit()],
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取公积金需要什么材料" }),
    });
    const events = parseSse(await res.text());
    expect(events.some((e) => e.type === "degrade")).toBe(true);
    expect(events.some((e) => e.type === "error")).toBe(false);
  });

  test("缺配优先级：检索失败也不得吞掉缺配提示（code-review 2026-11-24）", async () => {
    const pool = new Pool({
      host: "127.0.0.1",
      port: 1,
      user: "u",
      password: "p",
      database: "d",
      connectionTimeoutMillis: 500,
    });
    // 全密钥缺失场景：rag embedding 同样失败 → 检索会抛「检索服务不可用」；
    // 缺配检查必须在检索之前，用户才拿得到真正的缺配提示
    const app = createApp(pool, {
      qaGateway: new LlmGateway({ providers: [], systemPrompt: QA_SYSTEM_PROMPT }),
      qaRetrieve: async () => {
        throw new Error("embedding 全部通道失败");
      },
    });
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取公积金需要什么材料" }),
    });
    const events = parseSse(await res.text());
    const err = events.find((e) => e.type === "error");
    expect(err).toBeDefined();
    expect(err!.message).toContain("配置缺失");
  });
});
