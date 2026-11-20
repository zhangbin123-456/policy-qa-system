import { describe, test, expect, vi, afterEach, beforeEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import HomePage from "../src/pages/HomePage.vue";
import { homeConfig } from "../src/config/home-config";

/**
 * 005 T004 RED→GREEN：首页六要素（AC-F4-01 / FR-001/007 骨架）。
 * 六要素：① 非官方声明条（fixed）② 大搜索框（占位文案）③ 三分类卡片
 * ④ 高频问题区（12 条）⑤ 政策库入口 ⑥ 数据更新日期（meta 端点消费，
 * 失败/null → "暂无数据"）。
 * 视觉：DESIGN.md（Slate 画布/白面板/1px 边框/8pt 网格）+ _1 样本形态。
 */

function installMeta(body: unknown, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok,
    status: ok ? 200 : 503,
    json: async () => body,
  } as Response)));
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HomePage 六要素（AC-F4-01）", () => {
  test("六要素齐全", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    // ① 非官方声明条（2026-11-20 裁决：三页统一 QaTopBar）
    const banner = w.find('[data-testid="qa-topbar"]');
    expect(banner.exists()).toBe(true);
    expect(banner.text()).toContain("非官方声明");
    expect(banner.text()).toContain("学术研究项目");
    // ② 大搜索框（占位文案来自配置）
    const input = w.find('[data-testid="home-search-input"]');
    expect(input.exists()).toBe(true);
    expect(input.attributes("placeholder")).toBe(homeConfig.searchPlaceholder);
    // ③ 三分类卡片
    const cards = w.findAll('[data-testid="category-card"]');
    expect(cards.length).toBe(3);
    // ④ 高频问题区（006 T009：12 条 FaqList → 20 题 QuestionGrid，设计内变更）
    const faq = w.findAll('[data-testid="question-item"]');
    expect(faq.length).toBe(20);
    // ⑤ 政策库入口（统一 header 导航三项内含 /policies 链接）
    const navLinks = w.findAll('[data-testid="qa-topbar-nav"]');
    const libLink = navLinks.find((n) => n.attributes("href") === "/policies");
    expect(libLink).toBeTruthy();
    // ⑥ 数据更新日期
    expect(w.find('[data-testid="last-updated"]').text()).toContain("2026-11-08");
  });

  test("2026-11-20 裁决：header 已收录=全部文件数（meta.total；替代四轮 #14 现行口径）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    expect(w.text()).toContain("已收录：127 份政策文件");
    expect(w.text()).not.toContain("现行政策条目");
  });

  test("四轮 S3：搜索框 maxlength=200（与 QA 输入框/后端口径一致）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    expect(w.find('[data-testid="home-search-input"]').attributes("maxlength")).toBe("200");
  });

  test("四轮 S3：超长问题（>200，程序化赋值绕过 maxlength）→ 提示且不跳转", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    await w.find('[data-testid="home-search-input"]').setValue("政".repeat(201));
    await w.find("form").trigger("submit");
    expect(w.find('[data-testid="search-hint"]').text()).toBe("问题过长，请精简后重试");
    expect(window.location.pathname).toBe("/");
  });

  test("统一 header fixed 定位（滚动时仍可见，宪法 IV / US4-AC1）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    const banner = w.find('[data-testid="qa-topbar"]');
    expect(banner.classes()).toContain("fixed");
    expect(banner.classes()).toContain("top-0");
  });

  test("搜索框占位与按钮：提交按钮存在（T007 实现交互）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    const btn = w.find('[data-testid="home-search-btn"]');
    expect(btn.exists()).toBe(true);
    expect(btn.text()).toContain("智能研判");
  });
});

describe("数据更新日期（FR-007 消费骨架，T010 细化）", () => {
  test("meta last_updated=null → 显示「暂无数据」", async () => {
    installMeta({ last_updated: null, total: 0, current_total: 0 });
    const w = mount(HomePage);
    await flushPromises();
    expect(w.find('[data-testid="last-updated"]').text()).toContain("暂无数据");
    // 收录数 0 时不显示误导性数字
    expect(w.find('[data-testid="last-updated"]').text()).not.toContain("0 份");
  });

  test("meta 请求失败（503）→ 显示「暂无数据」且页面其余要素可用", async () => {
    installMeta({ error: "服务暂时不可用" }, false);
    const w = mount(HomePage);
    await flushPromises();
    expect(w.find('[data-testid="last-updated"]').text()).toContain("暂无数据");
    expect(w.findAll('[data-testid="category-card"]').length).toBe(3);
    expect(w.findAll('[data-testid="question-item"]').length).toBe(20);
  });
});

describe("US2/US3 跳转（页面级组件直接 navigate，T007/T008/T009 验证）", () => {
  test("空/纯符号提交 → 提示「请输入政策问题」且不跳转（FR-002）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    // 空输入
    await w.find("form").trigger("submit");
    expect(w.find('[data-testid="search-hint"]').text()).toBe("请输入政策问题");
    expect(window.location.pathname).toBe("/");
    // 纯符号
    await w.find('[data-testid="home-search-input"]').setValue("？？！！");
    await w.find("form").trigger("submit");
    expect(w.find('[data-testid="search-hint"]').text()).toBe("请输入政策问题");
    expect(window.location.pathname).toBe("/");
  });

  test("搜索提交 → /qa?q=问题（FR-002）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    await w.find('[data-testid="home-search-input"]').setValue("租房提取公积金需要什么材料");
    await w.find("form").trigger("submit");
    expect(window.location.pathname).toBe("/qa");
    expect(decodeURIComponent(window.location.search.slice(3))).toBe("租房提取公积金需要什么材料");
    expect(w.find('[data-testid="search-hint"]').text()).toBe("");
  });

  test("卡片点击 → /policies?category=医保（FR-004）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    await w.findAll('[data-testid="category-card"]')[1].trigger("click");
    expect(window.location.pathname).toBe("/policies");
    expect(window.location.search).toContain("category=" + encodeURIComponent("医保"));
  });

  test("子类点击 → /policies?keyword=提取&validity=all（FR-005 + 2026-11-08 裁决时效口径）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    await w.findAll('[data-testid="subcategory-entry"]')[0].trigger("click");
    expect(window.location.pathname).toBe("/policies");
    expect(window.location.search).toContain("keyword=" + encodeURIComponent("提取"));
    expect(window.location.search).toContain("validity=all");
  });

  test("FAQ 点击 → /qa?q=问题（FR-003）", async () => {
    installMeta({ last_updated: "2026-11-08", total: 127, current_total: 120 });
    const w = mount(HomePage);
    await flushPromises();
    await w.findAll('[data-testid="question-item"]')[1].trigger("click");
    expect(window.location.pathname).toBe("/qa");
    expect(decodeURIComponent(window.location.search.slice(3))).toBe("离职后公积金怎么提取？");
  });
});
