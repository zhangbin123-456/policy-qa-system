import { createApp, h, ref, type Component } from "vue";
import "element-plus/dist/index.css";
import "./style.css";
import QaPage from "./pages/QaPage.vue";
import PolicyLibrary from "./pages/PolicyLibrary.vue";

/**
 * 004 T004：迷你 hash 路由（无 router 依赖，005 外壳时扩展）。
 * #/ → 问答页；#/policies → 政策库页（?category= 预选分类，005 契约）。
 * 阅读页 #/policies/:doc_no 在 T007 接入。
 */
function currentPage(): Component {
  const hash = window.location.hash;
  if (/^#\/policies\/?$/.test(hash)) return PolicyLibrary;
  return QaPage; // 默认与未知路径回问答页
}

const page = ref<Component>(currentPage());
window.addEventListener("hashchange", () => {
  page.value = currentPage();
});

createApp({
  setup() {
    return () => h(page.value);
  },
}).mount("#app");
