/**
 * metrics：首页 metrics 看板五指标静态配置（006 T002，FR-001）。
 *
 * 数据来源：data/eval-report-final.md 五指标终值（2026-11-11 标定定稿）。
 * 【同步义务】评测报告更新后 MUST 人工同步本文件 value/target 字段，
 * 并更新头注释的「定稿日期」；禁止直接改数字不做记录。
 *
 * 口径：自建评测集 69 题（含 9 条陷阱题）。
 */
export interface MetricItem {
  /** 指标键（组件 key/测试断言用） */
  key: string;
  /** 展示名（D9：仅中文） */
  name: string;
  /** 终值（展示格式与报告一致） */
  value: string;
  /** 达标线（宪法质量底线） */
  target: string;
  /** 口径标注 */
  caliber: string;
  /** 补充说明（如分子分母） */
  note?: string;
}

export const metrics: readonly MetricItem[] = [
  {
    key: "hit5",
    name: "检索命中率",
    value: "95.5%",
    target: "≥90%",
    caliber: "自建评测集 69 题",
    note: "63/66 题命中（Hit@5）",
  },
  {
    key: "cite_hit",
    name: "引用命中率",
    value: "92.4%",
    target: "≥90%",
    caliber: "自建评测集 69 题",
    note: "61/66 题条款级引用",
  },
  {
    key: "accuracy",
    name: "回答准确率",
    value: "89.7%",
    target: "≥85%",
    caliber: "自建评测集 69 题",
    note: "61/68 题判定正确",
  },
  {
    key: "expiry_filter",
    name: "失效过滤准确率",
    value: "100%",
    target: "100%",
    caliber: "自建评测集 69 题",
    note: "9/9 陷阱题拦截",
  },
  {
    key: "faithfulness",
    name: "答案忠实度",
    value: "0.912",
    target: "≥0.8",
    caliber: "自建评测集 69 题",
  },
];
