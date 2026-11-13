import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { createApp } from "../src/app";

/**
 * T003 RED→GREEN：GET /policies 列表 + GET /policies/:doc_no 详情契约。
 * 形状按 contracts/policy-library-api.md 逐字段；含 400/404/越界分支。
 * scratch DB：test_004_routes。
 */
const ROOT = join(import.meta.dir, "..", "..");
const TEST_DB = "test_004_routes";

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
  await pool.query(
    `INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,
       repeal_date, validity_note, source_url, domain, policy_level,
       attachment_kind, content_md, raw_meta)
     VALUES
      ('郑州公积金贷款额度通知', '郑公积金〔2025〕1号', '郑州住房公积金管理中心',
       '2025-01-10', '现行有效', NULL, NULL, 'https://e.com/g1', '公积金', '市',
       'text', '第一条 内容。', '{"attachments":[]}'),
      ('旧版公积金提取办法', '郑公积金〔2020〕2号', '郑州住房公积金管理中心',
       '2020-01-10', '已废止', '2025-06-01', '列入清理目录', 'https://e.com/g2',
       '公积金', '市', 'text', '第一条 旧内容。', '{"attachments":[]}'),
      ('医保缴费公告（图片附件）', '郑医保办〔2025〕3号', '郑州市医疗保障局',
       '2025-03-01', '现行有效', NULL, NULL, 'https://e.com/m3', '医保', '市',
       'image', NULL, '{"attachments":[{"kind":"image","name":"gonggao.png"}]}')`);
  app = createApp(pool);
});

afterAll(async () => {
  await pool?.end();
  await admin?.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
  await admin?.end();
});

describe("GET /policies 列表接口", () => {
  test("默认参数返回契约形状（items/total/page/page_size/out_of_range）", async () => {
    const res = await app.request("/policies");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(2); // 现行有效 2 条
    expect(body.page).toBe(1);
    expect(body.page_size).toBe(20);
    expect(body.out_of_range).toBe(false);
    const keys = Object.keys(body.items[0]).sort();
    // 006 v1.3：items 行新增 source_url（溯源操作列「原件」外链）
    expect(keys).toEqual(["doc_no", "issuing_org", "policy_level",
      "publish_date", "source_url", "title", "validity_status"].sort());
  });

  test("组合筛选 + 中文参数 URL 编码", async () => {
    const res = await app.request(
      "/policies?category=" + encodeURIComponent("公积金") +
      "&validity=" + encodeURIComponent("repealed"));
    const body = await res.json();
    expect(body.total).toBe(1);
    expect(body.items[0].doc_no).toBe("郑公积金〔2020〕2号");
    expect(body.items[0].validity_status).toBe("已废止");
  });

  test("越界页码回最后一页（out_of_range=true）", async () => {
    const res = await app.request("/policies?page=999&validity=all&page_size=1");
    const body = await res.json();
    expect(body.out_of_range).toBe(true);
    expect(body.items.length).toBe(1);
  });

  test("搜索关键词命中文号", async () => {
    const res = await app.request(
      "/policies?keyword=" + encodeURIComponent("郑公积金〔2025〕1号"));
    const body = await res.json();
    expect(body.total).toBe(1);
    expect(body.items[0].title).toBe("郑州公积金贷款额度通知");
  });

  test("搜索无结果 items=[] total=0", async () => {
    const res = await app.request("/policies?keyword=" + encodeURIComponent("不存在"));
    const body = await res.json();
    expect(body.total).toBe(0);
    expect(body.items).toEqual([]);
  });

  test("非法 category 回 400", async () => {
    const res = await app.request("/policies?category=abc");
    expect(res.status).toBe(400);
  });

  test("非法 validity 回 400", async () => {
    const res = await app.request("/policies?validity=xyz");
    expect(res.status).toBe(400);
  });

  test("非数字 page/page_size 回默认值不回 500", async () => {
    const res = await app.request("/policies?page=abc&page_size=xyz");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.page).toBe(1);
    expect(body.page_size).toBe(20);
  });
});

describe("GET /policies/:doc_no 详情接口", () => {
  test("详情契约形状逐字段（含 null 字段与修订链为 null）", async () => {
    const res = await app.request(
      "/policies/" + encodeURIComponent("郑公积金〔2025〕1号"));
    expect(res.status).toBe(200);
    const body = await res.json();
    const keys = Object.keys(body).sort();
    expect(keys).toEqual(["attachment_kind", "content", "doc_no",
      "effective_date", "issuing_org", "parse_warning", "policy_level",
      "publish_date", "repeal_date", "source_url", "supersedes", "title",
      "validity_status"].sort());
    expect(body.doc_no).toBe("郑公积金〔2025〕1号");
    expect(body.validity_status).toBe("现行有效");
    expect(body.effective_date).toBeNull();
    expect(body.supersedes).toBeNull();
    expect(body.attachment_kind).toBe("text");
    expect(body.content).toContain("内容");
  });

  test("图片附件降级：attachment_kind=image 且 content 为空", async () => {
    const res = await app.request(
      "/policies/" + encodeURIComponent("郑医保办〔2025〕3号"));
    const body = await res.json();
    expect(body.attachment_kind).toBe("image");
    expect(body.content).toBe("");
  });

  test("文号不存在回 404 且文案为「政策文件不存在」", async () => {
    const res = await app.request(
      "/policies/" + encodeURIComponent("不存在的文号"));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe("政策文件不存在");
  });
});

describe("T013 审查修复：输入钳制（防御性编码）", () => {
  test("page_size 上限钳制到 100", async () => {
    const res = await app.request("/policies?page_size=9999");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.page_size).toBe(100);
  });

  test("keyword 长度钳制到 100", async () => {
    const long = "长".repeat(200);
    const res = await app.request("/policies?keyword=" + encodeURIComponent(long));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(0); // 截断后仍无命中，不 500
  });
});
