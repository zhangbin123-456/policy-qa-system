import { test, expect } from "@playwright/test";

/**
 * header 统一后的几何确认（基线重建前置，LEARNINGS 2026-11-12）：
 * 三页 fixed header 不遮挡主要内容；无横向溢出；无 console error。
 */
test("几何确认：三页 header 不遮挡内容、无溢出", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  // 首页
  await page.goto("/");
  await page.locator('[data-testid="qa-topbar"]').waitFor();
  let box = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="qa-topbar"]')!;
    const h1 = document.querySelector("main h1")!;
    return {
      headerBottom: header.getBoundingClientRect().bottom,
      h1Top: h1.getBoundingClientRect().top,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(box.h1Top).toBeGreaterThanOrEqual(box.headerBottom);
  expect(box.overflowX).toBe(0);

  // 政策库
  await page.goto("/policies");
  await page.locator('[data-testid="qa-topbar"]').waitFor();
  box = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="qa-topbar"]')!;
    const h1 = document.querySelector("main h1")!;
    return {
      headerBottom: header.getBoundingClientRect().bottom,
      h1Top: h1.getBoundingClientRect().top,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(box.h1Top).toBeGreaterThanOrEqual(box.headerBottom);
  expect(box.overflowX).toBe(0);

  // 问答页
  await page.goto("/qa");
  await page.locator('[data-testid="qa-topbar"]').waitFor();
  box = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="qa-topbar"]')!;
    const sub = document.querySelector('[data-testid="qa-subheader"]');
    const subTop = sub ? sub.getBoundingClientRect().top : 0;
    return {
      headerBottom: header.getBoundingClientRect().bottom,
      subTop,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  expect(box.subTop).toBeGreaterThanOrEqual(box.headerBottom);
  expect(box.overflowX).toBe(0);

  expect(errors).toEqual([]);
});
