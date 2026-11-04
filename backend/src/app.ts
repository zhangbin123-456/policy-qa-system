import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { Pool } from "pg";
import { policyValidityRoutes } from "./routes/policy-validity";

/** 组装应用（测试注入 pool；index.ts 注入真实连接）
 * 横切：CORS（F1 前端跨域）+ 请求日志（m2） */
export function createApp(pool: Pool): Hono {
  const app = new Hono();
  app.use("*", cors());
  app.use("*", logger());
  app.route("/", policyValidityRoutes(pool));
  return app;
}
