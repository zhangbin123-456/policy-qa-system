import { Hono } from "hono";
import type { Pool } from "pg";
import { isValidityStatus, queryValidityCards } from "../services/validity-service";

export function policyValidityRoutes(pool: Pool): Hono {
  const app = new Hono();

  // 契约 §2：status 默认"现行有效"；top_k 默认 30
  app.get("/policy-validity/cards", async (c) => {
    const status = c.req.query("status") ?? "现行有效";
    if (!isValidityStatus(status)) {
      return c.json({ error: "status 非法，允许：现行有效 / 已废止 / 已修订 / 未确认" }, 400);
    }
    const rawTopK = parseInt(c.req.query("top_k") ?? "30", 10);
    const topK = Number.isFinite(rawTopK) ? Math.min(Math.max(rawTopK, 1), 100) : 30;
    const cards = await queryValidityCards(pool, status, topK);
    return c.json({ cards });
  });

  return app;
}
