import { Hono } from "hono";
import type { Pool } from "pg";
import { policyValidityRoutes } from "./routes/policy-validity";

/** 组装应用（测试注入 pool；index.ts 注入真实连接） */
export function createApp(pool: Pool): Hono {
  const app = new Hono();
  app.route("/", policyValidityRoutes(pool));
  return app;
}
