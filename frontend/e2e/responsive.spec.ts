import { test, expect } from "@playwright/test";

/**
 * L4 跨浏览器+响应式：本文件在每个 project（768/1280）各跑一遍。
 * 用户裁决 2026-11-08：移动端适配暂缓，仅兼容 ≥768px（无 375 视口）。
 * 核心不变量：任何受支持视口下页面级无横向滚动（scrollWidth <= innerWidth）。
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
