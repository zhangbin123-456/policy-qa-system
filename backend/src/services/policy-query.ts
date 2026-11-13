import type { Pool } from "pg";

/**
 * policy-query：政策库列表/详情纯查询逻辑（004 T002）。
 * 契约：specs/004-policy-library/contracts/policy-library-api.md；
 * 验证规则：data-model.md 8 条（越界回最后一页 / 搜索命中 / 图片附件降级判定）。
 * 日期一律 DB 侧 to_char（LEARNINGS 001：JS Date 时区坑，禁 JS 层解析）。
 */

export type PolicyListParams = {
  category: "公积金" | "医保" | "落户" | "all";
  validity: "current" | "repealed" | "all";
  page: number;
  pageSize: number;
  keyword: string;
  /** 006 契约 v1.2：发文机关筛选；all/非法值 → 不加条件（等价 all） */
  org: "gov" | "gjj" | "ybj" | "ga" | "other" | "all";
};

export type PolicyListItem = {
  doc_no: string;
  title: string;
  issuing_org: string;
  publish_date: string;
  validity_status: string;
  policy_level: string;
  /** 006 契约 v1.3：溯源操作列「原件」外链直跳需要 */
  source_url: string;
};

export type PolicyListResult = {
  items: PolicyListItem[];
  total: number;
  page: number;
  page_size: number;
  out_of_range: boolean;
};

export type PolicyDetail = {
  doc_no: string;
  title: string;
  issuing_org: string;
  publish_date: string;
  effective_date: string | null;
  repeal_date: string | null;
  validity_status: string;
  policy_level: string;
  content: string;
  attachment_kind: string;
  supersedes: { doc_no: string; title: string } | null;
  source_url: string;
  parse_warning: boolean;
};

const VALIDITY_MAP: Record<PolicyListParams["validity"], string | null> = {
  current: "现行有效",
  repealed: "已废止",
  all: null,
};

/**
 * 006 契约 v1.2：发文机关筛选映射（data-model.md 实体 5）。
 * 与前端 config（PolicyLibrary 筛选选项）同源语义，双向注释引用；
 * 机构→选项映射随 DB 值分布更新（快照 2026-11-13）。
 * other 用 NOT IN 兜底：新增机构天然归「其他」，无需改本表。
 */
const ORG_MAP: Record<Exclude<PolicyListParams["org"], "all">, string[]> = {
  gov: ["郑州市人民政府", "郑州市人民政府办公厅", "郑州市政府"],
  gjj: ["郑州住房公积金管理中心"],
  ybj: ["郑州市医疗保障局"],
  ga: ["郑州市公安局"],
  other: [
    "郑州市人民政府",
    "郑州市人民政府办公厅",
    "郑州市政府",
    "郑州住房公积金管理中心",
    "郑州市医疗保障局",
    "郑州市公安局",
  ],
};

/** ILIKE 通配符转义（% _ \），关键词按字面匹配 */
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => "\\" + c);
}

/** 列表查询：组合筛选（4×3）+ 分页 + 标题/文号搜索 + publish_date 倒序 */
export async function queryPolicies(
  pool: Pool,
  params: PolicyListParams,
): Promise<PolicyListResult> {
  const conds: string[] = [];
  const vals: unknown[] = [];
  if (params.category !== "all") {
    vals.push(params.category);
    conds.push(`domain = $${vals.length}`);
  }
  const status = VALIDITY_MAP[params.validity];
  if (status) {
    vals.push(status);
    conds.push(`status = $${vals.length}`);
  }
  if (params.keyword) {
    vals.push(`%${escapeLike(params.keyword)}%`);
    conds.push(`(title ILIKE $${vals.length} OR doc_no ILIKE $${vals.length})`);
  }
  // 006 契约 v1.2：发文机关筛选（all/未传/非法 → 不加条件）
  if (params.org && params.org !== "all" && ORG_MAP[params.org]) {
    const orgs = ORG_MAP[params.org];
    const op = params.org === "other" ? "NOT IN" : "IN";
    const phs: string[] = [];
    for (const o of orgs) {
      vals.push(o);
      phs.push(`$${vals.length}`);
    }
    conds.push(`issuing_org ${op} (${phs.join(", ")})`);
  }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  const count = await pool.query<{ n: string }>(
    `SELECT count(*) AS n FROM policies ${where}`,
    vals,
  );
  const total = Number(count.rows[0].n);

  const pageSize = Math.max(1, params.pageSize);
  const page = Math.max(1, params.page);
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const outOfRange = page > lastPage;
  const effPage = outOfRange ? lastPage : page;

  const rows = await pool.query(
    `SELECT doc_no, title, issuing_org,
            to_char(publish_date, 'YYYY-MM-DD') AS publish_date,
            status AS validity_status, policy_level, source_url
     FROM policies ${where}
     ORDER BY publish_date DESC, doc_no DESC
     LIMIT $${vals.length + 1} OFFSET $${vals.length + 2}`,
    [...vals, pageSize, (effPage - 1) * pageSize],
  );
  return {
    items: rows.rows as PolicyListItem[],
    total,
    page,
    page_size: pageSize,
    out_of_range: outOfRange,
  };
}

/** 详情查询：全文 + 元信息 + 修订链 + attachment_kind 双重判定（research D5） */
export async function queryPolicyDetail(
  pool: Pool,
  docNo: string,
): Promise<PolicyDetail | null> {
  const { rows } = await pool.query(
    `SELECT p.doc_no, p.title, p.issuing_org,
            to_char(p.publish_date, 'YYYY-MM-DD') AS publish_date,
            to_char(p.effective_date, 'YYYY-MM-DD') AS effective_date,
            to_char(p.repeal_date, 'YYYY-MM-DD') AS repeal_date,
            p.status AS validity_status, p.policy_level, p.content_md,
            p.attachment_kind, p.source_url, p.raw_meta,
            s.doc_no AS s_doc_no, s.title AS s_title
     FROM policies p
     LEFT JOIN policies s ON s.id = p.supersedes_id
     WHERE p.doc_no = $1`,
    [docNo],
  );
  const r = rows[0];
  if (!r) return null;

  // D5 双重判定：列标注 image，或 content 为空且 raw_meta 附件含图片 → 降级
  let kind = r.attachment_kind ?? "text";
  if (kind !== "image" && !r.content_md) {
    const atts = (r.raw_meta?.attachments ?? []) as { kind?: string }[];
    if (atts.some((a) => a.kind === "image")) kind = "image";
  }
  const parseWarning = (r.raw_meta?.parse_warning ?? false) === true;

  return {
    doc_no: r.doc_no,
    title: r.title,
    issuing_org: r.issuing_org,
    publish_date: r.publish_date,
    effective_date: r.effective_date,
    repeal_date: r.repeal_date,
    validity_status: r.validity_status,
    policy_level: r.policy_level,
    content: r.content_md ?? "",
    attachment_kind: kind,
    supersedes: r.s_doc_no ? { doc_no: r.s_doc_no, title: r.s_title } : null,
    source_url: r.source_url,
    parse_warning: parseWarning,
  };
}
