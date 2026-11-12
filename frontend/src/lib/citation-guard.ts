/**
 * citation-guard.ts：渲染前引用完整性校验纯函数（T002，FR-004）。
 *
 * 003 双级校验的第二级（第一级=002 后端 citation-guard 确认标记存在且序号连续）。
 * 规则按 data-model.md 校验规则 1-4 逐字落实：
 *   1. 答案中出现的每个 [n] MUST 在 refs 中存在对应 n → 否则坏引用
 *   2. refs 中存在但答案未引用的 n → 不视为错误（宁可少标，正常渲染）
 *   3. bad_refs 非空 → 警示条 + 坏标记不渲染 + 好条目照常渲染
 *   4. 答案关键断言无任何标记（且 refs 空）→ 缺引用提示
 *
 * [n] 识别只认答案流约定格式：1-2 位数字、后接标点/空白/另一标记/行尾——
 * 正文里 "[2025]年"、"[1]月" 这类连写不被误判（宁可少标，不可标错，宪法 III）。
 */

export interface CitationRef {
  n: number;
  policy_doc_no: string;
  /** 002 契约 v1.4：政策标题（条目卡片/组头展示，FR-001） */
  title: string;
  clause: string | null;
  excerpt: string | null;
  validity_status: string;
  source_url: string;
  /** 002 契约 v1.5（2026-11-12）：CitationEntry 元信息行（发文机关 + 施行日期） */
  issuing_org: string | null;
  publish_date: string | null;
}

export interface GuardResult {
  ok_refs: CitationRef[];
  /** 答案中出现但 refs 无对应条目的序号（升序去重） */
  bad_refs: number[];
  /** 警示条文案；空串=无警示 */
  warning: string;
}

export const WARN_PARTIAL = "部分引用校验失败，已隐藏无效引用";
export const WARN_NO_CITATION = "本答案缺少引用，建议谨慎采信";

export interface MarkMatch {
  n: number;
  index: number;
  end: number;
}

/**
 * [n] 识别口径（审查 #6/#13）：与 backend/src/services/citation-guard.ts 完全一致
 * ——/\[(\d+)\]/g 无上下文、任意位数。两侧规则必须同步修改（契约 §3 是唯一事实源）。
 */
const MARK_RE = /\[(\d+)\]/g;

/** 找出答案中所有引用标记（含位置；供 guard 与 CitationMarkdown 共用同一识别口径） */
export function findCitationMarks(text: string): MarkMatch[] {
  const found: MarkMatch[] = [];
  for (const m of text.matchAll(MARK_RE)) {
    const index = m.index ?? 0;
    found.push({ n: Number(m[1]), index, end: index + m[0].length });
  }
  return found;
}

/** 提取引用序号（去重升序） */
export function extractMarks(text: string): number[] {
  return [...new Set(findCitationMarks(text).map((m) => m.n))].sort((a, b) => a - b);
}

/** 渲染前校验：refs 与答案 [n] 对齐检查（data-model 校验规则 1-4） */
export function checkCitations(input: { refs: CitationRef[]; answer_text: string }): GuardResult {
  const { refs, answer_text } = input;
  // 空答案（流未完成）：不校验、不警示
  if (answer_text.trim() === "") {
    return { ok_refs: refs, bad_refs: [], warning: "" };
  }
  const refNums = new Set(refs.map((r) => r.n));
  const bad = extractMarks(answer_text).filter((n) => !refNums.has(n));
  if (bad.length > 0) {
    return { ok_refs: refs, bad_refs: bad, warning: WARN_PARTIAL };
  }
  if (refs.length === 0) {
    // 断言完全无标记 + 无引用条目 → 缺引用提示（规则 4 第二分支）
    return { ok_refs: refs, bad_refs: [], warning: WARN_NO_CITATION };
  }
  return { ok_refs: refs, bad_refs: [], warning: "" };
}
