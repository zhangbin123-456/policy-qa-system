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
 * 组件切换用 shallowRef（组件对象不转响应式代理，004 main.ts 同款理由）。
 */

const page: ShallowRef<Component> = shallowRef(resolvePath(window.location.pathname));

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
  page.value = resolvePath(window.location.pathname);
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
export function initRouter(): { page: ShallowRef<Component>; cleanup: () => void } {
  migrateHash();
  page.value = resolvePath(window.location.pathname);
  if (!inited) {
    inited = true;
    window.addEventListener("popstate", onPopState);
  }
  return {
    page,
    cleanup: () => {
      if (inited) {
        inited = false;
        window.removeEventListener("popstate", onPopState);
      }
    },
  };
}

function onPopState(): void {
  page.value = resolvePath(window.location.pathname);
}
