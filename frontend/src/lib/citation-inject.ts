/**
 * 坏引用注入开关（T001；仅测试用，生产禁用）。
 *
 * quickstart §2/§3 的坏引用样例通过 URL 参数在开发态注入：
 *   ?inject_citation=out_of_bounds  答案补 [refs.length+1] 越界标记（AC-F2-02）
 *   ?inject_citation=no_marks       refs 置空 + 剥全部 [n]（缺引用提示，FR-004 第二分支）
 * import.meta.env.DEV 为 false（生产构建）时开关恒不可用——注入代码不进生产包。
 */

export type InjectionMode = "out_of_bounds" | "no_marks";

const PARAM = "inject_citation";

/** 从 URL search 解析注入模式；未知值/缺省返回 null */
export function injectionMode(search: string): InjectionMode | null {
  const v = new URLSearchParams(search).get(PARAM);
  return v === "out_of_bounds" || v === "no_marks" ? v : null;
}

/** 开发态开关：仅 DEV 构建 + 合法模式时启用 */
export function isInjectionEnabled(search: string): boolean {
  return import.meta.env.DEV && injectionMode(search) !== null;
}

/** 越界样例：答案末尾补 [refs.length+1]（refs 不补 → guard 必判坏引用） */
export function injectOutOfBoundsText(answerText: string, refsCount: number): string {
  return `${answerText} [${refsCount + 1}]`;
}

/** 缺引用样例：剥全部 [n] 标记（模拟生成异常：断言完全无标记） */
export function stripCitationMarks(text: string): string {
  return text.replace(/\[\d+\]/g, "");
}
