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
  // ① 非官方声明条（2026-11-20 裁决：三页统一 QaTopBar）
  await expect(page.locator('[data-testid="qa-topbar"]'))
    .toContainText("非官方声明");
  // ② 大搜索框
  await expect(page.locator('[data-testid="home-search-input"]')).toBeVisible();
  // ③ 三分类卡片
  await expect(page.locator('[data-testid="category-card"]')).toHaveCount(3);
  // ④ 20 题网格（006 T009：12 条 FaqList → 20 题 QuestionGrid，设计内变更）
  await expect(page.locator('[data-testid="question-item"]')).toHaveCount(20);
  // ⑤ 政策库入口（统一 header 导航三项内含 /policies 链接）
  await expect(page.locator('[data-testid="qa-topbar-nav"]').filter({ hasText: "政策库" }))
    .toHaveAttribute("href", "/policies");
  // ⑥ 数据更新日期（真实 meta 端点：非「暂无数据」）
  const updated = page.locator('[data-testid="last-updated"]');
  await expect(updated).not.toContainText("暂无数据");
  await expect(updated).toContainText(/更新日期：\d{4}-\d{2}-\d{2}/);
  expect(errors).toEqual([]);
});

test("§1 非官方声明滚动时仍可见（几何断言）", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-testid="qa-topbar"]').waitFor();
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(200); // 滚动完成
  const box = await page.locator('[data-testid="qa-topbar"]')
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    });
  // fixed 顶栏：滚动后仍贴视口顶部且可见
  expect(Math.abs(box.top)).toBeLessThanOrEqual(1);
  expect(box.bottom).toBeGreaterThan(0);
});

test("§5 T010：首页日期与 meta 端点值一致（误差 <1 天，FR-007/SC-004）", async ({ page }) => {
  // 直接消费 meta API 取真实值（同源比对零时区歧义）
  const meta = await page.request.get("/policies/meta");
  expect(meta.ok()).toBe(true);
  const body = await meta.json() as { last_updated: string | null; total: number; current_total: number };
  expect(body.last_updated).toBeTruthy();
  await page.goto("/");
  // 审查 13：用自动重试断言（非一次性 textContent——与 onMounted meta fetch 竞态防 flake）
  await expect(page.locator('[data-testid="last-updated"]'))
    .toContainText(body.last_updated!);
  // 收录数与 meta total 一致（2026-11-20 裁决：header 计数=全部文件数，替代四轮 #14 现行口径）
  const banner = page.locator('[data-testid="qa-topbar"]');
  await expect(banner).toContainText(`已收录：${body.total} 份政策文件`);
});
