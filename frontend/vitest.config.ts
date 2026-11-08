import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  test: {
    environment: "happy-dom",
    // Playwright e2e（L2/L3/L4 结构性补测）走 test:e2e，不进单测快跑层（三层节奏）
    exclude: ["e2e/**", "node_modules/**"],
  },
});
