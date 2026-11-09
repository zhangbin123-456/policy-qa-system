import { describe, test, expect, vi, afterEach } from "vitest";
import { fetchTimed } from "../src/lib/fetch-timeout";

/**
 * 四轮 #21（2026-11-09）：8s 超时 fetch 统一 helper（三页共用）。
 */
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchTimed", () => {
  test("携带 AbortSignal 超时（默认 8s）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
    await fetchTimed("/policies/meta");
    const opts = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(opts?.signal).toBeInstanceOf(AbortSignal);
  });

  test("返回 fetch 结果透传", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("x", { status: 503 })));
    const res = await fetchTimed("/x");
    expect(res.status).toBe(503);
  });
});
