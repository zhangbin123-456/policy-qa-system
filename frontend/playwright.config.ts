import { defineConfig, devices } from "@playwright/test";

/**
 * 004 前端结构性补测（frontend-testing 执行器 · L2/L3/L4）。
 *
 * 项目：chromium × 2 视口（用户裁决 2026-11-08：移动端适配暂缓，
 * 仅兼容 ≥768px）。firefox/webkit 为后续可扩展项。
 *
 * webServer：vite(:5173) + backend(:3000) 自动起停；
 * 前置：PG 需外部已起（docker compose up -d --wait，见项目 compose dev 形态）。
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
      // 四轮 S2：preview.spec 归独立配置 playwright.preview.config.ts 跑
      testIgnore: /preview\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    {
      name: "chromium-tablet",
      testIgnore: /preview\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 768, height: 1024 } },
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
