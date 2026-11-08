import { test, expect } from "@playwright/test";

/**
 * L4 跨浏览器+响应式：本文件在每个 project（375/768/1280）各跑一遍。
 * 核心不变量：任何视口下页面级无横向滚动（scrollWidth <= innerWidth）。
 * 窄屏折叠行为仅在 <768px 视口验证（其余 project 跳过该条）。
 */

test("政策库页无横向滚动（全视口）", async ({ page }) => {
  await page.goto("/#/policies");
  await page.waitForSelector('[data-testid="row-docno"]', { timeout: 15000 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("阅读页无横向滚动（全视口）", async ({ page }) => {
  await page.goto(
    "/#/policies/" + encodeURIComponent("郑政办〔2023〕26号"));
  await page.waitForSelector('[data-testid="reader-docno"]', { timeout: 15000 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("窄屏筛选器折叠：默认收起，切换按钮展开/收起", async ({ page }) => {
  const viewportWidth = test.info().project.use?.viewport?.width ?? 0;
  test.skip(viewportWidth >= 768, "折叠行为只在 <768px 视口验证");
  await page.goto("/#/policies");
  await page.waitForSelector('[data-testid="filter-toggle"]', { timeout: 15000 });
  const panel = page.locator('[data-testid="filter-panel"]');
  const toggle = page.locator('[data-testid="filter-toggle"]');
  await expect(toggle).toBeVisible();
  await expect(panel).toBeHidden();
  await toggle.click();
  await expect(panel).toBeVisible();
  await toggle.click();
  await expect(panel).toBeHidden();
});
