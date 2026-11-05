/**
 * citation-guard：答案后处理——确认 [n] 标记存在且序号从 1 连续（FR-003）。
 *
 * 拦截渲染（空引用/越界引用的 UI 拦截）归 003；本模块只做存在性 +
 * 连续性标注，异常时 qa-service 发 disclaimer 事件提示。
 */
export interface CitationGuardResult {
  ok: boolean;
  reason: "no_citations" | "broken_sequence" | null;
}

/** 异常标注固定文案（qa-service disclaimer 事件消费） */
export const CITATION_GUARD_MESSAGES: Record<string, string> = {
  no_citations: "答案未包含引用标记，请谨慎参考。",
  broken_sequence: "答案引用标记序号不连续，请谨慎参考。",
};

const MARK_RE = /\[(\d+)\]/g;

export function checkCitations(text: string): CitationGuardResult {
  const marks: number[] = [];
  for (const m of text.matchAll(MARK_RE)) {
    marks.push(Number(m[1]));
  }
  const uniq = [...new Set(marks)].sort((a, b) => a - b);
  if (uniq.length === 0) {
    return { ok: false, reason: "no_citations" };
  }
  for (let i = 0; i < uniq.length; i++) {
    if (uniq[i] !== i + 1) {
      return { ok: false, reason: "broken_sequence" };
    }
  }
  return { ok: true, reason: null };
}
