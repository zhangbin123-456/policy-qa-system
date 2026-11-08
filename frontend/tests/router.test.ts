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
