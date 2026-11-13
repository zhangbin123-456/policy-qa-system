import { describe, test, expect } from "vitest";
import { demoQuestions, type DemoQuestion } from "../src/config/demo-questions";

// 006 T003 验证（FR-005）：20 题 4 tab 网格数据源
// 配额：公积金 8 / 医保 8 / 落户 4（research.md R1：按 eval-questions.tsv
// id 升序每域取前 N）；question=题库原文逐字；verdictNote 源自
// eval-verdict-final.tsv note 提炼（research.md R2），不得编造。

describe("demo-questions 20 题配置（FR-005）", () => {
  test("共 20 条，域配额 8/8/4", () => {
    expect(demoQuestions).toHaveLength(20);
    const byDomain = { 公积金: 0, 医保: 0, 落户: 0 };
    for (const q of demoQuestions) byDomain[q.domain]++;
    expect(byDomain).toEqual({ 公积金: 8, 医保: 8, 落户: 4 });
  });

  test("题目文本与题库原文逐字一致（每域按 id 升序取前 N）", () => {
    const expected: Record<string, string[]> = {
      公积金: [
        "租房提取公积金需要什么材料、能提多少？",
        "离职后公积金怎么提取？",
        "郑州公积金贷款最高额度是多少？",
        "商转公现在还能办吗？需要什么条件？",
        "灵活就业人员怎么缴公积金？",
        "缴存比例是多少，可以自己选吗？",
        "多子女家庭贷款额度有上浮吗？",
        "提取公积金影响贷款额度吗？",
      ],
      医保: [
        "门诊看病医保能报销吗，比例多少？",
        "住院报销起付线和封顶线是多少？",
        "异地就医怎么备案？",
        "灵活就业人员医保怎么参保缴费？",
        "医保个人账户能给家人用吗（家庭共济）？",
        "门诊慢特病怎么申请？",
        "郑州职工医保住院报销比例分几档？",
        "郑州城乡居民医保住院报销比例是多少？",
      ],
      落户: [
        "人才落户郑州需要什么条件？",
        "买房能落户吗，有没有面积要求？",
        "配偶/子女随迁怎么办理？",
        "集体户是什么意思，怎么落？",
      ],
    };
    for (const domain of Object.keys(expected) as DemoQuestion["domain"][]) {
      const got = demoQuestions.filter((q) => q.domain === domain).map((q) => q.question);
      expect(got).toEqual(expected[domain]);
    }
  });

  test("每题 id 与题库 id 一致且唯一", () => {
    const ids = demoQuestions.map((q) => q.id);
    expect(new Set(ids).size).toBe(20);
    // 题库 id 集合（选中的 20 题）
    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 19, 8, 9, 10, 11, 12, 13, 37, 38, 14, 15, 16, 17]);
  });

  test("每题 verdictNote 非空且以【系统研判】开头", () => {
    for (const q of demoQuestions) {
      expect(q.verdictNote.length).toBeGreaterThan(10);
      expect(q.verdictNote).toMatch(/^【系统研判】/);
    }
  });
});
