import { test, expect } from "@playwright/test";

/**
 * L2 视觉回归：DESIGN.md token 翻译成 getComputedStyle 断言 + 截图基线。
 * token 事实来源：specs/design-reference/stitch-export/civic_intelligence_system/DESIGN.md
 *   - Primary Navy #1E40AF（分类/时效 chip 激活态、原文链接）
 *   - Valid #059669 / Revised #D97706 / Expired #DC2626（§Semantic Lifecycle Accents）
 *   - D7：文号/日期/条款号等宽（JetBrains Mono → font-mono）
 *   - §Shapes：角标方角 4px（rounded），非胶囊（rounded-full）
 * 截图基线：e2e/visual-token.spec.ts-snapshots/（首跑生成 → 人审裁决后入库）
 * 006 T011：新增首页 token 断言 + 截图基线（metrics 看板/20 题网格/footer）。
 */

test.describe("L2 token 断言 · 首页", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector('[data-testid="metrics-board"]', { timeout: 15000 });
  });

  test("metrics 数值主色 = Primary Navy #1E40AF", async ({ page }) => {
    const v = page.locator('[data-testid="metric-value"]').first();
    const color = await v.evaluate(
      (el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(30, 64, 175)");
  });

  test("20 题 tab 激活态 = Primary Navy #1E40AF 白字", async ({ page }) => {
    const tab = page.locator('[data-testid="question-tab"]').first();
    const bg = await tab.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe("rgb(30, 64, 175)");
  });

  test("文号/域名等宽（D7：computed fontFamily 含 mono）", async ({ page }) => {
    const domains = page.locator('[data-testid="official-link"] span.font-mono').first();
    const family = await domains.evaluate(
      (el) => getComputedStyle(el).fontFamily);
    expect(family.toLowerCase()).toContain("mono");
  });

  test("首页截图基线", async ({ page }) => {
    await expect(page).toHaveScreenshot("home-page.png", {
      fullPage: false,
      animations: "disabled",
    });
  });
});

test.describe("L2 token 断言 · 政策库页", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/policies");
    await page.waitForSelector('[data-testid="row-docno"]', { timeout: 15000 });
  });

  test("激活 chip 主色 = Primary Navy #1E40AF", async ({ page }) => {
    const chip = page.locator('[data-testid="validity-chip"]').first();
    const color = await chip.evaluate(
      (el) => getComputedStyle(el).backgroundColor);
    expect(color).toBe("rgb(30, 64, 175)");
  });

  test("现行有效状态点色 = Valid #059669", async ({ page }) => {
    const dot = page.locator('[data-testid="validity-dot"]').first();
    const color = await dot.evaluate(
      (el) => getComputedStyle(el).backgroundColor);
    expect(color).toBe("rgb(5, 150, 105)");
  });

  test("文号等宽（D7：computed fontFamily 含 mono）", async ({ page }) => {
    const docNo = page.locator('[data-testid="row-docno"]').first();
    const family = await docNo.evaluate(
      (el) => getComputedStyle(el).fontFamily);
    expect(family.toLowerCase()).toContain("mono");
  });

  test("角标方角（4px rounded，非胶囊 rounded-full）", async ({ page }) => {
    const badge = page.locator('[data-testid="validity-badge"]').first();
    const radius = await badge.evaluate(
      (el) => getComputedStyle(el).borderRadius);
    expect(radius).toBe("4px");
  });

  test("列表页截图基线", async ({ page }) => {
    await expect(page).toHaveScreenshot("policy-library.png", {
      fullPage: false,
      animations: "disabled",
    });
  });
});

test.describe("L2 token 断言 · 阅读页", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(
      "/policies/" + encodeURIComponent("郑政办〔2023〕26号"));
    await page.waitForSelector('[data-testid="reader-docno"]', { timeout: 15000 });
  });

  test("官方原文链接主色 = Primary Navy #1E40AF", async ({ page }) => {
    const link = page.locator('[data-testid="source-link"]');
    const color = await link.evaluate(
      (el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(30, 64, 175)");
  });

  test("元信息文号/日期等宽（D7）", async ({ page }) => {
    const docNo = page.locator('[data-testid="reader-docno"]');
    expect((await docNo.evaluate(
      (el) => getComputedStyle(el).fontFamily)).toLowerCase()).toContain("mono");
    const date = page.locator('[data-testid="reader-date"]');
    expect((await date.evaluate(
      (el) => getComputedStyle(el).fontFamily)).toLowerCase()).toContain("mono");
  });

  test("阅读页截图基线", async ({ page }) => {
    await expect(page).toHaveScreenshot("policy-reader.png", {
      fullPage: false,
      animations: "disabled",
    });
  });
});
