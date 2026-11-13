import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CategoryCard from "../src/components/CategoryCard.vue";

/**
 * 005 T005 RED→GREEN：分类卡片（FR-004/005）。
 * - 配置驱动：标题 + 图标 + 子类词表入口（各 3 个）
 * - 卡片点击 → emit("category", name)（跳政策库 category 预选）
 * - 子类点击 → emit("subcategory", word)（跳政策库 keyword 预填），
 *   且不冒泡触发卡片点击（.stop）
 * - 006 验收反馈：徽章（N 份规范性文件）+ 简介 + 核心经办分类 label +
 *   快速提问条 → emit("question")
 * 视觉：DESIGN.md Level 1 卡片（白面板 + 1px 边框）+ 8pt 网格 + Material Symbols。
 */

const CATEGORY = {
  name: "公积金",
  icon: "account_balance",
  subcategories: ["提取", "贷款", "缴存"],
  description: "涵盖郑州住房公积金提取、缴存基数核算、个人住房组合贷与商转公认定细则。",
  fileCount: 35,
  quickQuestion: "租房提取公积金需要什么材料、能提多少？",
} as const;

describe("CategoryCard", () => {
  test("渲染标题/图标/3 个子类入口（配置驱动）", () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    expect(w.text()).toContain("公积金");
    expect(w.find(".material-symbols-outlined").text()).toBe("account_balance");
    const subs = w.findAll('[data-testid="subcategory-entry"]');
    expect(subs.length).toBe(3);
    expect(subs.map((s) => s.text())).toEqual(["提取", "贷款", "缴存"]);
  });

  test("卡片点击 emit category", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    await w.trigger("click");
    expect(w.emitted("category")).toEqual([["公积金"]]);
  });

  test("子类点击 emit subcategory 且不冒泡触发卡片点击", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    await w.findAll('[data-testid="subcategory-entry"]')[0].trigger("click");
    expect(w.emitted("subcategory")).toEqual([["提取"]]);
    expect(w.emitted("category")).toBeUndefined();
  });

  test("006 验收反馈：徽章/简介/核心经办分类/快速提问条渲染", () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    expect(w.text()).toContain("35 份规范性文件");
    expect(w.text()).toContain("涵盖郑州住房公积金提取");
    expect(w.text()).toContain("核心经办分类");
    expect(w.text()).toContain("快速提问：租房提取公积金需要什么材料、能提多少？");
  });

  test("006 验收反馈：快速提问点击 emit question 且不冒泡卡片点击", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    await w.find('[data-testid="quick-ask-btn"]').trigger("click");
    expect(w.emitted("question")).toEqual([["租房提取公积金需要什么材料、能提多少？"]]);
    expect(w.emitted("category")).toBeUndefined();
  });

  test("审查二轮 #7：根节点无 role=button（nested-interactive 违规已除），子类为真实 button", () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    expect(w.attributes("role")).toBeUndefined();
    expect(w.attributes("tabindex")).toBeUndefined();
    const subs = w.findAll('[data-testid="subcategory-entry"]');
    expect(subs.length).toBe(3);
    for (const s of subs) {
      expect(s.element.tagName).toBe("BUTTON"); // 键盘可达性由真实按钮承担
    }
  });

  test("审查三轮 #3：标题为真实 button（FR-004 键盘可达），点击 emit 一次且不冒泡双重 emit", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    const btn = w.find('[data-testid="category-title-btn"]');
    expect(btn.element.tagName).toBe("BUTTON");
    expect(btn.text()).toBe("公积金");
    await btn.trigger("click");
    expect(w.emitted("category")).toEqual([["公积金"]]); // .stop：仅一次
  });

  test("子类按钮点击不冒泡成卡片跳转（.stop）", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    const sub = w.findAll('[data-testid="subcategory-entry"]')[0];
    await sub.trigger("click");
    expect(w.emitted("category")).toBeUndefined();
    expect(w.emitted("subcategory")).toEqual([["提取"]]);
  });
});
