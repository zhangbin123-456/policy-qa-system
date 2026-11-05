import { describe, expect, test } from "bun:test";
import { checkCitations } from "../src/services/citation-guard";

// T008 验证（FR-003）：无标记/序号断裂被标记异常；正常输出放行

describe("citation-guard 引用标记校验", () => {
  test("无标记 → no_citations 异常", () => {
    expect(checkCitations("答案没有引用标记")).toEqual({
      ok: false,
      reason: "no_citations",
    });
  });

  test("[1] 单标记正常放行", () => {
    expect(checkCitations("材料见 [1]")).toEqual({ ok: true, reason: null });
  });

  test("[1][2][3] 连续序号正常放行", () => {
    expect(checkCitations("依据 [1][2] 与 [3]")).toEqual({
      ok: true,
      reason: null,
    });
  });

  test("序号断裂 [1][3] → broken_sequence", () => {
    expect(checkCitations("依据 [1] 与 [3]")).toEqual({
      ok: false,
      reason: "broken_sequence",
    });
  });

  test("从 2 起 [2][3] → broken_sequence（必须从 1 连续）", () => {
    expect(checkCitations("依据 [2] 与 [3]")).toEqual({
      ok: false,
      reason: "broken_sequence",
    });
  });

  test("[0] → broken_sequence（不从 1 起）", () => {
    expect(checkCitations("依据 [0]")).toEqual({
      ok: false,
      reason: "broken_sequence",
    });
  });

  test("重复标记 [1][1] 去重后连续 → 放行", () => {
    expect(checkCitations("依据 [1] 和 [1]")).toEqual({
      ok: true,
      reason: null,
    });
  });

  test("多位序号但缺号 [1][2][12] → broken_sequence", () => {
    expect(checkCitations("依据 [1][2][12]")).toEqual({
      ok: false,
      reason: "broken_sequence",
    });
  });
});
