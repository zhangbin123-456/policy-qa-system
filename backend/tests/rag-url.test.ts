import { describe, test, expect } from "bun:test";
import { Pool } from "pg";
import { createApp } from "../src/app";
import { LlmGateway } from "../src/services/llm-gateway";
import { QA_SYSTEM_PROMPT } from "../src/services/qa-service";

/**
 * 008 T008 RED→GREEN：RAG_URL env 装配。
 * 容器化：backend 容器内必须以服务名访问 rag（127.0.0.1:8100 是容器自身），
 * 默认值保持本机开发语义不变；env RAG_URL 优先于默认。
 * 注意：裁决 4 起缺配检查前置——测试须注入假通道（gateway 零通道会
 * 跳过检索直接发缺配 error，检索 URL 断言落空）。
 */
const FAKE_GATEWAY = new LlmGateway({
  providers: [
    { name: "fake", model: "fake", baseUrl: "http://127.0.0.1:1", apiKey: "sk-fake" },
  ],
  systemPrompt: QA_SYSTEM_PROMPT,
});
describe("RAG_URL 装配", () => {
  test("env RAG_URL 生效：检索请求打到 env 地址而非默认 127.0.0.1", async () => {
    const old = process.env.RAG_URL;
    process.env.RAG_URL = "http://rag:8100";
    let captured = "";
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: unknown) => {
      captured = String(input);
      return new Response(JSON.stringify({ hits: [] }), { status: 200 });
    }) as typeof fetch;
    try {
      const pool = new Pool({
        host: "127.0.0.1",
        port: 1,
        user: "u",
        password: "p",
        database: "d",
        connectionTimeoutMillis: 500,
      });
      const app = createApp(pool, { qaGateway: FAKE_GATEWAY });
      const res = await app.request("/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "公积金提取条件" }),
      });
      expect(res.status).toBe(200);
      expect(captured).toBe("http://rag:8100/retrieve");
    } finally {
      globalThis.fetch = realFetch;
      if (old === undefined) delete process.env.RAG_URL;
      else process.env.RAG_URL = old;
    }
  });

  test("RAG_URL 尾斜杠剥除：不产生双斜杠 404（code-review 2026-11-24）", async () => {
    const old = process.env.RAG_URL;
    process.env.RAG_URL = "http://rag:8100/";
    let captured = "";
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: unknown) => {
      captured = String(input);
      return new Response(JSON.stringify({ hits: [] }), { status: 200 });
    }) as typeof fetch;
    try {
      const pool = new Pool({
        host: "127.0.0.1",
        port: 1,
        user: "u",
        password: "p",
        database: "d",
        connectionTimeoutMillis: 500,
      });
      const app = createApp(pool, { qaGateway: FAKE_GATEWAY });
      await app.request("/qa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "公积金提取条件" }),
      });
      expect(captured).toBe("http://rag:8100/retrieve");
    } finally {
      globalThis.fetch = realFetch;
      if (old === undefined) delete process.env.RAG_URL;
      else process.env.RAG_URL = old;
    }
  });
});
