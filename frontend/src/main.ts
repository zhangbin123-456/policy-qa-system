import { createApp, h } from "vue";
import "element-plus/dist/index.css";
import "./style.css";
import { initRouter } from "./router";
import SiteFooter from "./components/SiteFooter.vue";

/**
 * 005 路由改造（用户裁决 2026-11-08）：hash 路由 → history 路由。
 * / → HomePage；/qa → QaPage；/policies → PolicyLibrary；/policies/:doc_no → PolicyReader。
 * 路由逻辑见 src/router.ts。
 * 审查二轮 #1：h(comp, { key: 完整URL })——同组件导航（阅读页 A→B、
 * 政策库参数变化）key 变化强制重挂载，setup 一次性读 URL 才与地址栏一致。
 */

const { route } = initRouter();

createApp({
  setup() {
    // 006 T008：SiteFooter 全局挂载（router 组件外，4 页共享，FR-003）
    return () => [h(route.value.comp, { key: route.value.key }), h(SiteFooter)];
  },
}).mount("#app");
