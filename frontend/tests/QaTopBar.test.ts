import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import QaTopBar from "../src/components/QaTopBar.vue";
import { qaNavItems, qaDomainItems, QA_TAGLINE } from "../src/config/qa-topbar";

// 007 T004 验证（FR-001/002/004）：fixed 顶栏——声明条（已收录真实计数 +
// 更新日期）+ 品牌区 + 导航三项当前页高亮 + 域切换跳政策库筛选 + 头像纯图标；
// 无明暗切换、无 GitHub（预审表 R8/R9）。
// 2026-11-20 用户裁决：全站三页统一 header——徽章统一「学术研究项目」、
// 更新日期改动态 meta.last_updated（updatedAt prop）、计数文案「已收录：N 份政策文件」。

describe("QaTopBar 全站共享顶栏", () => {
  test("声明条：非官方声明文案 + 更新日期（updatedAt prop 动态值）", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128, updatedAt: "2026-11-19" } });
    expect(w.text()).toContain("非官方声明");
    expect(w.text()).toContain("更新日期：2026-11-19");
  });

  test("更新日期缺省：显示「暂无数据」不显示误导日期", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    expect(w.text()).toContain("更新日期：暂无数据");
  });

  test("已收录计数：total prop 渲染「N 份政策文件」；0/未加载时不渲染计数点", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    expect(w.text()).toContain("已收录：128 份政策文件");
    const w0 = mount(QaTopBar, { props: { currentPath: "/qa", total: 0 } });
    expect(w0.find('[data-testid="qa-topbar-total"]').exists()).toBe(false);
  });

  test("品牌区：名称 + 非官方徽章（学术研究项目，2026-11-20 裁决）+ 副标（PRD 口径）", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    expect(w.text()).toContain("郑州政策问答");
    expect(w.text()).toContain("非官方 · 学术研究项目");
    expect(w.text()).toContain(QA_TAGLINE);
    expect(w.text()).not.toContain("社保");
    expect(w.text()).not.toContain("户籍");
  });

  test("导航三项：当前页 /qa 高亮（aria-current），其余为可点链接", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    const items = w.findAll('[data-testid="qa-topbar-nav"]');
    expect(items).toHaveLength(qaNavItems.length);
    const active = items.filter((i) => i.attributes("aria-current") === "page");
    expect(active).toHaveLength(1);
    expect(active[0].text()).toContain("智能政策问答");
    // 非当前页是 a 标签（linkNavigate 挂载）
    const links = items.filter((i) => i.element.tagName === "A");
    expect(links.map((l) => l.attributes("href"))).toEqual(
      qaNavItems.filter((n) => n.path !== "/qa").map((n) => n.path),
    );
  });

  test("域切换三项：href 为 /policies?category=<域>（004 既有参数）", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    const items = w.findAll('[data-testid="qa-topbar-domain"]');
    expect(items).toHaveLength(qaDomainItems.length);
    for (const [i, item] of items.entries()) {
      const href = item.attributes("href");
      expect(href).toBe("/policies?category=" + encodeURIComponent(qaDomainItems[i].domain));
    }
  });

  test("头像为纯 person 图标（无登录语义、无可点行为）", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    const avatar = w.find('[data-testid="qa-topbar-avatar"]');
    expect(avatar.exists()).toBe(true);
    expect(avatar.text()).toContain("person");
  });

  test("无明暗切换按钮、无 GitHub 入口（预审表 R8/R9）", () => {
    const w = mount(QaTopBar, { props: { currentPath: "/qa", total: 128 } });
    expect(w.find('[aria-label="切换明暗外观"]').exists()).toBe(false);
    expect(w.text()).not.toContain("GitHub");
  });
});
