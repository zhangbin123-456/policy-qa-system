import { shallowRef, type Component, type ShallowRef } from "vue";
import HomePage from "./pages/HomePage.vue";
import QaPage from "./pages/QaPage.vue";
import PolicyLibrary from "./pages/PolicyLibrary.vue";
import PolicyReader from "./pages/PolicyReader.vue";

/**
 * 迷你 history 路由（005 路由改造，用户裁决 2026-11-08；004 的 hash 路由升级）。
 * 无 vue-router 依赖（005 plan 依赖清单零增量）：
 *   /                     → HomePage（005 首页，站点根）
 *   /qa?q=...             → QaPage（002 问答，?q= 自动提问）
 *   /policies?category=.. → PolicyLibrary（004 政策库，预选/预填）
 *   /policies/:doc_no     → PolicyReader（004 阅读页）
 * 未知路径 → HomePage（第一屏不报错）。
 *
 * 审查二轮 #1（系统性缺陷修复）：route 为 { comp, key } 对象而非裸组件引用——
 * 同组件导航（阅读页 A→B、政策库不同筛选参数间前进后退）时 key=完整 URL 变化，
 * 渲染层 h(comp, { key }) 强制重挂载，页面 setup 一次性读 URL 才与地址栏一致。
 */

export interface RouteState {
  comp: Component;
  /** 完整 URL（pathname+search）：渲染 key，同组件不同 URL 强制重挂载 */
  key: string;
}

function buildRoute(): RouteState {
  return { comp: resolvePath(window.location.pathname), key: currentPath() };
}

const route: ShallowRef<RouteState> = shallowRef(buildRoute());

function resolvePath(pathname: string): Component {
  // 尾斜杠归一（/policies/ ≡ /policies；审查 9）
  const p = (pathname.replace(/\/+$/, "") || "/");
  // API 路径不当阅读页文号（/policies/meta 是 meta 端点；审查 3）
  if (p === "/policies/meta") return PolicyLibrary;
  const policiesDoc = /^\/policies\/(.+)$/.exec(p);
  if (policiesDoc) return PolicyReader;
  if (p === "/policies") return PolicyLibrary;
  if (p === "/qa") return QaPage;
  return HomePage; // "/" 与未知路径
}

/** 当前路径（含 search），供跳转链接与测试消费 */
export function currentPath(): string {
  return window.location.pathname + window.location.search;
}

/** 编程式导航：pushState 后同步切换组件（SPA 内跳转，无整页刷新）
 *  同 URL no-op（防双击写重复历史条目，审查 5）；跨页回顶（审查 8） */
export function navigate(url: string): void {
  if (currentPath() === url) return;
  window.history.pushState({}, "", url);
  window.scrollTo(0, 0);
  route.value = buildRoute();
}

/** 站内链接点击（审查二轮 #6）：修饰键/非左键放行浏览器默认行为
 *  （ctrl/cmd+click 新标签、shift+click 新窗口）；普通左键走 SPA 导航 */
export function linkNavigate(e: MouseEvent, url: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  navigate(url);
}

/** 旧 hash 链接/书签迁移：#/xxx → /xxx（004 时代的 URL 形态；审查 10） */
function migrateHash(): void {
  const h = window.location.hash;
  if (h.startsWith("#/")) {
    window.history.replaceState({}, "", h.slice(1));
  }
}

let inited = false;

/** 初始化路由：迁移旧 hash → 绑定 popstate（浏览器前进/后退）并按当前 URL 同步组件 */
export function initRouter(): { route: ShallowRef<RouteState>; cleanup: () => void } {
  migrateHash();
  route.value = buildRoute();
  if (!inited) {
    inited = true;
    window.addEventListener("popstate", onPopState);
    // 审查二轮 #9：SPA 运行期 hash 变化（粘贴旧 #/ 书签）→ 迁移并导航
    window.addEventListener("hashchange", onHashChange);
  }
  return {
    route,
    cleanup: () => {
      if (inited) {
        inited = false;
        window.removeEventListener("popstate", onPopState);
        window.removeEventListener("hashchange", onHashChange);
      }
    },
  };
}

function onPopState(): void {
  // 审查三轮 #4：与 navigate 同口径——前进/后退到达新页也回顶
  // （浏览器 scrollRestoration 会把旧偏移恢复到历史条目上）
  window.scrollTo(0, 0);
  route.value = buildRoute();
}

function onHashChange(): void {
  const h = window.location.hash;
  if (h.startsWith("#/")) {
    // 审查三轮 #1：replaceState 迁移（同 migrateHash 语义），不能用
    // push 型 navigate——否则后退落到 hash 条目时再次触发并再 push，
    // 后退键永远越不过；同路径时 no-op 守卫也不残留 hash
    window.history.replaceState({}, "", h.slice(1));
    route.value = buildRoute();
  }
}
