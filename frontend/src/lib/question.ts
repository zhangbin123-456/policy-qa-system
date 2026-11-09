/**
 * question：政策问题有效性校验（005 审查 11 修复共享）。
 * 首页搜索拦截（FR-002）与问答页 ?q= 防御（契约 §1a）同口径：
 * 至少含一个汉字/数字/字母（含全角数字、全角字母与〇；四轮 #15）；
 * 纯符号/空白无效。
 */
export function isValidQuestion(q: string): boolean {
  return /[0-9A-Za-zＡ-Ｚａ-ｚ一-鿿０-９〇]/.test(q);
}
