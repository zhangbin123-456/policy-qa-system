import { describe, test, expect, beforeEach, vi } from "vitest";
import { initRouter, navigate, currentPath, linkNavigate, policiesDocFromPath } from "../src/router";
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

  test("审查二轮 #6：linkNavigate 修饰键放行默认行为（新标签可开）", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    try {
      for (const mods of [
        { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
        { altKey: true },
      ]) {
        const before = window.location.pathname;
        const e = { preventDefault: vi.fn(), ...mods, button: 0 } as unknown as MouseEvent;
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

  test("四轮 #23：button!==0 为死代码（Chromium click 恒 button=0）——synthetic button=2 走 SPA 导航", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    try {
      const e = { preventDefault: vi.fn(), button: 2 } as unknown as MouseEvent;
      linkNavigate(e, "/policies");
      expect(e.preventDefault).toHaveBeenCalled();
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

describe("四轮审查修复（2026-11-09 code-review 批次）", () => {
  test("四轮 #9：旧 /?q= 书签迁移到 /qa?q=（query 全量保留）", () => {
    window.history.replaceState({}, "", "/?q=" + encodeURIComponent("租房提取"));
    const { route, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/qa");
      expect(decodeURIComponent(window.location.search.slice(3))).toBe("租房提取");
      expect(route.value.comp).toBe(QaPage);
    } finally {
      cleanup();
    }
  });

  test("四轮 #9：/ 无 ?q= 不迁移（首页正常）", () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/");
      expect(route.value.comp).toBe(HomePage);
    } finally {
      cleanup();
    }
  });

  test("四轮 #10：hash 内无 query 时保留外层 search（/policies?category=医保#/qa 的 search 不丢）", () => {
    window.history.replaceState({}, "", "/");
    window.location.hash = "#/qa";
    // 先有外层 query 再迁移（happy-dom 下 hash 与 search 可共存）
    window.history.replaceState({}, "", "/policies?category=" + encodeURIComponent("医保") + "#/qa");
    const { route, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/qa");
      expect(decodeURIComponent(window.location.search.slice(10))).toBe("医保");
      expect(route.value.comp).toBe(QaPage);
    } finally {
      window.location.hash = "";
      cleanup();
    }
  });

  test("四轮 #10：hash 内自带 query 时以内层为准（/#/policies?category=医保）", () => {
    window.history.replaceState({}, "", "/");
    window.location.hash = "#/policies?category=" + encodeURIComponent("医保");
    const { route, cleanup } = initRouter();
    try {
      expect(window.location.pathname).toBe("/policies");
      expect(decodeURIComponent(window.location.search.slice(10))).toBe("医保");
      expect(route.value.comp).toBe(PolicyLibrary);
    } finally {
      window.location.hash = "";
      cleanup();
    }
  });

  test("四轮 #11：hashchange 迁移也回顶（与 navigate/popstate 同口径）", () => {
    window.history.replaceState({}, "", "/");
    const { cleanup } = initRouter();
    const calls: number[] = [];
    const orig = window.scrollTo;
    window.scrollTo = ((_x: number, y: number) => { calls.push(y); }) as typeof window.scrollTo;
    try {
      window.location.hash = "#/policies";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expect(calls).toEqual([0]);
    } finally {
      window.scrollTo = orig;
      window.location.hash = "";
      cleanup();
    }
  });

  test("四轮 #25：外部 replaceState 改 URL 后 navigate(当前 URL) 仍重建 route（守卫按 route.key 而非 currentPath）", () => {
    window.history.replaceState({}, "", "/");
    const { route, cleanup } = initRouter();
    try {
      navigate("/qa?q=x");
      expect(route.value.key).toBe("/qa?q=x");
      // 模拟 QaPage cleanup 的外部 replaceState（router 不知情）
      window.history.replaceState({}, "", "/qa?q=y");
      // 旧守卫按 currentPath() 比较会 no-op → route.key 失同步；
      // 新守卫按 route.key 比较 → 重建，key 与真实 URL 一致
      navigate("/qa?q=y");
      expect(route.value.key).toBe("/qa?q=y");
    } finally {
      cleanup();
    }
  });

  test("四轮 #22：policiesDocFromPath 共享解析（router 与 PolicyReader 同一实现）", () => {
    expect(policiesDocFromPath("/policies/" + encodeURIComponent("郑政〔2025〕14号")))
      .toBe("郑政〔2025〕14号");
    expect(policiesDocFromPath("/policies/" + encodeURIComponent("郑政〔2025〕14号") + "/"))
      .toBe("郑政〔2025〕14号"); // 尾斜杠归一
    expect(policiesDocFromPath("/policies/%ZZ")).toBe("%ZZ"); // 畸形 % 原样回退
    expect(policiesDocFromPath("/policies/")).toBeNull();
    expect(policiesDocFromPath("/qa")).toBeNull();
  });
});
