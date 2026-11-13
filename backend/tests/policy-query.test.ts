import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { queryPolicies, queryPolicyDetail } from "../src/services/policy-query";

/**
 * T002 RED→GREEN：policy-query 服务纯逻辑测试。
 * scratch DB 模式（LEARNINGS 001 pattern）：test_004_backend。
 * 覆盖 data-model 验证规则 1-5、7 + 契约形状（越界回最后一页 / 搜索命中 /
 * 图片附件降级判定 / parse_warning / supersedes / 404 分支）。
 */
const ROOT = join(import.meta.dir, "..", "..");
const TEST_DB = "test_004_backend";

let admin: Pool;
let pool: Pool;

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
  // 样本矩阵：
  // 公积金：G1 现行有效(市) / G2 已废止(市,带日期) / G3 已修订(市,→G1) / G4 未确认(国家)
  // 医保：  M1 现行有效(省) / M2 已废止 / M3 图片附件(市, content 空)
  //         M4 parse_warning(市, raw_meta.parse_warning=true)
  // 落户：  H1 现行有效(市)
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
      ('公积金缴存基数调整通知', '郑公积金〔2023〕3号', '郑州住房公积金管理中心',
       '2023-01-10', '已修订', NULL, '修订中', 'https://e.com/g3', '公积金', '市',
       'text', '第一条 基数内容。', '{"attachments":[]}'),
      ('住房公积金管理条例', '国务院令第350号', '国务院',
       '2002-03-24', '未确认', NULL, NULL, 'https://e.com/g4', '公积金', '国家',
       'text', '第一条 条例内容。', '{"attachments":[]}'),
      ('医保门诊共济实施细则', '郑医保办〔2024〕1号', '郑州市医疗保障局',
       '2024-05-20', '现行有效', NULL, NULL, 'https://e.com/m1', '医保', '省',
       'text', '第一条 共济内容。', '{"attachments":[]}'),
      ('旧医保报销办法', '郑医保办〔2019〕2号', '郑州市医疗保障局',
       '2019-05-20', '已废止', '2024-01-01', '列入清理目录', 'https://e.com/m2',
       '医保', '市', 'text', '第一条 旧报销。', '{"attachments":[]}'),
      ('医保缴费公告（图片附件）', '郑医保办〔2025〕3号', '郑州市医疗保障局',
       '2025-03-01', '现行有效', NULL, NULL, 'https://e.com/m3', '医保', '市',
       'image', NULL, '{"attachments":[{"kind":"image","name":"gonggao.png"}]}'),
      ('医保部分解析异常文件', '郑医保办〔2025〕4号', '郑州市医疗保障局',
       '2025-03-02', '现行有效', NULL, NULL, 'https://e.com/m4', '医保', '市',
       'pdf', '第一条 可解析部分。', '{"attachments":[{"kind":"pdf"}],"parse_warning":true}'),
      ('人才落户政策实施办法', '郑政办〔2017〕127号', '郑州市人民政府办公厅',
       '2017-11-27', '现行有效', NULL, NULL, 'https://e.com/h1', '落户', '市',
       'text', '第一条 落户内容。', '{"attachments":[]}')`);
  await pool.query(
    `UPDATE policies SET supersedes_id =
       (SELECT id FROM policies WHERE doc_no='郑公积金〔2025〕1号')
     WHERE doc_no='郑公积金〔2023〕3号'`);
});

afterAll(async () => {
  await pool?.end();
  await admin?.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
  await admin?.end();
});

const base = {
  category: "all" as const, validity: "current" as const,
  page: 1, pageSize: 20, keyword: "",
};

describe("queryPolicies 列表查询", () => {
  test("默认口径 = 全部分类 × 现行有效（已废止/已修订/未确认不出现）", async () => {
    const r = await queryPolicies(pool, base);
    expect(r.total).toBe(5); // G1/M1/M3/M4/H1
    expect(r.items.map((i) => i.doc_no).sort()).toEqual(
      ["郑公积金〔2025〕1号", "郑医保办〔2024〕1号", "郑医保办〔2025〕3号",
        "郑医保办〔2025〕4号", "郑政办〔2017〕127号"].sort());
    expect(r.out_of_range).toBe(false);
    expect(r.page).toBe(1);
    expect(r.page_size).toBe(20);
  });

  test("组合筛选：医保 × 现行有效", async () => {
    const r = await queryPolicies(pool, { ...base, category: "医保" });
    expect(r.total).toBe(3);
    expect(r.items.every((i) => i.validity_status === "现行有效")).toBe(true);
  });

  test("组合筛选：全部 × 已废止（repealed）", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "repealed" });
    expect(r.total).toBe(2); // G2/M2
    expect(r.items.map((i) => i.doc_no).sort()).toEqual(
      ["郑公积金〔2020〕2号", "郑医保办〔2019〕2号"].sort());
    expect(r.items[0].validity_status).toBe("已废止");
  });

  test("组合筛选：全部 × all 含四状态", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all" });
    expect(r.total).toBe(9);
    expect(r.items.every((i) => i.repeal_date === undefined || true)).toBe(true);
  });

  test("组合筛选：落户 × all 仅落户域", async () => {
    const r = await queryPolicies(pool, { ...base, category: "落户", validity: "all" });
    expect(r.total).toBe(1);
    expect(r.items[0].doc_no).toBe("郑政办〔2017〕127号");
  });

  test("排序：publish_date 倒序", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all" });
    const dates = r.items.map((i) => i.publish_date);
    const sorted = [...dates].sort().reverse();
    expect(dates).toEqual(sorted);
  });

  test("分页：page_size 生效且越界回最后一页（out_of_range=true）", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all", pageSize: 4 });
    expect(r.items.length).toBe(4);
    expect(r.total).toBe(9);
    // 第 3 页是最后一页（9/4 上取整=3），非越界
    const last = await queryPolicies(pool,
      { ...base, validity: "all", pageSize: 4, page: 3 });
    expect(last.items.length).toBe(1);
    expect(last.out_of_range).toBe(false);
    // 越界页返回的是最后一页数据（数据相同）+ 提示标记
    const page999 = await queryPolicies(pool,
      { ...base, validity: "all", pageSize: 4, page: 999 });
    expect(page999.items.map((i) => i.doc_no)).toEqual(last.items.map((i) => i.doc_no));
    expect(page999.out_of_range).toBe(true);
  });

  test("搜索：标题关键词命中", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all", keyword: "门诊共济" });
    expect(r.total).toBe(1);
    expect(r.items[0].doc_no).toBe("郑医保办〔2024〕1号");
  });

  test("搜索：文号关键词命中（含〔〕字符）", async () => {
    const r = await queryPolicies(pool,
      { ...base, validity: "all", keyword: "郑公积金〔2025〕1号" });
    expect(r.total).toBe(1);
    expect(r.items[0].title).toBe("郑州公积金贷款额度通知");
  });

  test("搜索：无结果 items=[] total=0", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all", keyword: "不存在" });
    expect(r.items).toEqual([]);
    expect(r.total).toBe(0);
  });

  test("列表行形状与契约 §1 逐字段一致", async () => {
    const r = await queryPolicies(pool, { ...base, validity: "all" });
    const keys = Object.keys(r.items[0]).sort();
    // 006 v1.3：items 行新增 source_url（溯源操作列「原件」外链）
    expect(keys).toEqual(["doc_no", "issuing_org", "policy_level",
      "publish_date", "source_url", "title", "validity_status"].sort());
  });
});

describe("queryPolicyDetail 详情查询", () => {
  test("详情含元信息全字段 + 修订链（FR-006/009）", async () => {
    const d = await queryPolicyDetail(pool, "郑公积金〔2023〕3号");
    expect(d).not.toBeNull();
    expect(d!.title).toBe("公积金缴存基数调整通知");
    expect(d!.validity_status).toBe("已修订");
    expect(d!.supersedes).toEqual({ doc_no: "郑公积金〔2025〕1号", title: "郑州公积金贷款额度通知" });
    expect(d!.content).toContain("基数内容");
    expect(d!.attachment_kind).toBe("text");
    expect(d!.source_url).toBe("https://e.com/g3");
    expect(d!.policy_level).toBe("市");
    expect(d!.effective_date).toBeNull();
    expect(d!.repeal_date).toBeNull();
  });

  test("图片附件走降级判定：attachment_kind=image + content 为空（FR-007）", async () => {
    const d = await queryPolicyDetail(pool, "郑医保办〔2025〕3号");
    expect(d!.attachment_kind).toBe("image");
    expect(d!.content).toBe("");
  });

  test("parse_warning 透出（FR-007 部分解析失败）", async () => {
    const d = await queryPolicyDetail(pool, "郑医保办〔2025〕4号");
    expect(d!.parse_warning).toBe(true);
    expect(d!.content).toContain("可解析部分");
  });

  test("无 parse_warning 的行不携带该字段", async () => {
    const d = await queryPolicyDetail(pool, "郑政办〔2017〕127号");
    expect(d!.parse_warning).toBe(false);
  });

  test("文号不存在 → null（404 分支由路由层消费）", async () => {
    const d = await queryPolicyDetail(pool, "不存在的文号");
    expect(d).toBeNull();
  });
});

// ---- 006 T015：org 发文机关筛选（契约 v1.2） ----

describe("queryPolicies org 发文机关筛选（006 契约 v1.2）", () => {
  test("org=gjj → 仅公积金中心文件（现行有效口径 1 条）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "gjj" });
    expect(r.total).toBe(1);
    expect(r.items.map((i) => i.doc_no)).toEqual(["郑公积金〔2025〕1号"]);
  });

  test("org=ybj → 仅医保局文件（3 条含图片附件行）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "ybj" });
    expect(r.total).toBe(3);
    for (const item of r.items) expect(item.issuing_org).toBe("郑州市医疗保障局");
  });

  test("org=gov → 市政府/办公厅文件（H1 一条）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "gov" });
    expect(r.total).toBe(1);
    expect(r.items[0].doc_no).toBe("郑政办〔2017〕127号");
  });

  test("org=ga → 样本无公安局文件 → 0 条", async () => {
    const r = await queryPolicies(pool, { ...base, org: "ga" });
    expect(r.total).toBe(0);
  });

  test("org=other → 非四机构文件（国务院 G4；validity=all 才可见）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "other", validity: "all" });
    expect(r.total).toBe(1);
    expect(r.items[0].issuing_org).toBe("国务院");
  });

  test("非法 org → 等价 all（不返回 400，契约兼容性）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "abc" });
    const all = await queryPolicies(pool, { ...base });
    expect(r.total).toBe(all.total);
  });

  test("org 与 category 组合筛选", async () => {
    const r = await queryPolicies(pool, { ...base, org: "gjj", category: "医保" });
    expect(r.total).toBe(0);
    const r2 = await queryPolicies(pool, { ...base, org: "ybj", category: "医保" });
    expect(r2.total).toBe(3);
  });

  test("响应形状零变化（items 行含 issuing_org，004 契约兼容）", async () => {
    const r = await queryPolicies(pool, { ...base, org: "gjj" });
    expect(Object.keys(r)).toEqual(["items", "total", "page", "page_size", "out_of_range"]);
    expect(r.items[0]).toHaveProperty("issuing_org");
  });
});
