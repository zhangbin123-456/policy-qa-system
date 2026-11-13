import { test, expect } from "@playwright/test";

/**
 * 005 T011 e2e（quickstart §6 固化）：窄屏（<768px）首页响应式。
 * spec Edge Cases：三卡片纵向堆叠、搜索框全宽、高频问题单列、无横向滚动。
 * 几何断言（LEARNINGS：布局不靠类名）——用 boundingRect 判列数/宽度。
 * 桌面布局不变由现有 1280px 视口 e2e 覆盖。
 */

test.use({ viewport: { width: 375, height: 800 } }); // 手机窄屏

test("§6 窄屏：三卡片纵向堆叠（几何判列数）", async ({ page }) => {
  await page.goto("/");
  const cards = page.locator('[data-testid="category-card"]');
  await expect(cards).toHaveCount(3);
  const boxes = await cards.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width };
    }));
  // 三卡片 x 相同（单列）、y 递增（纵向堆叠）
  expect(new Set(boxes.map((b) => Math.round(b.x))).size).toBe(1);
  expect(boxes[0].y).toBeLessThan(boxes[1].y);
  expect(boxes[1].y).toBeLessThan(boxes[2].y);
});

test("§6 窄屏：搜索框容器全宽（占视口宽度除 padding）", async ({ page }) => {
  await page.goto("/");
  // 搜索框容器 = input 的 form 祖先（容器全宽；input 为 flex-1 让位于图标与按钮）
  const form = page.locator('[data-testid="home-search-input"]').locator("xpath=ancestor::form");
  const box = await form.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right };
  });
  // 375px 视口：容器横跨（左右各留 24px 页面 padding）
  expect(box.right - box.left).toBeGreaterThan(320);
  expect(box.left).toBeGreaterThanOrEqual(20);
});

test("§6 窄屏：高频问题单列（几何判列数）", async ({ page }) => {
  await page.goto("/");
  // 006 T009：faq-item → question-item（20 题网格，设计内变更）
  const items = page.locator('[data-testid="question-item"]');
  await expect(items).toHaveCount(20);
  const boxes = await items.evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: r.y };
    }));
  // 全部 x 相同（单列）
  expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
});

test("§6 窄屏：无横向滚动（scrollWidth ≤ innerWidth）", async ({ page }) => {
  await page.goto("/");
  const over = await page.evaluate(() =>
    document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
});

test("审查三轮 #5：极窄屏（320px）固定 header 不遮挡 hero 标题（几何断言）", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const boxes = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="disclaimer-banner"]');
    const h1 = document.querySelector("main h1");
    if (!header || !h1) return null;
    const hr = header.getBoundingClientRect();
    const r = h1.getBoundingClientRect();
    return { headerBottom: hr.bottom, titleTop: r.top };
  });
  expect(boxes).not.toBeNull();
  // main 补偿必须 ≥ 固定 header 高度（声明条换行增高时也不遮挡）
  expect(boxes!.titleTop).toBeGreaterThanOrEqual(boxes!.headerBottom);
});
