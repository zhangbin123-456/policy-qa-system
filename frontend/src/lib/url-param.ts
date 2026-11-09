/**
 * url-param：URL query 参数解析（审查三轮 #9——全库 4 份手写正则拷贝
 * 已漂移：keyword 用 ([^&]*) 判空串、其余用 ([^&]+)，统一收敛到此；
 * 四轮 #1/#2/#3 改按 & 对拆分 + 显式解码校验，语义不变：
 * 参数不存在 → null；存在但空值（?name=）→ ""；
 * 畸形 % 序列解码失败 → ""（002 行为：静默不提交，防付费 LLM 白烧）。
 * 四轮 #19：citation-inject 的 URLSearchParams 解析器与本文件并存
 * （双解析器）——paramFromSearch 为唯一读取实现，其余模块一律委托。
 */

/** 纯函数核心：从 search 串解析参数（可带/不带前导 ?）；全库唯一读取实现 */
export function paramFromSearch(search: string, name: string): string | null {
  // 按 & 拆对，参数值内部的 ?x= 不会误命中（四轮 #3）
  const qs = search.startsWith("?") ? search.slice(1) : search;
  for (const pair of qs.split("&")) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue; // ?q（无 =）→ 视同不存在（与旧正则行为一致）
    if (pair.slice(0, eq) !== name) continue;
    const raw = pair.slice(eq + 1);
    if (raw === "") return "";
    try {
      // + 与 %20 同口径（写侧 URLSearchParams 空格→+；四轮 #2）
      return decodeURIComponent(raw.replace(/\+/g, " "));
    } catch {
      return ""; // 畸形 % 序列（四轮 #1）
    }
  }
  return null;
}

/** 当前地址 search 解析（location.search 不含 hash） */
export function getSearchParam(name: string): string | null {
  return paramFromSearch(window.location.search, name);
}
