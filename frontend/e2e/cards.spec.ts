import { test, expect } from "@playwright/test";

/**
 * 005 US3 e2e（quickstart §4 固化）：T008/T009 验证载体。
 * T008：点击分类卡片 → 政策库预选分类（时效默认现行有效，004 契约 §3）；
 * T009：9 个子类入口逐一点检——每类跳 /policies?keyword=X&validity=all
 * 结果非空（真实后端命中率点检；词表经 2026-11-08 裁决：随迁→居住证、
 * 子类时效口径 validity=all）。
 */

test("§4 T008：点击「医保」卡片 → 政策库预选医保（时效仍现行有效）", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-testid="category-card"]').nth(1).click(); // 医保
  await expect(page).toHaveURL(/\/policies\?category=/);
  // 预选 chip 激活态（data-testid 同 004：category-chip）
  const chips = page.locator('[data-testid="category-chip"]');
  await expect(chips.filter({ hasText: "医保" }).first())
    .toHaveClass(/active|text-\[#1E40AF]|border-\[#1E40AF]/);
  // 时效仍默认现行有效：表格行角标无「已废止」（validity-badge 为表格角标；
  // validity-chip 是筛选按钮，勿混用）
  await page.waitForSelector('[data-testid="validity-badge"]', { timeout: 15000 });
  const rows = await page.locator('[data-testid="validity-badge"]').allTextContents();
  expect(rows.some((t) => t.includes("已废止"))).toBe(false);
});

test("§4 T009：9 个子类入口命中率点检（每类结果非空）", async ({ page }) => {
  test.setTimeout(90000); // 审查 14：9 轮页面往返，负载下 30s 默认预算不足
  const EXPECTED: Record<string, string> = {
    "提取": "提取",
    "贷款": "贷款",
    "缴存": "缴存",
    "报销": "报销",
    "参保": "参保",
    "异地": "异地",
    "人才": "人才",
    "购房": "购房",
    "居住证": "居住证",
  };
  await page.goto("/");
  const entries = page.locator('[data-testid="subcategory-entry"]');
  await expect(entries).toHaveCount(9);
  for (let i = 0; i < 9; i++) {
    const word = (await entries.nth(i).textContent())?.trim() ?? "";
    const expectKeyword = EXPECTED[word];
    expect(expectKeyword, `未知子类词: ${word}`).toBeDefined();
    // 点击子类 → 跳政策库（带 keyword + validity=all）
    await entries.nth(i).click();
    await expect(page).toHaveURL(new RegExp(
      "/policies\\?keyword=" + encodeURIComponent(word) + "&validity=all"));
    // 搜索结果非空（真实后端）：表格行角标可见且无「未找到匹配」空态
    const empty = page.locator("text=未找到匹配的政策文件");
    await expect(page.locator('[data-testid="validity-badge"]').first())
      .toBeVisible({ timeout: 15000 });
    expect(await empty.count(), `子类「${word}」命中为空`).toBe(0);
    // 四轮 #24：浏览器后退回首页（SPA popstate 重挂载，无整页重载——
    // 原实现每轮 page.goto("/") 整页重载 9 次）
    if (i < 8) {
      await page.goBack();
      await expect(page.locator('[data-testid="subcategory-entry"]').first()).toBeVisible();
    }
  }
});
