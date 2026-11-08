import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CategoryCard from "../src/components/CategoryCard.vue";

/**
 * 005 T005 RED→GREEN：分类卡片（FR-004/005）。
 * - 配置驱动：标题 + 图标 + 子类词表入口（各 3 个）
 * - 卡片点击 → emit("category", name)（跳政策库 category 预选）
 * - 子类点击 → emit("subcategory", word)（跳政策库 keyword 预填），
 *   且不冒泡触发卡片点击（.stop）
 * 视觉：DESIGN.md Level 1 卡片（白面板 + 1px 边框）+ 8pt 网格 + Material Symbols。
 */

const CATEGORY = {
  name: "公积金",
  icon: "account_balance",
  subcategories: ["提取", "贷款", "缴存"],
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

  test("根元素是整卡点击目标（键盘可聚焦，a11y）", () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    expect(w.attributes("role")).toBe("button");
    expect(w.attributes("tabindex")).toBe("0");
  });

  test("审查 2：子类按钮键盘事件不冒泡成卡片跳转（Space/Enter）", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    const sub = w.findAll('[data-testid="subcategory-entry"]')[0];
    await sub.trigger("keydown", { key: " " });
    await sub.trigger("keydown", { key: "Enter" });
    expect(w.emitted("category")).toBeUndefined();
    // 子类自身按钮的 click（键盘激活原生触发）仍 emit subcategory
    await sub.trigger("click");
    expect(w.emitted("subcategory")).toEqual([["提取"]]);
  });

  test("审查 2：卡片自身键盘 Enter/Space 触发 category 跳转", async () => {
    const w = mount(CategoryCard, { props: { category: CATEGORY } });
    await w.trigger("keydown", { key: "Enter" });
    expect(w.emitted("category")).toEqual([["公积金"]]);
    await w.trigger("keydown", { key: " " });
    expect(w.emitted("category")).toEqual([["公积金"], ["公积金"]]);
  });
});
