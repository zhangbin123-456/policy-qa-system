import { defineConfig, devices } from "@playwright/test";

/**
 * 004 前端结构性补测（frontend-testing 执行器 · L2/L3/L4）。
 *
 * 项目：chromium × 3 视口（L4 几何断言）+ axe（L3）+ toHaveScreenshot（L2）。
 * firefox/webkit 为后续可扩展项（本地下载体积考虑暂只装 chromium）。
 *
 * webServer：vite(:5173) + backend(:3000) 自动起停；
 * 前置：PG 需外部已起（docker compose up -d --wait，见项目 dev-stack.sh）。
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 30000,
  fullyParallel: false, // 视觉快照稳定性：串行
  expect: { timeout: 10000 },
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      name: "chromium-tablet",
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } },
    },
    {
      name: "chromium-mobile",
      use: { ...devices["Desktop Chrome"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: [
    {
      // vite 8 只绑 [::1]，就绪探测必须走 localhost（LEARNINGS 004）
      command: "bun run dev",
      url: "http://localhost:5173",
      reuseExistingServer: true,
      timeout: 60000,
    },
    {
      command: "cd ../backend && bun --env-file=../.env --env-file=../.env.local src/index.ts",
      port: 3000,
      reuseExistingServer: true,
      timeout: 60000,
    },
  ],
});
