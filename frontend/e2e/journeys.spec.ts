import { test, expect } from "@playwright/test";

/**
 * 完整功能链路安全网（test-routing-advisor 缺口③ → full-chain-testing，2026-11-09）。
 * 两条 P0 跨 feature 旅程（SC-002 主路径）：
 *   J1 首页 → 智能问答 → 引用溯源（005 → 002 → 003 → 001）
 *   J2 首页 → 政策库 → 政策阅读（005 → 004 → 001）
 * 跳步全 UI 可走段（无定时/异步后台/跨通道）；J1 引用段走真实 LLM
 * （E2E_SKIP_LIVE_QA=1 跳过，付费守卫同 qa-entry.spec 口径）；J2 无外部边界全跑。
 * 断言全部 Playwright 自动重试等最终态（poll-retry，禁固定 sleep）。
 * 通路清单 / journey↔AC 可追溯：specs/005-home-navigation/journeys.md。
 */

const liveQa = process.env.E2E_SKIP_LIVE_QA === "1" ? test.skip : test;

// ---- J1：005 首页 → 002 问答 → 003 引用侧栏 → 001 数据 ----
liveQa("J1：首页搜索 → /qa 自动提问 → 流式回答 → 引用侧栏条目（005→002→003→001）", async ({ page }) => {
  test.setTimeout(180000); // 真实 LLM 流：SSE + 打字机排空 + 引用到达
  // ① 005 入口：首页搜索提交（FR-002）
  await page.goto("/");
  const q = "租房提取公积金需要什么材料";
  await page.locator('[data-testid="home-search-input"]').fill(q);
  await page.locator('[data-testid="home-search-btn"]').click();
  // ② 005→002 交接：落在 /qa 页（q 参数提交后即被清理——002 契约设计：
  // 审查 1「刷新/前进后退不重复付费提问」；交接证据在③的用户气泡与流式开始）
  await expect(page).toHaveURL(/\/qa$/);
  // ③ 002 入口：用户气泡含问题 + 流式结论块离开占位（SSE 开始）
  await expect(page.locator("[data-testid=qa-user-bubble]").first()).toContainText(q.slice(0, 8), { timeout: 30000 });
  await expect(page.locator('[data-testid="qa-conclusion"]').last())
    .not.toContainText("输入问题开始查询", { timeout: 30000 });
  // ④ 002→003 交接（本缺口核心段）：引用侧栏条目出现（真实流 citations 事件）
  await expect(page.locator('[data-testid="citation-entry"]').first())
    .toBeVisible({ timeout: 90000 });
  // ⑤ 001→003 数据交接：侧栏条目带时效角标文本（001 时效状态渲染）
  await expect(page.locator('[data-testid="qa-citation-rail"]'))
    .toContainText(/现行有效|已废止|已修订|未确认/, { timeout: 90000 });
});

// ---- J2：005 首页 → 004 政策库 → 004 阅读页 → 001 数据（+ 四轮 #8 返回保留筛选） ----
test("J2：首页卡片 → 政策库预选 → 列表 → 阅读页 → 返回保留筛选（005→004→001）", async ({ page }) => {
  test.setTimeout(90000);
  // ① 005→004 交接：点击「医保」卡片 → /policies?category=
  await page.goto("/");
  await page.locator('[data-testid="category-card"]').nth(1).click();
  await expect(page).toHaveURL(/\/policies\?category=/);
  // ② 004→001 数据交接：列表行出现 + 默认现行口径无「已废止」角标
  await expect(page.locator('[data-testid="row-title-link"]').first()).toBeVisible({ timeout: 15000 });
  const badges = await page.locator('[data-testid="validity-badge"]').allTextContents();
  expect(badges.some((t) => t.includes("已废止"))).toBe(false);
  // ③ 004 列表→阅读交接：点首行 → /policies/<doc_no>
  await page.locator('[data-testid="row-title-link"]').first().click();
  await expect(page).toHaveURL(/\/policies\/.+/, { timeout: 15000 });
  // ④ 001 数据交接：阅读页元信息卡渲染（文号非空）
  await expect(page.locator('[data-testid="reader-meta"]')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-testid="reader-docno"]')).not.toHaveText("");
  // ⑤ 四轮 #8 交接：返回 → 恢复 category=医保 筛选（sessionStorage 路径）
  await page.locator('[data-testid="back-link"]').click();
  await expect(page).toHaveURL(/\/policies\?category=/, { timeout: 15000 });
  await expect(page.locator('[data-testid="category-chip"]').filter({ hasText: "医保" }).first())
    .toHaveClass(/text-\[#1E40AF]|border-\[#1E40AF]/);
});

test("J2 直连分支：无 sessionStorage → 阅读页返回裸 /policies（四轮 #8 降级）", async ({ page }) => {
  test.setTimeout(60000);
  // 直接进入阅读页（绕过库页 → 无筛选记录）
  await page.goto("/policies/" + encodeURIComponent("郑政〔2025〕14号"));
  await expect(page.locator('[data-testid="back-link"]')).toBeVisible({ timeout: 15000 });
  await page.locator('[data-testid="back-link"]').click();
  await expect(page).toHaveURL(/\/policies$/);
  await expect(page.locator('[data-testid="filter-panel"]')).toBeVisible({ timeout: 15000 });
});
