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
      "/qa": "http://127.0.0.1:3000",
      "/policy-validity": "http://127.0.0.1:3000",
      "/policies": "http://127.0.0.1:3000",
    },
  },
});
