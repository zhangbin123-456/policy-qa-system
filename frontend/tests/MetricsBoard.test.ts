import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import MetricsBoard from "../src/components/MetricsBoard.vue";
import { metrics } from "../src/config/metrics";

// 006 T006 验证（FR-001）：五指标 Bento Grid 组件
// 形态对齐 _1「RAG 评测指标与严密置信度看板」区：5 卡网格 + 每卡
// （指标名/技术名/大数值/进度条/阈值说明）；数值用真实评测终值（config）。
// D9 仅中文：设计图英文 label 一律中文化。

describe("MetricsBoard 五指标看板", () => {
  test("渲染 5 张指标卡且数值与 config 一致", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    const cards = w.findAll('[data-testid="metric-card"]');
    expect(cards).toHaveLength(5);
    for (const m of metrics) {
      expect(w.text()).toContain(m.name);
      expect(w.text()).toContain(m.value);
    }
    const values = w.findAll('[data-testid="metric-value"]');
    expect(values.map((v) => v.text().replace(/\s/g, ""))).toEqual(
      metrics.map((m) => m.value),
    );
  });

  test("进度条宽度=数值百分比（faithfulness 0.912 → 91.2%）", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    const bars = w.findAll('[data-testid="metric-bar-fill"]');
    expect(bars).toHaveLength(5);
    const expected = ["95.5%", "92.4%", "89.7%", "100%", "91.2%"];
    for (const [i, bar] of bars.entries()) {
      expect(bar.attributes("style")).toContain(`width: ${expected[i]}`);
    }
  });

  test("每卡带口径标注与阈值说明", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    expect(w.text()).toContain("自建评测集 69 题");
    for (const m of metrics) {
      expect(w.text()).toContain(`达标线 ${m.target}`);
    }
  });

  test("标题与副标对齐设计图（D9 中文口径）", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    expect(w.find("h2").text()).toContain("评测指标");
    expect(w.text()).toContain("拒绝模型大语言幻觉");
    // D9：不出现设计图英文 label
    expect(w.text()).not.toContain("EVALUATION & BENCHMARK");
  });

  test("技术名标签：Hit@5 保留，其余中文", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    expect(w.text()).toContain("Hit@5");
    expect(w.text()).not.toContain("Faithfulness");
    expect(w.text()).toContain("忠实度");
  });

  test("006 验收反馈：每卡独立配色（失效过滤卡亮天蓝，用户否决红系）", () => {
    const w = mount(MetricsBoard, { props: { items: metrics } });
    const cards = w.findAll('[data-testid="metric-card"]');
    // 失效过滤卡（第 4 张）底色 = 普通卡底（用户否决 error 红系）
    expect(cards[3].attributes("style")).toContain("#F8FAFC");
    expect(cards[3].attributes("style")).not.toContain("#FFDAD6");
    // 前两张数值色不同（蓝 vs 青蓝）
    const v0 = w.findAll('[data-testid="metric-value"]')[0].attributes("style");
    const v1 = w.findAll('[data-testid="metric-value"]')[1].attributes("style");
    expect(v0).toContain("#1E40AF");
    expect(v1).toContain("#006398");
    expect(v0).not.toBe(v1);
    // 失效过滤数值色 = 亮天蓝 #0284C7（非红非重复）
    const v3 = w.findAll('[data-testid="metric-value"]')[3].attributes("style");
    expect(v3).toContain("#0284C7");
    expect(v3).not.toContain("#DC2626");
  });
});
