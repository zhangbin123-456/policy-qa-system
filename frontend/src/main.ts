import { createApp, h } from "vue";
import "element-plus/dist/index.css";
import "./style.css";
import { initRouter } from "./router";

/**
 * 005 路由改造（用户裁决 2026-11-08）：hash 路由 → history 路由。
 * / → HomePage；/qa → QaPage；/policies → PolicyLibrary；/policies/:doc_no → PolicyReader。
 * 路由逻辑见 src/router.ts。
 */

const { page } = initRouter();

createApp({
  setup() {
    return () => h(page.value);
  },
}).mount("#app");
