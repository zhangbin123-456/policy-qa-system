import { describe, test, expect, beforeEach } from "vitest";
import { initRouter, navigate, currentPath } from "../src/router";
import HomePage from "../src/pages/HomePage.vue";
import QaPage from "../src/pages/QaPage.vue";
import PolicyLibrary from "../src/pages/PolicyLibrary.vue";
import PolicyReader from "../src/pages/PolicyReader.vue";

/**
 * 005 路由改造（用户裁决 2026-11-08：history 路由）RED→GREEN。
 * 契约映射：
 *   /                → HomePage（005 首页，站点根）
 *   /qa?q=...        → QaPage（002 问答，?q= 自动提问）
 *   /policies?category=... → PolicyLibrary（004 政策库，category/keyword 预选）
 *   /policies/:doc_no → PolicyReader（004 阅读页）
 * 未知路径 → HomePage（第一屏不报错）。
 * 组件身份用引用比较（__name 是文件名，非路由标识）。
 */

const EXPECTED: Record<string, unknown> = {
  home: HomePage,
  qa: QaPage,
  library: PolicyLibrary,
  reader: PolicyReader,
};

beforeEach(() => {
  // happy-dom：重置 URL（initRouter 幂等，重复调用只重绑监听）
  window.history.replaceState({}, "", "/");
});

describe("路径解析", () => {
  test.each([
    ["/", "home"],
    ["/qa", "qa"],
    ["/qa?q=%E7%A7%9F%E6%88%BF", "qa"],
    ["/policies", "library"],
    ["/policies?category=%E5%8C%BB%E4%BF%9D", "library"],
    ["/policies/" + encodeURIComponent("郑政〔2025〕14号"), "reader"],
    ["/unknown-path", "home"],
  ])("%s → %s", (path, expected) => {
    window.history.replaceState({}, "", path);
    const { page, cleanup } = initRouter();
    try {
      expect(page.value).toBe(EXPECTED[expected]);
    } finally {
      cleanup();
    }
  });
});

describe("navigate 编程式导航", () => {
  test("navigate('/qa?q=...') 更新 URL 与当前组件", () => {
    window.history.replaceState({}, "", "/");
    const { page, cleanup } = initRouter();
    try {
      navigate("/qa?q=" + encodeURIComponent("租房提取"));
      expect(window.location.pathname).toBe("/qa");
      expect(decodeURIComponent(window.location.search.slice(3))).toBe("租房提取");
      expect(page.value).toBe(QaPage);
    } finally {
      cleanup();
    }
  });

  test("navigate 后 popstate 返回上一页", async () => {
    window.history.replaceState({}, "", "/");
    const { page, cleanup } = initRouter();
    try {
      navigate("/policies");
      expect(page.value).toBe(PolicyLibrary);
      window.history.back();
      await new Promise((r) => setTimeout(r, 0));
      expect(page.value).toBe(HomePage);
    } finally {
      cleanup();
    }
  });

  test("currentPath 返回当前路径（含 search）", () => {
    window.history.replaceState({}, "", "/policies?category=医保");
    expect(currentPath()).toBe("/policies?category=" + encodeURIComponent("医保"));
  });
});

describe("审查修复（2026-11-08 code-review 批次）", () => {
  test("审查 5：navigate 同 URL 不重复写历史（双击防重复条目）", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    try {
      navigate("/qa?q=x");
      const len = window.history.length;
      navigate("/qa?q=x"); // 同 URL 应 no-op
      expect(window.history.length).toBe(len);
    } finally {
      cleanup();
    }
  });

  test("审查 8：navigate 后 scrollTo(0,0)（跨页回顶）", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    const calls: number[] = [];
    const orig = window.scrollTo;
    window.scrollTo = ((_x: number, y: number) => { calls.push(y); }) as typeof window.scrollTo;
    try {
      navigate("/policies");
      expect(calls).toEqual([0]);
    } finally {
      window.scrollTo = orig;
      cleanup();
    }
  });

  test("审查 9：尾斜杠归一（/policies/ 与 /qa/ 不当未知路径）", () => {
    for (const [path, comp] of [
      ["/policies/", PolicyLibrary],
      ["/qa/", QaPage],
    ] as const) {
      window.history.replaceState({}, "", path);
      const { page, cleanup } = initRouter();
      try {
        expect(page.value).toBe(comp);
      } finally {
        cleanup();
      }
    }
  });

  test("审查 3：/policies/meta 不当阅读页文号（API 路径 → 政策库）", () => {
    window.history.replaceState({}, "", "/policies/meta");
    const { page, cleanup } = initRouter();
    try {
      expect(page.value).toBe(PolicyLibrary);
    } finally {
      cleanup();
    }
  });

  test("审查 10：旧 hash 链接迁移（#/policies → /policies）", () => {
    window.history.replaceState({}, "", "/");
    window.location.hash = "#/policies";
    const { page, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/policies");
      expect(page.value).toBe(PolicyLibrary);
    } finally {
      window.location.hash = "";
      cleanup();
    }
  });
});
