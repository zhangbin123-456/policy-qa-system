import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import TemporalGuardCard from "../src/components/TemporalGuardCard.vue";
import type { TemporalGuardEntry } from "../src/lib/temporal-guard";

// 007 T010 验证（FR-010/011）：已废止对比卡——状态徽章（已废止旧规/已被替代）+
// 删除线标题 + 文号/废止基准 + 现行替代行（supersedes 有值才渲染）+
// 拦截说明（真实表述）；无数值对比（预审表 R30）。

function entry(over: Partial<TemporalGuardEntry> = {}): TemporalGuardEntry {
  return {
    doc_no: "郑政办〔2021〕45号",
    title: "郑州住房公积金提取管理暂行规定",
    status: "已废止",
    repeal_date: "2023-12-31",
    supersedes: {
      doc_no: "郑公积金〔2023〕18号",
      title: "郑州住房公积金提取管理办法实施细则",
    },
    ...over,
  };
}

describe("TemporalGuardCard 已废止对比卡", () => {
  test("完整形态：状态徽章「已废止旧规」+ 删除线标题 + 文号 + 废止基准 + 现行替代行 + 拦截说明", () => {
    const wrapper = mount(TemporalGuardCard, { props: { entry: entry() } });
    const text = wrapper.text();
    expect(text).toContain("已废止旧规");
    expect(text).toContain("郑州住房公积金提取管理暂行规定");
    const title = wrapper.find('[data-testid="temporal-title"]');
    expect(title.classes()).toContain("line-through");
    expect(text).toContain("郑政办〔2021〕45号");
    expect(text).toContain("废止基准：2023-12-31");
    expect(text).toContain("现行替代：郑公积金〔2023〕18号");
    expect(text).toContain("郑州住房公积金提取管理办法实施细则");
    expect(text).toContain("已触发时效规则拦截");
    expect(text).toContain("不将其作为现行政策依据");
  });

  test("已修订 → 状态徽章「已被替代」", () => {
    const wrapper = mount(TemporalGuardCard, {
      props: { entry: entry({ status: "已修订" }) },
    });
    expect(wrapper.text()).toContain("已被替代");
    expect(wrapper.text()).not.toContain("已废止旧规");
  });

  test("supersedes 为 null → 现行替代行不渲染", () => {
    const wrapper = mount(TemporalGuardCard, {
      props: { entry: entry({ supersedes: null }) },
    });
    expect(wrapper.find('[data-testid="temporal-supersedes"]').exists()).toBe(false);
    expect(wrapper.text()).not.toContain("现行替代");
  });

  test("repeal_date 为 null → 废止基准行不渲染（仅文号）", () => {
    const wrapper = mount(TemporalGuardCard, {
      props: { entry: entry({ repeal_date: null }) },
    });
    expect(wrapper.find('[data-testid="temporal-repeal"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("郑政办〔2021〕45号");
  });

  test("无数值对比：不渲染金额/额度对比矩阵（预审表 R30）", () => {
    const wrapper = mount(TemporalGuardCard, { props: { entry: entry() } });
    const text = wrapper.text();
    expect(text).not.toContain("1,200");
    expect(text).not.toContain("1,500");
    expect(text).not.toContain("旧规条款");
    expect(text).not.toContain("现行条款");
  });

  test("全中文文案（宪法 D9）", () => {
    const wrapper = mount(TemporalGuardCard, { props: { entry: entry() } });
    expect(wrapper.text()).not.toContain("Temporal-Guard");
    expect(wrapper.text()).not.toContain("AC-F3");
  });
});
