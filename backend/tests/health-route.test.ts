import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { Pool } from "pg";
import { createApp } from "../src/app";

/**
 * 008 T007 RED→GREEN：GET /health 端点。
 * 契约：specs/008-dockerize-and-deploy/contracts/health.md §1-§2
 * - 健康：200 {"ok":true}（DB SELECT 1 成功）
 * - DB 不可达：503 {"ok":false}（依赖不可达即不健康——就绪语义，非存活语义）
 * scratch DB：test_008_health（与其他 suite 隔离防串扰）
 */
const TEST_DB = "test_008_health_bun";

describe("GET /health", () => {
  let admin: Pool;
  let pool: Pool;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    admin = new Pool({
      host: process.env.POSTGRES_HOST || "127.0.0.1",
      port: Number(process.env.POSTGRES_HOST_PORT || 55432),
      user: process.env.POSTGRES_USER || "postgres",
      password: process.env.POSTGRES_PASSWORD || "policy_dev_pw",
      database: "postgres",
    });
    await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await admin.query(`CREATE DATABASE ${TEST_DB}`);
    pool = new Pool({
      host: process.env.POSTGRES_HOST || "127.0.0.1",
      port: Number(process.env.POSTGRES_HOST_PORT || 55432),
      user: process.env.POSTGRES_USER || "postgres",
      password: process.env.POSTGRES_PASSWORD || "policy_dev_pw",
      database: TEST_DB,
    });
    app = createApp(pool);
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await admin?.end();
  });

  test("DB 可达：200 且 ok:true", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test("DB 不可达：503 且 ok:false", async () => {
    const dead = new Pool({
      host: "127.0.0.1",
      port: Number(process.env.POSTGRES_HOST_PORT || 55432),
      user: "postgres",
      password: "policy_dev_pw",
      database: "no_such_db_008",
      connectionTimeoutMillis: 1000,
    });
    const deadApp = createApp(dead);
    const res = await deadApp.request("/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    await dead.end();
  });
});
