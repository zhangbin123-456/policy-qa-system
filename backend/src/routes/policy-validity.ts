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
    try {
      const cards = await queryValidityCards(pool, status, topK);
      return c.json({ cards });
    } catch (e) {
      // DB 故障 → 503，前端可据此渲染降级卡（契约 §4）
      console.error("[policy-validity] DB 查询失败:", e);
      return c.json({ error: "服务暂时不可用，请稍后重试" }, 503);
    }
  });

  return app;
}
