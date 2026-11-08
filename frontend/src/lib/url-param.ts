/**
 * url-param：URL query 参数解析（审查三轮 #9——全库 4 份手写正则拷贝
 * 已漂移：keyword 用 ([^&]*) 判空串、其余用 ([^&]+)，统一收敛到此）。
 *
 * 语义：参数不存在 → null；存在但空值（?name=）→ ""；
 * 畸形 % 序列解码失败 → 回退原始值（防渲染崩）。
 */
export function getSearchParam(name: string): string | null {
  const m = new RegExp("[?&]" + name + "=([^&]*)").exec(window.location.search);
  if (!m) return null;
  if (m[1] === "") return "";
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}
