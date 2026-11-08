import { describe, test, expect, beforeEach, vi } from "vitest";
import { initRouter, navigate, currentPath, linkNavigate } from "../src/router";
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
    const { route, cleanup } = initRouter();
    try {
      expect(route.value.comp).toBe(EXPECTED[expected]);
    } finally {
      cleanup();
    }
  });
});

describe("navigate 编程式导航", () => {
  test("navigate('/qa?q=...') 更新 URL 与当前组件", () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      navigate("/qa?q=" + encodeURIComponent("租房提取"));
      expect(window.location.pathname).toBe("/qa");
      expect(decodeURIComponent(window.location.search.slice(3))).toBe("租房提取");
      expect(route.value.comp).toBe(QaPage);
    } finally {
      cleanup();
    }
  });

  test("navigate 后 popstate 返回上一页", async () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      navigate("/policies");
      expect(route.value.comp).toBe(PolicyLibrary);
      window.history.back();
      await new Promise((r) => setTimeout(r, 0));
      expect(route.value.comp).toBe(HomePage);
    } finally {
      cleanup();
    }
  });

  test("currentPath 返回当前路径（含 search）", () => {
    window.history.replaceState({}, "", "/policies?category=医保");
    expect(currentPath()).toBe("/policies?category=" + encodeURIComponent("医保"));
  });

  test("审查二轮 #6：linkNavigate 修饰键/非左键放行默认行为（新标签可开）", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    try {
      for (const mods of [
        { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
        { altKey: true }, { button: 2 },
      ]) {
        const before = window.location.pathname;
        const e = { preventDefault: vi.fn(), ...mods, button: mods.button ?? 0 } as unknown as MouseEvent;
        linkNavigate(e, "/policies");
        expect(e.preventDefault).not.toHaveBeenCalled();
        expect(window.location.pathname).toBe(before); // 不导航
      }
      // 普通左键：preventDefault + 导航
      const e2 = { preventDefault: vi.fn(), button: 0 } as unknown as MouseEvent;
      linkNavigate(e2, "/policies");
      expect(e2.preventDefault).toHaveBeenCalled();
      expect(window.location.pathname).toBe("/policies");
    } finally {
      cleanup();
    }
  });

  test("审查二轮 #1：同组件导航 key 必变（阅读页 A→B / 参数变化强制重挂载）", () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      navigate("/policies/" + encodeURIComponent("郑公积金〔2023〕3号"));
      const keyA = route.value.key;
      expect(route.value.comp).toBe(PolicyReader);
      navigate("/policies/" + encodeURIComponent("郑公积金〔2025〕1号"));
      expect(route.value.comp).toBe(PolicyReader); // 同组件
      expect(route.value.key).not.toBe(keyA); // 但 key 必变 → 渲染层重挂载
      // 政策库参数变化同理
      navigate("/policies?category=" + encodeURIComponent("医保"));
      const keyB = route.value.key;
      navigate("/policies?category=" + encodeURIComponent("公积金"));
      expect(route.value.key).not.toBe(keyB);
    } finally {
      cleanup();
    }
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
      const { route, cleanup } = initRouter();
      try {
        expect(route.value.comp).toBe(comp);
      } finally {
        cleanup();
      }
    }
  });

  test("审查 3：/policies/meta 不当阅读页文号（API 路径 → 政策库）", () => {
    window.history.replaceState({}, "", "/policies/meta");
    const { route, cleanup } = initRouter();
    try {
      expect(route.value.comp).toBe(PolicyLibrary);
    } finally {
      cleanup();
    }
  });

  test("审查 10：旧 hash 链接迁移（#/policies → /policies）", () => {
    window.history.replaceState({}, "", "/");
    window.location.hash = "#/policies";
    const { route, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/policies");
      expect(route.value.comp).toBe(PolicyLibrary);
    } finally {
      window.location.hash = "";
      cleanup();
    }
  });

  test("审查三轮 #1：hashchange 迁移用 replaceState 不 push（后退可越过、历史不膨胀）", () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      window.location.hash = "#/policies"; // 赋值本身 push 一条（浏览器行为）
      const lenAfterHash = window.history.length;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expect(window.location.pathname).toBe("/policies");
      expect(route.value.comp).toBe(PolicyLibrary);
      // handler 用 replaceState 迁移：历史长度不再增长
      expect(window.history.length).toBe(lenAfterHash);
    } finally {
      window.location.hash = "";
      cleanup();
    }
  });

  test("审查三轮 #4：popstate 到达新页也回顶（与 navigate 同口径）", async () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    const calls: number[] = [];
    const orig = window.scrollTo;
    window.scrollTo = ((_x: number, y: number) => { calls.push(y); }) as typeof window.scrollTo;
    try {
      navigate("/policies");
      calls.length = 0;
      window.history.back();
      await new Promise((r) => setTimeout(r, 0));
      expect(calls).toEqual([0]);
    } finally {
      window.scrollTo = orig;
      cleanup();
    }
  });
});
