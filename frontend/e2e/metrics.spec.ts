import { test, expect } from "@playwright/test";

/**
 * 006 T011 e2e（quickstart §1）：首页新增区块验收。
 * ① metrics 五指标数值/口径（FR-001，与 eval-report-final.md 终值一致）
 * ② 官方直达 4 入口新标签外链（FR-002 / US2 验证并入）
 * ③ 20 题 4 tab 计数与切换（FR-005）
 * ④ 热搜按钮/题目点击跳 /qa（FR-005 交互）
 * ⑤ footer 全站四页出现（FR-003，main.ts 全局挂载）
 */

test("metrics 看板：五指标数值与评测终值一致 + 口径标注", async ({ page }) => {
  await page.goto("/");
  await page.waitForSelector('[data-testid="metrics-board"]');
  const values = await page
    .locator('[data-testid="metric-value"]')
    .allTextContents();
  expect(values.map((v) => v.trim())).toEqual([
    "95.5%",
    "92.4%",
    "89.7%",
    "100%",
    "0.912",
  ]);
  await expect(page.locator('[data-testid="metrics-board"]'))
    .toContainText("自建评测集 69 题");
  // 进度条宽度与数值一致（几何断言，LEARNINGS 004）
  const widths = await page
    .locator('[data-testid="metric-bar-fill"]')
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).style.width));
  expect(widths).toEqual(["95.5%", "92.4%", "89.7%", "100%", "91.2%"]);
});

test("官方直达：4 入口外链属性 + 热线行（US2）", async ({ page }) => {
  await page.goto("/");
  const links = page.locator('[data-testid="official-link"]');
  await expect(links).toHaveCount(4);
  for (const i of [0, 1, 2, 3]) {
    const l = links.nth(i);
    await expect(l).toHaveAttribute("target", "_blank");
    await expect(l).toHaveAttribute("rel", /noreferrer/);
  }
  await expect(links.first()).toHaveAttribute(
    "href",
    "https://zzgjj.zhengzhou.gov.cn",
  );
  // 热线行在左卡（官方直达卡）内；右卡为合规说明
  await expect(page.locator("body")).toContainText("0371-12345");
  await expect(page.locator("body")).toContainText("0371-12329");
});

test("20 题网格：tab 计数与切换过滤", async ({ page }) => {
  await page.goto("/");
  const tabs = page.locator('[data-testid="question-tab"]');
  await expect(tabs).toHaveCount(4);
  await expect(page.locator('[data-testid="question-item"]')).toHaveCount(20);
  await tabs.nth(1).click(); // 公积金
  await expect(page.locator('[data-testid="question-item"]')).toHaveCount(8);
  await tabs.nth(3).click(); // 落户
  await expect(page.locator('[data-testid="question-item"]')).toHaveCount(4);
});

// 点击跳 /qa 触发真实 LLM 提问 → 付费守卫（与 qa-entry.spec 同口径）
const liveQa = process.env.E2E_SKIP_LIVE_QA === "1" ? test.skip : test;

liveQa("热搜按钮与题目点击 → /qa 自动提问（FR-002 链路）", async ({ page }) => {
  // 002 设计行为：提交后立即清 q（LEARNINGS 005：断言稳定终态 /qa$，不追瞬态 ?q=）
  await page.goto("/");
  // 热搜按钮（hero 4 按钮组）
  await page.locator('[data-testid="hero-hot-question"]').first().click();
  await expect(page).toHaveURL(/\/qa$/);
  await page.goto("/");
  // 题目网格
  await page.locator('[data-testid="question-item"]').first().click();
  await expect(page).toHaveURL(/\/qa$/);
});

test("footer：全站四页出现（版权 + 基准日）", async ({ page }) => {
  const paths = [
    "/",
    "/qa",
    "/policies",
    "/policies/" + encodeURIComponent("郑政办〔2023〕26号"),
  ];
  for (const p of paths) {
    await page.goto(p);
    await page.waitForSelector("footer");
    await expect(page.locator("footer"))
      .toContainText("© 2026 郑州政策问答实验项目");
    await expect(page.locator("footer"))
      .toContainText("数据校验基准日：2026-11-11");
  }
});
