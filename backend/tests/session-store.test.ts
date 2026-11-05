import { describe, expect, test } from "bun:test";
import { SessionStore, type Turn } from "../src/services/session-store";

// T003 验证（FR-004）：窗口 ≤3 轮或 ≤2000 字（先到为准）；刷新即清

function turn(q: string, aLen = 10): Turn {
  return { question: q, answer: "答".repeat(aLen) };
}

describe("session-store 窗口规则", () => {
  test("新 sessionId 历史为空", () => {
    const store = new SessionStore();
    expect(store.history("s-new")).toEqual([]);
  });

  test("写入 5 轮后只剩最近 3 轮", () => {
    const store = new SessionStore();
    for (let i = 1; i <= 5; i++) {
      store.append("s1", turn(`问题${i}`));
    }
    const h = store.history("s1");
    expect(h).toHaveLength(3);
    expect(h[0].question).toBe("问题3");
    expect(h[2].question).toBe("问题5");
  });

  test("累计超 2000 字裁最旧", () => {
    const store = new SessionStore();
    // 每轮 1200 字：1 轮=1200 可存；2 轮=2400 > 2000 → 裁最旧，剩 1 轮
    store.append("s2", turn("问题1", 1190)); // 1 问 + 1190 答
    store.append("s2", turn("问题2", 1190));
    const h = store.history("s2");
    expect(h).toHaveLength(1);
    expect(h[0].question).toBe("问题2");
  });

  test("3 轮与 2000 字先到为准（字数先超时裁字数）", () => {
    const store = new SessionStore();
    // 每轮 1000 字：2 轮=2000（不超）；第 3 轮写入后 3000 > 2000 → 裁最旧
    store.append("s3", turn("问题1", 990));
    store.append("s3", turn("问题2", 990));
    expect(store.history("s3")).toHaveLength(2);
    store.append("s3", turn("问题3", 990));
    const h = store.history("s3");
    expect(h).toHaveLength(2);
    expect(h[0].question).toBe("问题2");
    expect(h[1].question).toBe("问题3");
  });

  test("clear 后历史为空（刷新即清）", () => {
    const store = new SessionStore();
    store.append("s4", turn("问题1"));
    store.clear("s4");
    expect(store.history("s4")).toEqual([]);
  });

  test("不同 sessionId 互不串扰", () => {
    const store = new SessionStore();
    store.append("a", turn("问题A"));
    store.append("b", turn("问题B"));
    expect(store.history("a")).toHaveLength(1);
    expect(store.history("b")).toHaveLength(1);
    expect(store.history("a")[0].question).toBe("问题A");
  });
});
