import { test, expect } from "@playwright/test";

/**
 * 005 首页 e2e（quickstart 场景固化）。
 * §1 首页结构完整（AC-F4-01）：六要素 + 声明滚动仍可见（几何断言，
 * LEARNINGS：布局用 getBoundingClientRect 不靠类名）。
 * 前置：dev 栈真实运行（vite 代理 → backend → PG）。
 */

test("§1 首页六要素齐全（AC-F4-01）", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/");
  // ① 非官方声明条
  await expect(page.locator('[data-testid="disclaimer-banner"]'))
    .toContainText("非官方声明");
  // ② 大搜索框
  await expect(page.locator('[data-testid="home-search-input"]')).toBeVisible();
  // ③ 三分类卡片
  await expect(page.locator('[data-testid="category-card"]')).toHaveCount(3);
  // ④ 高频问题 12 条
  await expect(page.locator('[data-testid="faq-item"]')).toHaveCount(12);
  // ⑤ 政策库入口
  await expect(page.locator('[data-testid="library-entry"]')).toHaveAttribute("href", "/policies");
  // ⑥ 数据更新日期（真实 meta 端点：非「暂无数据」）
  const updated = page.locator('[data-testid="last-updated"]');
  await expect(updated).not.toContainText("暂无数据");
  await expect(updated).toContainText(/更新日期：\d{4}-\d{2}-\d{2}/);
  expect(errors).toEqual([]);
});

test("§1 非官方声明滚动时仍可见（几何断言）", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-testid="disclaimer-banner"]').waitFor();
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(200); // 滚动完成
  const box = await page.locator('[data-testid="disclaimer-banner"]')
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
  // fixed 顶栏：滚动后仍贴视口顶部且可见
  expect(Math.abs(box.top)).toBeLessThanOrEqual(1);
  expect(box.bottom).toBeGreaterThan(0);
});
