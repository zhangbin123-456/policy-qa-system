import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { createApp } from "../src/app";

const ROOT = join(import.meta.dir, "..", "..");
const TEST_DB = "test_001_backend";
const CONTRACT_FIELDS = ["doc_no", "title", "status", "publish_date", "repeal_date",
  "validity_note", "supersedes", "source_url"];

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
  for (const m of ["001_policies.sql", "002_embedding.sql"]) {
    await pool.query(readFileSync(join(ROOT, "rag", "migrations", m), "utf-8"));
  }
  // 样本：A 现行有效；B 已修订→A；C 已废止（带日期+note）；D 未确认
  await pool.query(
    `INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,
       repeal_date, validity_note, source_url)
     VALUES ('现行样本文', 'A-001', '测试机关', '2025-06-01', '现行有效',
             NULL, NULL, 'https://e.com/a'),
            ('修订样本文', 'B-001', '测试机关', '2024-06-01', '已修订',
             NULL, NULL, 'https://e.com/b'),
            ('废止样本文', 'C-001', '测试机关', '2023-06-01', '已废止',
             '2025-01-01', '依据清理公告判定', 'https://e.com/c'),
            ('未确认样本文', 'D-001', '测试机关', '2022-06-01', '未确认',
             NULL, NULL, 'https://e.com/d')`);
  await pool.query(
    `UPDATE policies SET supersedes_id = (SELECT id FROM policies WHERE doc_no='A-001'),
      validity_note = '修订中' WHERE doc_no='B-001'`);
  app = createApp(pool);
});

afterAll(async () => {
  await pool?.end();
  await admin?.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
  await admin?.end();
});

function assertCardShape(card: any) {
  const keys = Object.keys(card).sort();
  expect(keys).toEqual([...CONTRACT_FIELDS].sort());
}

describe("GET /policy-validity/cards", () => {
  test("默认回现行有效，卡片形状与契约逐字段一致", async () => {
    const res = await app.request("/policy-validity/cards");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.cards)).toBe(true);
    expect(body.cards.length).toBe(1);
    expect(body.cards[0].doc_no).toBe("A-001");
    assertCardShape(body.cards[0]);
    expect(body.cards[0].supersedes).toBeNull();
  });

  test("已修订回 supersedes 对象（doc_no/title）", async () => {
    const res = await app.request("/policy-validity/cards?status=" + encodeURIComponent("已修订"));
    const body = await res.json();
    expect(body.cards.length).toBe(1);
    const c = body.cards[0];
    expect(c.supersedes).toEqual({ doc_no: "A-001", title: "现行样本文" });
    assertCardShape(c);
  });

  test("已废止带 repeal_date 与 validity_note", async () => {
    const res = await app.request("/policy-validity/cards?status=" + encodeURIComponent("已废止"));
    const body = await res.json();
    expect(body.cards[0].repeal_date).toBe("2025-01-01");
    expect(body.cards[0].validity_note).toBe("依据清理公告判定");
    expect(body.cards[0].publish_date).toBe("2023-06-01");
  });

  test("非法 status 回 400", async () => {
    const res = await app.request("/policy-validity/cards?status=" + encodeURIComponent("有效"));
    expect(res.status).toBe(400);
  });

  test("top_k 生效", async () => {
    const res = await app.request("/policy-validity/cards?status=" + encodeURIComponent("未确认") + "&top_k=1");
    const body = await res.json();
    expect(body.cards.length).toBe(1);
  });
});
