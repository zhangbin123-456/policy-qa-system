import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { createApp } from "../src/app";

/**
 * 005 T002 RED→GREEN：GET /policies/meta 端点。
 * 契约：004 policy-library-api.md §4（005 首页消费，FR-007）。
 * - 有数据：{ last_updated: "YYYY-MM-DD", total: n }，last_updated =
 *   policies 表 max(updated_at) 的日期（DB 侧 to_char，LEARNINGS 001：
 *   禁 JS 层 Date 解析）。
 * - 无数据：last_updated=null、total=0。
 * - 注册顺序：/policies/meta 在 /policies/:doc_no 之前（"meta" 不得被
 *   文号参数吞掉）。
 * scratch DB：test_005_meta（与 004 的 test_004_routes 隔离防串扰）。
 */
const ROOT = join(import.meta.dir, "..", "..");
const TEST_DB = "test_005_meta";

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
  for (const m of ["001_policies.sql", "002_embedding.sql", "004_add_domain.sql",
    "005_policy_level_meta.sql"]) {
    await pool.query(readFileSync(join(ROOT, "rag", "migrations", m), "utf-8"));
  }
  app = createApp(pool);
});

afterAll(async () => {
  await pool?.end();
  await admin?.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
  await admin?.end();
});

describe("GET /policies/meta 端点", () => {
  test("空表：last_updated=null 且 total=0、current_total=0", async () => {
    const res = await app.request("/policies/meta");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ last_updated: null, total: 0, current_total: 0 });
  });

  test("有数据：total=3 且 last_updated=DB 侧 max(updated_at) 日期", async () => {
    await pool.query(
      `INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,
         repeal_date, validity_note, source_url, domain, policy_level,
         attachment_kind, content_md, raw_meta)
       VALUES
        ('现行一号', '郑公积金〔2025〕1号', '郑州住房公积金管理中心',
         '2025-01-10', '现行有效', NULL, NULL, 'https://e.com/g1', '公积金', '市',
         'text', '第一条 内容。', '{"attachments":[]}'),
        ('废止二号', '郑公积金〔2020〕2号', '郑州住房公积金管理中心',
         '2020-01-10', '已废止', '2025-06-01', '列入清理目录', 'https://e.com/g2',
         '公积金', '市', 'text', '第一条 旧内容。', '{"attachments":[]}'),
        ('医保三号', '郑医保办〔2025〕3号', '郑州市医疗保障局',
         '2025-03-01', '现行有效', NULL, NULL, 'https://e.com/m3', '医保', '市',
         'image', NULL, '{"attachments":[{"kind":"image","name":"g.png"}]}')`,
    );
    const res = await app.request("/policies/meta");
    expect(res.status).toBe(200);
    const body = await res.json();
    // total：全部文件（含已废止——meta 语义是"收录总数"，非现行数）
    expect(body.total).toBe(3);
    // 四轮 #14（2026-11-09 用户裁决）：current_total 只数现行有效（首页口径）
    expect(body.current_total).toBe(2);
    // last_updated：与端点同口径比对（同样 AT TIME ZONE 'Asia/Shanghai'——
    // 审查二轮 #3：会话时区可能是 UTC，比对查询必须与端点同口径）
    const db = await pool.query<{ d: string }>(
      `SELECT to_char(max(updated_at) AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d
       FROM policies`);
    expect(body.last_updated).toBe(db.rows[0].d);
    expect(body.last_updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("meta 不被 /policies/:doc_no 吞掉（注册顺序守卫）", async () => {
    // 若注册顺序错误，"meta" 会被当 doc_no 查询 → 404「政策文件不存在」
    const res = await app.request("/policies/meta");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(3);
  });

  test("审查 4：时区口径——UTC 深夜入库显示中国日期（Asia/Shanghai）", async () => {
    // 四轮 #16：INSERT 与期望值原先分两条语句、各自取 now()——恰跨 UTC 午夜时
    // 期望值算的是另一天（概率 ~1e-8 的 flake）。改为单条 RETURNING：
    // 插入与期望值共用同一个 now()，任何时刻运行均自洽。
    const ins = await pool.query<{ d: string }>(
      `INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,
         source_url, domain, policy_level, attachment_kind, content_md, raw_meta,
         updated_at)
       VALUES
        ('时区四号', '郑时区〔2026〕4号', '郑州住房公积金管理中心',
         '2026-11-09', '现行有效', 'https://e.com/tz4', '公积金', '市',
         'text', '第一条。', '{"attachments":[]}',
         date_trunc('day', now()) + interval '23 hours 30 minutes')
       RETURNING to_char(updated_at AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS d`,
    );
    const res = await app.request("/policies/meta");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.last_updated).toBe(ins.rows[0].d);
  });
});
