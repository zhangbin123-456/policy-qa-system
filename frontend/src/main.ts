import { createApp, h, shallowRef, type Component } from "vue";
import "element-plus/dist/index.css";
import "./style.css";
import QaPage from "./pages/QaPage.vue";
import PolicyLibrary from "./pages/PolicyLibrary.vue";
import PolicyReader from "./pages/PolicyReader.vue";

/**
 * 004 T007：迷你 hash 路由（无 router 依赖，005 外壳时扩展）。
 * #/ → 问答页；#/policies → 政策库页（?category= 预选分类，005 契约）；
 * #/policies/:doc_no → 阅读页。
 */
function currentPage(): Component {
  const hash = window.location.hash;
  if (/^#\/policies\/.+/.test(hash)) return PolicyReader;
  if (/^#\/policies\/?$/.test(hash)) return PolicyLibrary;
  return QaPage; // 默认与未知路径回问答页
}

// shallowRef：组件对象不转响应式代理（Vue 警告 + 性能开销）
const page = shallowRef<Component>(currentPage());
window.addEventListener("hashchange", () => {
  page.value = currentPage();
});

createApp({
  setup() {
    return () => h(page.value);
  },
}).mount("#app");
