import { test, expect } from "@playwright/test";

/**
 * 007 收口 e2e（T015，quickstart §1-§5 固化）：US1-5 全场景断言。
 * - 骨架类断言无 LLM 费用（静态 DOM/几何/交互）；
 * - live 断言（E2E_SKIP_LIVE_QA=1 跳过）走真实流式链路：
 *   陷阱题（已修订文件触发对比卡）+ 现行题反证 + 反馈栏真实耗时。
 * 几何断言优先（LEARNINGS 004）；poll-retry 等最终态（LEARNINGS 006）。
 */

// 审查三轮 #10 同款守卫：CI/无 key 环境设 E2E_SKIP_LIVE_QA=1 跳过 live 断言
const liveQa = process.env.E2E_SKIP_LIVE_QA === "1" ? test.skip : test;

// ---- §1 页面骨架（US1） ----

test("§1 骨架：顶栏 + 操作副栏 + 7:5 双栏几何（≥1280px）", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1280, "7:5 双栏仅桌面断点（lg 以下叠放）");
  await page.goto("/qa");
  // 顶栏：声明条 + 品牌 + 导航 + 域切换 + 头像
  await expect(page.locator('[data-testid="qa-topbar"]')).toBeVisible();
  await expect(page.locator('[data-testid="qa-topbar"]')).toContainText("非官方声明");
  await expect(page.locator('[data-testid="qa-topbar"]')).toContainText("郑州政策问答");
  await expect(page.locator('[data-testid="qa-topbar"]')).toContainText("非官方 · 学术研究项目");
  await expect(page.locator('[data-testid="qa-topbar-avatar"]')).toBeVisible();
  // 副栏：会话徽章常驻；0 轮多轮记忆隐藏
  await expect(page.locator('[data-testid="qa-subheader"]')).toContainText("免登录游客会话");
  await expect(page.locator('[data-testid="qa-subheader-turns"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="qa-subheader-reset"]')).toContainText("清空重置会话");
  // 7:5 双栏几何（LEARNINGS 004：几何断言优于类名断言；
  // a1a0514 空状态提交移除 .chat-area class，改用稳定 testid）
  const ratio = await page.evaluate(() => {
    const grid = document.querySelector('[data-testid="qa-chat-grid"]');
    if (!grid) return null;
    const cols = grid.children;
    if (cols.length < 2) return null;
    const left = cols[0].getBoundingClientRect().width;
    const right = cols[1].getBoundingClientRect().width;
    return { left, right, ratio: left / right };
  });
  expect(ratio).not.toBeNull();
  expect(ratio!.ratio).toBeGreaterThan(1.2); // 7/5 = 1.4，容差下限
  expect(ratio!.ratio).toBeLessThan(1.65);
});

test("§1 导航：当前页高亮 + 跳转政策库 + 域切换跳 /policies?category=", async ({ page }) => {
  test.skip(page.viewportSize()!.width < 1280, "导航与域切换仅桌面断点（lg/md 以下隐藏）");
  await page.goto("/qa");
  // 当前页「智能政策问答」高亮（aria-current）
  const active = page.locator('[data-testid="qa-topbar-nav"][aria-current="page"]');
  await expect(active).toContainText("智能政策问答");
  // 域切换 → 政策库对应域筛选
  await page.locator('[data-testid="qa-topbar-domain"]').first().click();
  await expect(page).toHaveURL(/\/policies\?category=/);
  // 政策库页域筛选生效（004 契约：category 参数 → 「公积金」chip 选中态）
  await expect(page.locator('[data-testid="filter-panel"]')).toBeVisible();
  await expect(page.locator('[data-testid="category-chip"]').filter({ hasText: "公积金" }).first())
    .toHaveClass(/bg-\[#1E40AF\]/);
});

test("§1 清空重置会话：确认后对话清空（live 流后清空）", async ({ page }) => {
  test.skip(process.env.E2E_SKIP_LIVE_QA === "1", "live 守卫");
  await page.goto("/qa?q=" + encodeURIComponent("租房提取公积金需要什么材料"));
  await expect(page.locator("[data-testid=qa-user-bubble]").first()).toBeVisible({ timeout: 30000 });
  // 副栏轮数 ≥1
  await expect(page.locator('[data-testid="qa-subheader-turns"]')).toContainText(/1 轮/);
  // 清空：dialog 确认
  page.on("dialog", (d) => d.accept());
  await page.locator('[data-testid="qa-subheader-reset"]').click();
  await expect(page.locator("[data-testid=qa-user-bubble]")).toHaveCount(0);
  await expect(page.locator('[data-testid="qa-subheader-turns"]')).toHaveCount(0);
});

// ---- §2 引用溯源中心（US2） ----

test("§2 引用中心头部：标题 + 核验基准徽章 + 空态文案", async ({ page }) => {
  await page.goto("/qa");
  const rail = page.locator('[data-testid="qa-citation-rail"]');
  await expect(rail).toContainText("引用溯源与时效审核中心");
  await expect(rail).toContainText("核验基准：2026-11-11");
  await expect(rail).toContainText("等待提问触发溯源引擎");
});

// ---- §3 已废止对比卡（US3，live） ----

liveQa("§3 陷阱题：已修订文件命中 → 对比卡渲染（删除线+替代行+拦截说明）", async ({ page }) => {
  // 年份词 + 有效性追问 → 历史意图分支召回已修订文件（LEARNINGS 2026-11-11）
  await page.goto("/qa?q=" + encodeURIComponent("2025年度郑州公积金缴存基数标准现在还有效吗"));
  await expect(page.locator('[data-testid="qa-conclusion"]').last())
    .not.toContainText("输入问题开始查询", { timeout: 30000 });
  await expect(page.locator('[data-testid="temporal-guard-card"]').first())
    .toBeVisible({ timeout: 30000 });
  const card = page.locator('[data-testid="temporal-guard-card"]').first();
  await expect(card).toContainText("时效陷阱拦截");
  await expect(card.locator('[data-testid="temporal-title"]')).toHaveClass(/line-through/);
  await expect(card).toContainText("不将其作为现行政策依据");
});

liveQa("§3 现行题反证：仅命中现行文件 → 对比卡不渲染", async ({ page }) => {
  await page.goto("/qa?q=" + encodeURIComponent("郑州公积金贷款最高额度是多少？"));
  await expect(page.locator('[data-testid="qa-conclusion"]').last())
    .not.toContainText("输入问题开始查询", { timeout: 30000 });
  // 引用条目出现（有 citations）而对比卡不出现
  await expect(page.locator('[data-testid="citation-entry"]').first())
    .toBeVisible({ timeout: 30000 });
  await expect(page.locator('[data-testid="temporal-guard-card"]')).toHaveCount(0);
});

// ---- §4 对话流（US4，live 部分） ----

liveQa("§4 反馈栏：真实耗时格式 + 检索片段数 + 官方入口按域", async ({ page }) => {
  await page.goto("/qa?q=" + encodeURIComponent("租房提取公积金需要什么材料、能提多少？"));
  await expect(page.locator('[data-testid="qa-feedback"]').first())
    .toBeVisible({ timeout: 30000 });
  const bar = page.locator('[data-testid="qa-feedback"]').first();
  await expect(bar).toContainText(/响应耗时 \d+\.\d{2}s · 检索片段 \d+ 条/);
  await expect(bar).toContainText("复制回复");
  await expect(bar).toContainText("有帮助");
  await expect(bar).toContainText("有出入");
  // 官方入口：公积金域 → 公积金中心 + 郑好办
  await expect(page.locator('[data-testid="qa-official-entry"]').first()).toBeVisible();
  await expect(page.locator('[data-testid="qa-official-entry"]').first())
    .toContainText("郑州住房公积金管理中心");
  await expect(page.locator('[data-testid="qa-official-entry"]').first())
    .toContainText("郑好办政务入口");
});

// ---- §5 输入区（US5） ----

test("§5 输入区：3 chips 点击填入不提交 + 字数计数 + 按钮「提问」", async ({ page }) => {
  await page.goto("/qa");
  const chips = page.locator('[data-testid="qa-quick-chip"]');
  await expect(chips).toHaveCount(3);
  // 点击填入不提交：无用户气泡出现
  await chips.first().click();
  await expect(page.locator('[data-testid="qa-input"]')).toHaveValue("离职后公积金怎么提取？");
  await page.waitForTimeout(800); // 误提交窗口
  await expect(page.locator("[data-testid=qa-user-bubble]")).toHaveCount(0);
  // 字数计数
  await expect(page.locator('[data-testid="qa-char-count"]')).toContainText(/\/ 200 字/);
  // 按钮文案
  await expect(page.locator('[data-testid="qa-send"]')).toContainText("提问");
});

test("§5 顶栏无明暗切换/GitHub（预审表 R8/R9）；全中文无英文标签", async ({ page }) => {
  await page.goto("/qa");
  await expect(page.locator('[aria-label="切换明暗外观"]')).toHaveCount(0);
  const topbarText = await page.locator('[data-testid="qa-topbar"]').textContent();
  expect(topbarText).not.toContain("GitHub");
  expect(topbarText).not.toContain("SESSION");
});
