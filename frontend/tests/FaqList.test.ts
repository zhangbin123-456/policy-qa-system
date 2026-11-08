import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import FaqList from "../src/components/FaqList.vue";
import { homeConfig } from "../src/config/home-config";

/**
 * 005 T005 RED→GREEN：高频问题列表（FR-003/006）。
 * - 配置驱动：渲染 homeConfig.faq 12 条（附录 A 原文）
 * - 点击 → emit("question", item.question)（跳 /qa?q= 自动提问）
 * 视觉：DESIGN.md Prompt Presets（幽灵卡：浅边框 + 尾箭头 arrow_forward）。
 */

describe("FaqList", () => {
  test("渲染 12 条高频问题（配置驱动）", () => {
    const w = mount(FaqList, { props: { items: homeConfig.faq } });
    const rows = w.findAll('[data-testid="faq-item"]');
    expect(rows.length).toBe(12);
    expect(rows[0].text()).toContain("租房提取公积金需要什么材料、能提多少？");
    expect(rows[11].text()).toContain("集体户是什么意思，怎么落？");
  });

  test("每条含尾箭头（Prompt Presets 形态，D10）", () => {
    const w = mount(FaqList, { props: { items: homeConfig.faq } });
    const arrows = w.findAll('[data-testid="faq-item"] .material-symbols-outlined');
    expect(arrows.length).toBe(12);
    expect(arrows[0].text()).toBe("arrow_forward");
  });

  test("点击问题 emit question 文本（附录 A 原文）", async () => {
    const w = mount(FaqList, { props: { items: homeConfig.faq } });
    await w.findAll('[data-testid="faq-item"]')[1].trigger("click");
    expect(w.emitted("question")).toEqual([["离职后公积金怎么提取？"]]);
  });
});
