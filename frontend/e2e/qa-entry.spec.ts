import { test, expect } from "@playwright/test";

/**
 * 005 US2 e2e（quickstart §2/§3 固化）：T006/T007 验证载体。
 * T006：/qa?q= 路由参数自动填入并提交（002 契约 §1a，真实流式链路）；
 * T007：首页搜索提交/空输入提示/高频点击三场景。
 * DOM 口径：输入框 qa-input；用户气泡 .self-end（文本=问题）；
 * qa-conclusion 常驻容器初始为占位文案"输入问题开始查询"，
 * 流式开始后内容变化——断言等待最终态（poll-retry，非固定 sleep）。
 */

async function expectAutoAsk(page: import("@playwright/test").Page, question: string) {
  // 自动提交证据：用户气泡出现（文本=问题）；send() 发送后清空输入框属预期
  await expect(page.locator("[data-testid=qa-user-bubble]").first()).toContainText(question.slice(0, 8), { timeout: 30000 });
  // 结论块离开占位文案（流式回答开始）
  await expect(page.locator('[data-testid="qa-conclusion"]').last())
    .not.toContainText("输入问题开始查询", { timeout: 30000 });
}

// 审查三轮 #10：真实 LLM 付费请求守卫——CI/无 key 环境设 E2E_SKIP_LIVE_QA=1
// 跳过这 3 条（其余断言走 mock 无费用）；本地收口默认跑（成本 <0.01 元/次）
const liveQa = process.env.E2E_SKIP_LIVE_QA === "1" ? test.skip : test;

liveQa("§2 T006：/qa?q= 自动填入并提交（流式回答出现）", async ({ page }) => {
  await page.goto("/qa?q=" + encodeURIComponent("租房提取公积金需要什么材料"));
  await expectAutoAsk(page, "租房提取公积金需要什么材料");
});

test("§2 T006 回归：无 ?q= 进入问答页不自动提交", async ({ page }) => {
  await page.goto("/qa");
  await expect(page.locator('[data-testid="qa-input"]')).toHaveValue("");
  await page.waitForTimeout(1500); // 给足误触发窗口（若有自动提交会出用户气泡）
  await expect(page.locator("[data-testid=qa-user-bubble]")).toHaveCount(0);
  await expect(page.locator('[data-testid="qa-conclusion"]').first())
    .toContainText("您好！我是郑州民生政策研判助手");
});

liveQa("§2 T007：首页搜索提交 → 直达问答自动提问（FR-002）", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-testid="home-search-input"]')
    .fill("租房提取公积金需要什么材料");
  await page.locator('[data-testid="home-search-btn"]').click();
  // 跳转问答页（审查 1：QaPage 挂载后清 ?q= 防重复付费提问，URL 为 /qa）
  await expect(page).toHaveURL(/\/qa$/);
  await expectAutoAsk(page, "租房提取公积金需要什么材料");
});

test("§2 T007：空/纯符号提交 → 提示「请输入政策问题」且不跳转（FR-002）", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-testid="home-search-btn"]').click(); // 空输入
  await expect(page.locator('[data-testid="search-hint"]')).toContainText("请输入政策问题");
  expect(new URL(page.url()).pathname).toBe("/");
  // 纯符号
  await page.locator('[data-testid="home-search-input"]').fill("？？！！");
  await page.locator('[data-testid="home-search-btn"]').click();
  await expect(page.locator('[data-testid="search-hint"]')).toContainText("请输入政策问题");
  expect(new URL(page.url()).pathname).toBe("/");
});

liveQa("§3 T007：高频问题点击 → 等价搜索提交（FR-003）", async ({ page }) => {
  await page.goto("/");
  // 006 T009：faq-item → question-item；nth(1)=id 2 离职后公积金怎么提取？
  await page.locator('[data-testid="question-item"]').nth(1).click();
  await expect(page).toHaveURL(/\/qa$/);
  await expectAutoAsk(page, "离职后公积金怎么提取？");
});
