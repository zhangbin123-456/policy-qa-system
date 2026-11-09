import { defineConfig, devices } from "@playwright/test";

/**
 * 四轮 S2（2026-11-09）：build+preview 的 SPA deep-link bypass 验证载体。
 * 背景：审查二轮 #8 新增的 preview 配置（4173 + apiProxy bypass）此前无任何
 * 自动验证——bypass 回归时演示现场全 404 且 CI 永远绿；本轮把它固化。
 *
 * 独立配置：默认 test:e2e 只跑 dev:5173（webServer 不复用本文件），
 * preview 验证显式执行：bun run test:e2e:preview。
 * 前置：PG 无需（bypass 命中时导航请求不达 backend；页面 API 调用失败不影响
 * 骨架渲染断言）。
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: /preview\.spec\.ts/,
  timeout: 30000,
  expect: { timeout: 10000 },
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "preview",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
  ],
  webServer: [
    {
      command: "bun run build && bunx vite preview --host 127.0.0.1 --port 4173 --strictPort",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: true,
      timeout: 180000,
    },
  ],
});
