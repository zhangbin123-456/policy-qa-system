import { test, expect } from "@playwright/test";

/**
 * 布局几何回归（用户裁决 2026-11-08）：按钮/角标紧凑且文字单行不换行。
 * 曾发缺陷：搜索按钮被 flex 挤压成 49×49 方块（"搜索"竖排）；
 * 阅读页角标被长标题挤压到 71×54（"现行有效"换行堆叠）。
 */
test("搜索按钮紧凑且文字单行（h≤32）", async ({ page }) => {
  await page.goto("/policies");
  await page.waitForSelector('[data-testid="search-btn"]');
  const box = await page.locator('[data-testid="search-btn"]')
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { h: r.height, wrap: el.scrollHeight > el.clientHeight + 1 };
    });
  expect(box.h).toBeLessThanOrEqual(32);
  expect(box.wrap).toBe(false);
});

test("现行有效状态 chip 紧凑且文字单行（h≤28）", async ({ page }) => {
  await page.goto("/policies");
  await page.waitForSelector('[data-testid="validity-chip"]');
  const chip = page.locator('[data-testid="validity-chip"]').first();
  const box = await chip.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { h: r.height, wrap: el.scrollHeight > el.clientHeight + 1 };
  });
  expect(box.h).toBeLessThanOrEqual(28);
  expect(box.wrap).toBe(false);
});

test("阅读页时效角标不被长标题挤压换行（h≤32）", async ({ page }) => {
  await page.goto("/policies/" + encodeURIComponent("郑政办〔2023〕26号"));
  await page.waitForSelector('[data-testid="validity-badge"]');
  const badge = page.locator('[data-testid="validity-badge"]').first();
  const box = await badge.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { h: r.height, wrap: el.scrollHeight > el.clientHeight + 1 };
  });
  expect(box.h).toBeLessThanOrEqual(32);
  expect(box.wrap).toBe(false);
});

test("列表表格内角标文字单行", async ({ page }) => {
  await page.goto("/policies");
  await page.waitForSelector('[data-testid="row-docno"]');
  const wraps = await page.locator('[data-testid="validity-badge"]')
    .evaluateAll((els) => els.map((el) => el.scrollHeight > el.clientHeight + 1));
  expect(wraps.every((w) => !w)).toBe(true);
});

test("006 T017：768px 视口 6 列矩阵无页面级横向滚动 + 列头单行", async ({ page }) => {
  await page.goto("/policies");
  await page.waitForSelector('[data-testid="row-docno"]', { timeout: 15000 });
  // 页面级无横向滚动（表格容器内部可滚，research.md R6）
  const over = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
  // 列头单行不换行（LEARNINGS 004 几何口径）
  const wraps = await page.locator(".el-table__header th")
    .evaluateAll((els) => els.map((el) => el.scrollHeight > el.clientHeight + 1));
  expect(wraps.every((w) => !w)).toBe(true);
});
