import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ValidityBadge from "../src/components/ValidityBadge.vue";

// 契约 §5 文案 + DESIGN.md §PolicyStatusBadge 语义色（未确认=中性变体）
const CASES = [
  { status: "现行有效", label: "现行有效", colorClass: "text-emerald-700" },
  { status: "已修订", label: "已修订", colorClass: "text-amber-700" },
  { status: "已废止", label: "已废止", colorClass: "text-red-700" },
  { status: "未确认", label: "时效待确认", colorClass: "text-slate-600" },
];

describe("ValidityBadge", () => {
  for (const c of CASES) {
    test(`状态 ${c.status} → 文案"${c.label}" + 语义色 ${c.colorClass}`, () => {
      const wrapper = mount(ValidityBadge, { props: { status: c.status } });
      expect(wrapper.text()).toContain(c.label);
      expect(wrapper.classes()).toContain(c.colorClass);
    });
  }

  test("渲染 6px 状态点（1.5 档位圆点）", () => {
    const wrapper = mount(ValidityBadge, { props: { status: "现行有效" } });
    const dot = wrapper.find('[data-testid="validity-dot"]');
    expect(dot.exists()).toBe(true);
    expect(dot.classes()).toContain("h-1.5");
    expect(dot.classes()).toContain("w-1.5");
  });

  test("角标为方角（4px 档位），非胶囊", () => {
    const wrapper = mount(ValidityBadge, { props: { status: "现行有效" } });
    expect(wrapper.classes()).toContain("rounded");
    expect(wrapper.classes()).not.toContain("rounded-full");
  });

  test("非法状态回退中性变体 + 时效待确认", () => {
    const wrapper = mount(ValidityBadge, { props: { status: "有效" } });
    expect(wrapper.text()).toContain("时效待确认");
    expect(wrapper.classes()).toContain("text-slate-600");
  });

  test("四种状态互不混色", () => {
    const colors = CASES.map((c) => {
      const w = mount(ValidityBadge, { props: { status: c.status } });
      return w.classes().find((x) => x.startsWith("text-"));
    });
    expect(new Set(colors).size).toBe(4);
  });
});
