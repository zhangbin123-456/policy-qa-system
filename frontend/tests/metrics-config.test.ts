import { describe, test, expect } from "vitest";
import { metrics, type MetricItem } from "../src/config/metrics";

// 006 T002 验证（FR-001）：五指标静态配置
// 数值 MUST 与 data/eval-report-final.md 终值一致（2026-11 定稿）：
// Hit@5 95.5%（63/66）/ 引用命中 92.4%（61/66）/ 准确率 89.7%（61/68）/
// 失效过滤 100%（9/9）/ 忠实度 0.912

describe("metrics 静态配置（FR-001）", () => {
  test("五项指标齐全且 key 唯一", () => {
    expect(metrics).toHaveLength(5);
    const keys = metrics.map((m) => m.key);
    expect(new Set(keys).size).toBe(5);
    expect(keys).toEqual(
      expect.arrayContaining([
        "hit5",
        "cite_hit",
        "accuracy",
        "expiry_filter",
        "faithfulness",
      ]),
    );
  });

  test("数值与评测报告终值逐项一致", () => {
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.hit5.value).toBe("95.5%");
    expect(byKey.hit5.target).toBe("≥90%");
    expect(byKey.cite_hit.value).toBe("92.4%");
    expect(byKey.accuracy.value).toBe("89.7%");
    expect(byKey.expiry_filter.value).toBe("100%");
    expect(byKey.faithfulness.value).toBe("0.912");
  });

  test("每项带口径标注「自建评测集 69 题」，名称仅中文", () => {
    for (const m of metrics) {
      expect(m.caliber).toContain("自建评测集 69 题");
      expect(m.name).toMatch(/^[一-龥]+$/);
    }
  });

  test("结构符合 MetricItem 类型（可空字段 note）", () => {
    const item: MetricItem = metrics[0];
    expect(typeof item.key).toBe("string");
    expect(typeof item.name).toBe("string");
    expect(typeof item.value).toBe("string");
    expect(typeof item.target).toBe("string");
    expect(typeof item.caliber).toBe("string");
  });
});
