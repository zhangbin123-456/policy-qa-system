import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

// 002 最小 dev 入口（2026-11-05 用户裁定：I-6 现在补，005 外壳时扩展）
export default defineConfig({
  plugins: [vue(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // 浏览器同源 → vite 代理 → backend（真实接缝）
      "/policy-validity": "http://127.0.0.1:3000",
      // 005 路由改造（history 路由）：页面路径 /qa、/policies、/policies/:doc_no
      // 与 API 路径同前缀。bypass：浏览器导航请求（Accept 含 text/html）
      // 回 index.html 走 SPA 路由；API fetch（无 text/html）照常代理 backend。
      "/qa": {
        target: "http://127.0.0.1:3000",
        bypass(req) {
          if (req.headers.accept?.includes("text/html")) return "/index.html";
          return undefined;
        },
      },
      "/policies": {
        target: "http://127.0.0.1:3000",
        bypass(req) {
          if (req.headers.accept?.includes("text/html")) return "/index.html";
          return undefined;
        },
      },
    },
  },
});
