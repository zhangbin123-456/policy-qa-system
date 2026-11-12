import { test, expect } from "@playwright/test";

/**
 * 审计 #2 回归（2026-11-12）：/qa 输入行 390px 视口横向溢出 25px
 * （qa-send 按钮 static 定位 L341→R415 超出视口）。
 * 根因：input.flex-1 缺 min-w-0（input 默认 min-width:auto 阻止 flex 收缩）。
 * 修复：ChatStream.vue 输入框加 min-w-0。
 *
 * 说明：390px 低于项目 ≥768px 支持线（用户裁决 2026-11-08「移动端适配暂缓」），
 * 本文件用 test.use 局部视口只卡「输入行不溢出」这一条，不代表恢复
 * <768px 全量支持承诺（responsive.spec.ts 裁决注释为口径事实源）。
 */
test.use({ viewport: { width: 390, height: 844 } });

test("/qa 输入行 390px 视口无横向溢出", async ({ page }) => {
  await page.goto("/qa");
  await page.waitForSelector('[data-testid="qa-input"]');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  const sendRight = await page
    .locator('[data-testid="qa-send"]')
    .evaluate((el) => el.getBoundingClientRect().right);
  expect(sendRight).toBeLessThanOrEqual(390);
});
