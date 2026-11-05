import { describe, expect, test } from "bun:test";
import { classify } from "../src/services/query-classifier";

// T002 验证：三域/域外/跨域样例与追问样例各 5 条判定正确（FR-002/004）

const GJJ = "公积金";
const YB = "医保";
const LH = "落户";

const GJJ_SAMPLES = [
  "租房提取公积金需要什么材料",
  "公积金贷款额度是多少",
  "灵活就业人员怎么缴存公积金",
  "商转公流程是什么",
  "公积金断缴后能补缴吗",
];

const YB_SAMPLES = [
  "住院报销起付线是多少",
  "异地就医怎么备案",
  "生育津贴怎么领",
  "居民医保缴费标准",
  "医保共济怎么绑定家人",
];

const LH_SAMPLES = [
  "人才引进落户需要什么条件",
  "积分落户怎么申请",
  "大学生落户郑州",
  "购房落户政策",
  "投靠落户需要哪些材料",
];

const OOD_SAMPLES = [
  "深圳买房限购政策是什么",
  "北京车牌摇号规则",
  "汽车年检怎么办理",
  "个人所得税怎么申报",
  "教师资格证怎么考",
];

const CROSS_SAMPLES = [
  "提取公积金和医保报销可以同时办吗",
  "落户后公积金和医保怎么转移",
  "断缴公积金对医保报销有影响吗",
  "租房提取公积金需要医保缴费证明吗",
  "买房落户后医保和公积金怎么处理",
];

const FOLLOWUP_SAMPLES = [
  "那离职后呢",
  "还有别的条件吗",
  "这个材料在哪开",
  "也同样适用吗",
  "缴费基数呢",
];

describe("query-classifier 领域判定", () => {
  for (const q of GJJ_SAMPLES) {
    test(`公积金样例: ${q}`, () => {
      const r = classify(q, { hasHistory: false });
      expect(r.domain).toBe(GJJ);
      expect(r.domains).toEqual([GJJ]);
    });
  }

  for (const q of YB_SAMPLES) {
    test(`医保样例: ${q}`, () => {
      const r = classify(q, { hasHistory: false });
      expect(r.domain).toBe(YB);
      expect(r.domains).toEqual([YB]);
    });
  }

  for (const q of LH_SAMPLES) {
    test(`落户样例: ${q}`, () => {
      const r = classify(q, { hasHistory: false });
      expect(r.domain).toBe(LH);
      expect(r.domains).toEqual([LH]);
    });
  }

  for (const q of OOD_SAMPLES) {
    test(`域外样例: ${q}`, () => {
      const r = classify(q, { hasHistory: false });
      expect(r.domain).toBe("域外");
      expect(r.domains).toEqual([]);
    });
  }

  for (const q of CROSS_SAMPLES) {
    test(`跨域样例: ${q}`, () => {
      const r = classify(q, { hasHistory: false });
      expect(r.domain).toBe("跨域");
      expect(r.domains).toContain(GJJ);
      expect(r.domains.length).toBeGreaterThanOrEqual(2);
    });
  }
});

describe("query-classifier 追问判定（FR-004：特征词 + 会话有历史）", () => {
  for (const q of FOLLOWUP_SAMPLES) {
    test(`追问样例（有历史）: ${q}`, () => {
      const r = classify(q, { hasHistory: true });
      expect(r.is_followup).toBe(true);
    });
  }

  test("特征词命中但无历史 → 非追问", () => {
    const r = classify("那离职后呢", { hasHistory: false });
    expect(r.is_followup).toBe(false);
  });

  test("无特征词（有历史）→ 非追问", () => {
    const r = classify("租房提取公积金需要什么材料", { hasHistory: true });
    expect(r.is_followup).toBe(false);
  });

  test("追问句领域判定：那离职后呢 → 公积金（AC-F1-04 回归）", () => {
    const r = classify("那离职后呢？", { hasHistory: true });
    expect(r.domain).toBe("公积金");
    expect(r.is_followup).toBe(true);
  });
});
