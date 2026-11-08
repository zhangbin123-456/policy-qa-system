import { describe, test, expect } from "bun:test";
import { Pool } from "pg";
import { createApp } from "../src/app";

/**
 * backend-testing 执行器 · 单后端韧性缺口：DB 故障 → 503 JSON（审查类别①）。
 * 构造：注入 query 必抛的 Pool（连接拒绝同形态）→ createApp →
 * 列表/详情均回 503 + 契约错误体，且不泄漏 500。
 */
function brokenPool(): Pool {
  const p = new Pool({ host: "127.0.0.1", port: 1, database: "postgres" });
  // 覆盖 query 强制抛错：不走真实连接（确定性、无 3s 连接超时等待）
  (p as unknown as { query: Pool["query"] }).query = async () => {
    throw new Error("connection refused (injected)");
  };
  return p;
}

describe("单后端韧性：DB 故障 → 503（backend-testing 缺口闭环）", () => {
  test("列表接口 DB 故障回 503 + 错误体", async () => {
    const app = createApp(brokenPool());
    const res = await app.request("/policies");
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ error: "服务暂时不可用，请稍后重试" });
  });

  test("详情接口 DB 故障回 503 + 错误体", async () => {
    const app = createApp(brokenPool());
    const res = await app.request(
      "/policies/" + encodeURIComponent("郑政〔2025〕14号"));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ error: "服务暂时不可用，请稍后重试" });
  });

  test("对照：001 validity 路由同故障形态（同 app 内横切一致性）", async () => {
    const app = createApp(brokenPool());
    const res = await app.request("/policy-validity/cards");
    expect(res.status).toBe(503);
  });
});
