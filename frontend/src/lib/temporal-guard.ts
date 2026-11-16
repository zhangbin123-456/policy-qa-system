/**
 * temporal-guard：已废止对比卡共享类型（007 T010，契约 v1.6）。
 *
 * 形状与 backend TemporalGuardEntry 一致（contracts/qa-stream-temporal-guard.md §1）：
 * - status ∈ {已废止, 已修订}
 * - repeal_date 可为 null（无废止基准日期）
 * - supersedes 可为 null（无现行替代记录，前端不渲染替代行）
 * 全部字段来自检索结果真实数据，MUST NOT 由前端生成或推算（FR-011）。
 */
export interface TemporalGuardEntry {
  doc_no: string;
  title: string;
  status: string;
  repeal_date: string | null;
  supersedes: { doc_no: string; title: string } | null;
}
