import type { Pool } from "pg";

/** PolicyValidityCard：契约 §1 形状，8 字段逐字对齐 */
export type PolicyValidityCard = {
  doc_no: string;
  title: string;
  status: string;
  publish_date: string;
  repeal_date: string | null;
  validity_note: string | null;
  supersedes: { doc_no: string; title: string } | null;
  source_url: string;
};

export const VALIDITY_STATUSES = ["现行有效", "已废止", "已修订", "未确认"] as const;
export type ValidityStatus = (typeof VALIDITY_STATUSES)[number];

export function isValidityStatus(s: string): s is ValidityStatus {
  return (VALIDITY_STATUSES as readonly string[]).includes(s);
}

/** 按状态查询并组装卡片；supersedes 仅 status=已修订 时非空（FR-009，DB 约束兜底） */
export async function queryValidityCards(
  pool: Pool,
  status: ValidityStatus,
  topK = 30,
): Promise<PolicyValidityCard[]> {
  const { rows } = await pool.query(
    `SELECT p.doc_no, p.title, p.status,
            to_char(p.publish_date, 'YYYY-MM-DD') AS publish_date,
            to_char(p.repeal_date, 'YYYY-MM-DD') AS repeal_date,
            p.validity_note, p.source_url,
            s.doc_no AS s_doc_no, s.title AS s_title
     FROM policies p
     LEFT JOIN policies s ON s.id = p.supersedes_id
     WHERE p.status = $1
     ORDER BY p.publish_date DESC
     LIMIT $2`,
    [status, topK],
  );
  return rows.map((r) => ({
    doc_no: r.doc_no,
    title: r.title,
    status: r.status,
    publish_date: r.publish_date,
    repeal_date: r.repeal_date,
    validity_note: r.validity_note,
    supersedes: r.s_doc_no ? { doc_no: r.s_doc_no, title: r.s_title } : null,
    source_url: r.source_url,
  }));
}
