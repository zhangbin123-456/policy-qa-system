import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import QuestionGrid from "../src/components/QuestionGrid.vue";
import { demoQuestions } from "../src/config/demo-questions";

// 006 T009 验证（FR-005）：20 题 4 tab 网格
// 形态对齐 _1「面试演示与系统必答高频问题集锦」区：tab（全部20/公积金8/医保8/落户4）
// + 题目网格（问题 + 【系统研判】副说明）；点击 emit question（FR-002 口径）。

describe("QuestionGrid 20 题网格", () => {
  test("默认「全部」tab：渲染 20 题且每题含副说明", () => {
    const w = mount(QuestionGrid, { props: { items: demoQuestions } });
    const cards = w.findAll('[data-testid="question-item"]');
    expect(cards).toHaveLength(20);
    for (const q of demoQuestions) {
      expect(w.text()).toContain(q.question);
      expect(w.text()).toContain(q.verdictNote);
    }
  });

  test("tab 计数=实际数量（20/8/8/4）", () => {
    const w = mount(QuestionGrid, { props: { items: demoQuestions } });
    const tabs = w.findAll('[data-testid="question-tab"]');
    expect(tabs).toHaveLength(4);
    const texts = tabs.map((t) => t.text().replace(/\s/g, ""));
    expect(texts).toEqual(["全部(20)", "公积金(8)", "医保(8)", "落户(4)"]);
  });

  test("切 tab 过滤：选「公积金」只显示 8 题", async () => {
    const w = mount(QuestionGrid, { props: { items: demoQuestions } });
    const tabs = w.findAll('[data-testid="question-tab"]');
    await tabs[1].trigger("click");
    const cards = w.findAll('[data-testid="question-item"]');
    expect(cards).toHaveLength(8);
    for (const c of cards) {
      expect(c.text()).not.toContain("医保");
    }
  });

  test("点击题目 emit question 载荷=题目原文", async () => {
    const w = mount(QuestionGrid, { props: { items: demoQuestions } });
    await w.findAll('[data-testid="question-item"]')[0].trigger("click");
    const emitted = w.emitted("question");
    expect(emitted).toHaveLength(1);
    expect(emitted![0][0]).toBe(demoQuestions[0].question);
  });

  test("006 验收反馈：每题带类别标签（域 · 类型）与编号", () => {
    const w = mount(QuestionGrid, { props: { items: demoQuestions } });
    const labels = w.findAll('[data-testid="question-type-label"]');
    expect(labels).toHaveLength(20);
    expect(labels[0].text()).toBe("公积金 · 事实查询");
    // id 3 为 num 类 → 数据核验
    expect(labels[2].text()).toBe("公积金 · 数据核验");
    expect(w.text()).toContain("Q-01");
    expect(w.text()).toContain("Q-19");
  });
});
