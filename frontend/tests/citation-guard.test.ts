import { describe, test, expect } from "vitest";
import { checkCitations, type CitationRef } from "../src/lib/citation-guard";

// T002 验证（FR-004）：data-model 校验规则 1-4 逐字落实 + 6 条验证规则断言
// 1. 答案 [n] 与 refs 一一对应 → 全量正常
// 2. [3] 越界（refs 仅 2 条）→ bad_refs=[3] + 警示条 + [1][2] 正常
// 3. 无标记答案 + refs 空 → 缺引用提示（FR-004 第二分支）
// 4. refs 有而答案未引用 → 不报错（宁可少标）

function ref(over: Partial<CitationRef> = {}): CitationRef {
  return {
    n: 1,
    policy_doc_no: "郑公积金〔2023〕18号",
    title: "郑州住房公积金提取管理办法实施细则",
    clause: "第十八条",
    excerpt: "职工连续足额缴存满3个月……",
    validity_status: "现行有效",
    source_url: "https://example.com/x",
    issuing_org: null,
    publish_date: null,
    ...over,
  };
}

describe("citation-guard 校验纯函数", () => {
  test("规则1：答案 [n] 与 refs 一一对应 → 全量正常渲染，无警示", () => {
    const refs = [ref({ n: 1 }), ref({ n: 2, clause: "第五条" })];
    const out = checkCitations({ refs, answer_text: "可以提取 [1]。材料见 [2]。" });
    expect(out.ok_refs).toHaveLength(2);
    expect(out.bad_refs).toEqual([]);
    expect(out.warning).toBe("");
  });

  test("规则1+3：答案 [3] 越界（refs 仅 2 条）→ bad_refs=[3] + 警示条 + 好条目照常", () => {
    const refs = [ref({ n: 1 }), ref({ n: 2 })];
    const out = checkCitations({ refs, answer_text: "可以提取 [1][2]，详见 [3]。" });
    expect(out.bad_refs).toEqual([3]);
    expect(out.ok_refs).toHaveLength(2);
    expect(out.warning).toBe("部分引用校验失败，已隐藏无效引用");
  });

  test("规则4：答案关键断言完全无标记（refs 空）→ 缺引用提示", () => {
    const out = checkCitations({ refs: [], answer_text: "结论：可以提取。" });
    expect(out.bad_refs).toEqual([]);
    expect(out.ok_refs).toEqual([]);
    expect(out.warning).toBe("本答案缺少引用，建议谨慎采信");
  });

  test("规则2：refs 有而答案未引用 → 不报错（宁可少标），正常渲染", () => {
    const refs = [ref({ n: 1 }), ref({ n: 2 })];
    const out = checkCitations({ refs, answer_text: "结论：可以提取。" });
    expect(out.bad_refs).toEqual([]);
    expect(out.ok_refs).toHaveLength(2);
    expect(out.warning).toBe("");
  });

  test("空答案（未完成）：不校验不警示", () => {
    const refs = [ref({ n: 1 })];
    const out = checkCitations({ refs, answer_text: "" });
    expect(out.bad_refs).toEqual([]);
    expect(out.ok_refs).toHaveLength(1);
    expect(out.warning).toBe("");
  });

  test("refs 空但答案含 [1] → 全量拦截（US2 异常态：bad 非空）", () => {
    const out = checkCitations({ refs: [], answer_text: "可以提取 [1]。" });
    expect(out.bad_refs).toEqual([1]);
    expect(out.warning).toBe("部分引用校验失败，已隐藏无效引用");
  });

  test("Edge：同一 [n] 出现多次 → 视为同一引用，bad 不重复", () => {
    const refs = [ref({ n: 1 })];
    const out = checkCitations({ refs, answer_text: "可以提取 [1]。也可以 [1]。" });
    expect(out.bad_refs).toEqual([]);
    expect(out.ok_refs).toHaveLength(1);
  });

  test("Edge：多位数字 [10] 正常匹配；[99] 无对应条目 → bad", () => {
    const refs = Array.from({ length: 10 }, (_, i) => ref({ n: i + 1 }));
    const out = checkCitations({ refs, answer_text: "见 [10] 与 [99]。" });
    expect(out.bad_refs).toEqual([99]);
    expect(out.ok_refs).toHaveLength(10);
  });

});

describe("审查批 F 回归（口径统一）", () => {
  test("#6/#13：识别口径与后端一致——[1] 后接汉字识别；[2025] 也识别（判坏）", () => {
    const refs = [ref({ n: 1 })];
    const out1 = checkCitations({ refs, answer_text: "连续缴存满3个月[1]后可提取" });
    expect(out1.bad_refs).toEqual([]); // 契约合法标记不再静默丢失
    const out2 = checkCitations({ refs, answer_text: "本政策自[2025]年实施[1]" });
    expect(out2.bad_refs).toEqual([2025]); // 与后端同口径：超范围序号如实判坏
  });
});
