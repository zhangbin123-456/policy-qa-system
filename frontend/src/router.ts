import { shallowRef, type Component, type ShallowRef } from "vue";
import HomePage from "./pages/HomePage.vue";
import QaPage from "./pages/QaPage.vue";
import PolicyLibrary from "./pages/PolicyLibrary.vue";
import PolicyReader from "./pages/PolicyReader.vue";
import { getSearchParam } from "./lib/url-param";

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

/** 库页筛选 query 的 sessionStorage 键（四轮 #8：阅读页「返回政策库」恢复筛选） */
export const LIB_BACK_QUERY_KEY = "policies-lib-query";

function buildRoute(): RouteState {
  return { comp: resolvePath(window.location.pathname), key: currentPath() };
}

const route: ShallowRef<RouteState> = shallowRef(buildRoute());

/** /policies/<doc_no> 末段解析（尾斜杠归一 + 畸形 % 回退原值；
 *  四轮 #22：router 与 PolicyReader 共用同一实现，消除双正则拷贝） */
export function policiesDocFromPath(pathname: string): string | null {
  const m = /^\/policies\/(.+)$/.exec(pathname.replace(/\/+$/, ""));
  if (!m || !m[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

function resolvePath(pathname: string): Component {
  // 尾斜杠归一（/policies/ ≡ /policies；审查 9）
  const p = (pathname.replace(/\/+$/, "") || "/");
  // API 路径不当阅读页文号（/policies/meta 是 meta 端点；审查 3）
  if (p === "/policies/meta") return PolicyLibrary;
  if (policiesDocFromPath(p) !== null) return PolicyReader;
  if (p === "/policies") return PolicyLibrary;
  if (p === "/qa") return QaPage;
  return HomePage; // "/" 与未知路径
}

/** 当前路径（含 search），供跳转链接与测试消费 */
export function currentPath(): string {
  return window.location.pathname + window.location.search;
}

/** 编程式导航：pushState 后同步切换组件（SPA 内跳转，无整页刷新）
 *  同 URL no-op（防双击写重复历史条目，审查 5）；跨页回顶（审查 8）。
 *  四轮 #25：no-op 守卫按 route.key（上次 buildRoute 的 URL）而非 currentPath——
 *  外部 replaceState（syncUrl / QaPage cleanup）改 URL 后 navigate 到当前 URL
 *  仍会重建 route（key 与真实 URL 失同步的潜伏缺陷）；双击防重不受影响。 */
export function navigate(url: string): void {
  if (route.value.key === url) return;
  window.history.pushState({}, "", url);
  window.scrollTo(0, 0);
  route.value = buildRoute();
}

/** 站内链接点击（审查二轮 #6）：修饰键放行浏览器默认行为
 *  （ctrl/cmd+click 新标签、shift+click 新窗口）；普通左键走 SPA 导航。
 *  四轮 #23：button!==0 为死代码（真实 Chromium 实测 click 事件恒 button=0），
 *  非左键不会触发 click——该检查已移除。 */
export function linkNavigate(e: MouseEvent, url: string): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  navigate(url);
}

/** hash 路由内容 → 目标 URL。内层自带 query 时以内层为准；内层无 query 时
 *  保留外层 search（四轮 #10：/policies?category=医保#/qa 的 search 不丢） */
function hashTarget(hash: string): string | null {
  if (!hash.startsWith("#/")) return null;
  const inner = hash.slice(1);
  return inner.includes("?") ? inner : inner + (window.location.search || "");
}

/** 旧 hash 链接/书签迁移：#/xxx → /xxx（004 时代的 URL 形态；审查 10） */
function migrateHash(): void {
  const t = hashTarget(window.location.hash);
  if (t) window.history.replaceState({}, "", t);
}

/** 四轮 #9：旧 /?q= 书签（hash 路由时代首页问答入口形态）→ 迁移到 /qa?q=，
 *  query 全量保留（含 inject_citation 等）；无 ?q= 的 "/" 不动 */
function migrateLegacyQ(): void {
  if (window.location.pathname !== "/") return;
  if (getSearchParam("q") === null) return;
  window.history.replaceState({}, "", "/qa" + window.location.search);
}

let inited = false;

/** 初始化路由：迁移旧 hash → 迁移旧 ?q= → 绑定 popstate（浏览器前进/后退）并按当前 URL 同步组件 */
export function initRouter(): { route: ShallowRef<RouteState>; cleanup: () => void } {
  migrateHash();
  migrateLegacyQ();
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
  const t = hashTarget(window.location.hash);
  if (t) {
    // 审查三轮 #1：replaceState 迁移（同 migrateHash 语义），不能用
    // push 型 navigate——否则后退落到 hash 条目时再次触发并再 push，
    // 后退键永远越不过；同路径时 no-op 守卫也不残留 hash
    window.history.replaceState({}, "", t);
    // 四轮 #11：迁移到达新页也回顶（与 navigate/popstate 同口径）
    window.scrollTo(0, 0);
    route.value = buildRoute();
  }
}
