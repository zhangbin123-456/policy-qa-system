/**
 * fetch-timeout：带超时的 fetch（四轮 #21：HomePage/PolicyReader/PolicyLibrary
 * 三份「8s 超时」拷贝收敛到此；与 002 检索 8s 同口径）。
 */
export function fetchTimed(url: string, timeoutMs = 8000): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
}
