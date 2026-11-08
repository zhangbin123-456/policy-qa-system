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
  const policiesDoc = /^\/policies\/(.+)$/.exec(pathname);
  if (policiesDoc) return PolicyReader;
  if (pathname === "/policies") return PolicyLibrary;
  if (pathname === "/qa") return QaPage;
  return HomePage; // "/" 与未知路径
}

/** 当前路径（含 search），供跳转链接与测试消费 */
export function currentPath(): string {
  return window.location.pathname + window.location.search;
}

/** 编程式导航：pushState 后同步切换组件（SPA 内跳转，无整页刷新） */
export function navigate(url: string): void {
  window.history.pushState({}, "", url);
  page.value = resolvePath(window.location.pathname);
}

let inited = false;

/** 初始化路由：绑定 popstate（浏览器前进/后退）并按当前 URL 同步组件 */
export function initRouter(): { page: ShallowRef<Component>; cleanup: () => void } {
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
