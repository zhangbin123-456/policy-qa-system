import { Hono } from "hono";
import type { Pool } from "pg";
import { queryPolicies, queryPolicyDetail } from "../services/policy-query";

/**
 * 004 T003：GET /policies 列表 + GET /policies/:doc_no 详情。
 * 契约：contracts/policy-library-api.md §1/§2。
 * 注意：005 的 GET /policies/meta 必须注册在 :doc_no 之前（本文件后续补加时
 * 保持该顺序，否则 "meta" 会被 :doc_no 吞掉）。
 */

const CATEGORIES = new Set(["公积金", "医保", "落户", "all"]);
const VALIDITIES = new Set(["current", "repealed", "all"]);
/** 006 契约 v1.2：org 允许值（非法值忽略等价 all，语义见 policy-query ORG_MAP） */
const ORG_VALUES = new Set(["gov", "gjj", "ybj", "ga", "other", "all"]);

function intQuery(raw: string | undefined, fallback: number): number {
  const n = parseInt(raw ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
}

export function policiesRoutes(pool: Pool): Hono {
  const app = new Hono();

  // 005 T002：GET /policies/meta（004 契约 v1.1 §4，005 首页数据更新日期消费）。
  // 必须注册在 /policies/:doc_no 之前，否则 "meta" 会被文号参数吞掉。
  app.get("/policies/meta", async (c) => {
    try {
      // 审查 4：TIMESTAMPTZ 按会话时区渲染（容器默认 UTC）会在北京时间
      // 00:00-08:00 入库时显示前一天——显式 AT TIME ZONE 'Asia/Shanghai'
      // 保证「更新日期」恒为中国日期（T010/SC-004）
      const { rows } = await pool.query<{ last_updated: string | null; n: string; cn: string }>(
        `SELECT to_char(max(updated_at) AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS last_updated,
                count(*) AS n,
                count(*) FILTER (WHERE status = '现行有效') AS cn
         FROM policies`,
      );
      return c.json({
        last_updated: rows[0].last_updated, // 无数据时 to_char(NULL)=null
        total: Number(rows[0].n),
        // 四轮 #14（2026-11-09 用户裁决）：首页收录数用现行口径
        current_total: Number(rows[0].cn),
      });
    } catch (e) {
      console.error("[policies] meta 查询失败:", e);
      return c.json({ error: "服务暂时不可用，请稍后重试" }, 503);
    }
  });

  app.get("/policies", async (c) => {
    const category = c.req.query("category") ?? "all";
    if (!CATEGORIES.has(category)) {
      return c.json({ error: "category 非法，允许：公积金 / 医保 / 落户 / all" }, 400);
    }
    const validity = c.req.query("validity") ?? "current";
    if (!VALIDITIES.has(validity)) {
      return c.json({ error: "validity 非法，允许：current / repealed / all" }, 400);
    }
    const page = Math.max(1, intQuery(c.req.query("page"), 1));
    // 契约 §1：固定 20，预留可配——合法正整数透传，其余回落默认；
    // 上限 100（001 top_k 同款钳制，防超大 LIMIT 查询）
    const pageSize = Math.min(100, Math.max(1, intQuery(c.req.query("page_size"), 20)));
    // 关键词长度钳制（防超长 ILIKE 拖垮查询）
    const keyword = (c.req.query("keyword") ?? "").trim().slice(0, 100);
    // 006 契约 v1.2：org 发文机关筛选；非法值忽略（等价 all，不返回 400）
    const org = c.req.query("org") ?? "all";
    const orgVal = (ORG_VALUES.has(org) ? org : "all") as
      | "gov" | "gjj" | "ybj" | "ga" | "other" | "all";

    try {
      const result = await queryPolicies(pool, {
        category: category as "公积金" | "医保" | "落户" | "all",
        validity: validity as "current" | "repealed" | "all",
        page,
        pageSize,
        keyword,
        org: orgVal,
      });
      return c.json(result);
    } catch (e) {
      console.error("[policies] 列表查询失败:", e);
      return c.json({ error: "服务暂时不可用，请稍后重试" }, 503);
    }
  });

  app.get("/policies/:doc_no", async (c) => {
    const docNo = c.req.param("doc_no");
    try {
      const detail = await queryPolicyDetail(pool, docNo);
      if (!detail) {
        return c.json({ error: "政策文件不存在" }, 404);
      }
      return c.json(detail);
    } catch (e) {
      console.error("[policies] 详情查询失败:", e);
      return c.json({ error: "服务暂时不可用，请稍后重试" }, 503);
    }
  });

  return app;
}
