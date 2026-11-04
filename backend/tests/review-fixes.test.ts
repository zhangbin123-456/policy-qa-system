import { describe, test, expect } from "bun:test";
import { Pool } from "pg";
import { createApp } from "../src/app";
import { policyValidityRoutes } from "../src/routes/policy-validity";

// 审查修复批次 B：I2（DB 故障 503）/ I6（CORS）/ m10（top_k 边界）
describe("审查修复批次 B", () => {
  test("I2: pool 抛错时返回 503 而非悬挂", async () => {
    const badPool = {
      query: async () => {
        throw new Error("connection refused");
      },
    } as unknown as Pool;
    const app = createApp(badPool);
    const res = await app.request("/policy-validity/cards");
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toHaveProperty("error");
  });

  test("I6: 响应带 CORS 头（Origin 请求可通过浏览器跨域）", async () => {
    const app = createApp(new Pool({ connectionString: "postgres://x:x@127.0.0.1:1/x" }));
    const res = await app.request("/policy-validity/cards", {
      headers: { Origin: "http://localhost:5173" },
    });
    const acao = res.headers.get("access-control-allow-origin");
    expect(acao).toBeTruthy();
    // 预检请求
    const preflight = await app.request("/policy-validity/cards", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "GET",
      },
    });
    expect(preflight.status).toBe(204);
  });

  test("m10: top_k=0 → 钳制为 1；top_k=999 → 钳制为 100", async () => {
    let captured: number | null = null;
    const spyPool = {
      query: async (_sql: string, params: unknown[]) => {
        captured = params[params.length - 1] as number;
        return { rows: [] };
      },
    } as unknown as Pool;
    const routes = policyValidityRoutes(spyPool);
    await routes.request("/policy-validity/cards?top_k=0");
    expect(captured).toBe(1);
    await routes.request("/policy-validity/cards?top_k=999");
    expect(captured).toBe(100);
    await routes.request("/policy-validity/cards?top_k=abc");
    expect(captured).toBe(30);
  });
});
