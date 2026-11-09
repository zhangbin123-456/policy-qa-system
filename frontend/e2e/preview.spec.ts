import { test, expect } from "@playwright/test";

/**
 * 四轮 S2（2026-11-09）：build+preview 下 SPA deep-link bypass 自动化验证。
 * vite.config 的 preview apiProxy bypass（Accept: text/html → /index.html）是
 * 演示/发布走 build+preview 路径时深链不 404 的唯一保障；此前结论靠人工读
 * vite 源码推翻，无测试固化。
 * 独立配置 playwright.preview.config.ts + npm script test:e2e:preview。
 */

test("preview：/policies 导航回 index.html 并渲染政策库页（非 API JSON / 非 404）", async ({ page }) => {
  const res = await page.goto("/policies");
  expect(res!.status()).toBe(200);
  expect(res!.headers()["content-type"] ?? "").toContain("text/html");
  await expect(page.locator('[data-testid="filter-panel"]')).toBeVisible({ timeout: 15000 });
});

test("preview：/qa 导航渲染问答页（含四轮 #12 出口链接）", async ({ page }) => {
  const res = await page.goto("/qa");
  expect(res!.status()).toBe(200);
  expect(res!.headers()["content-type"] ?? "").toContain("text/html");
  await expect(page.locator('[data-testid="qa-home-link"]')).toBeVisible();
});

test("preview：/policies/<doc_no> 深链渲染阅读页骨架", async ({ page }) => {
  const res = await page.goto("/policies/" + encodeURIComponent("郑政〔2025〕14号"));
  expect(res!.status()).toBe(200);
  expect(res!.headers()["content-type"] ?? "").toContain("text/html");
  await expect(page.locator('[data-testid="back-link"]')).toBeVisible();
});
