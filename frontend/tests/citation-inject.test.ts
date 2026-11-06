import { describe, test, expect } from "vitest";
import {
  injectionMode,
  isInjectionEnabled,
  injectOutOfBoundsText,
  stripCitationMarks,
} from "../src/lib/citation-inject";

// T001 验证（坏引用注入开关，仅测试用、生产禁用）：
// - ?inject_citation=out_of_bounds → 答案补越界标记 [refs.length+1]（AC-F2-02 样例）
// - ?inject_citation=no_marks → refs 置空 + 答案剥全部 [n]（缺引用提示样例，FR-004 第二分支）
// - 开关仅 import.meta.env.DEV 生效（生产构建禁用）

describe("citation-inject 注入开关", () => {
  test("URL 参数解析：out_of_bounds / no_marks / 其他值 / 缺省", () => {
    expect(injectionMode("?inject_citation=out_of_bounds")).toBe("out_of_bounds");
    expect(injectionMode("?q=x&inject_citation=no_marks")).toBe("no_marks");
    expect(injectionMode("?inject_citation=other")).toBeNull();
    expect(injectionMode("")).toBeNull();
  });

  test("DEV 门：仅 import.meta.env.DEV 时开关可用（vitest DEV=true）", () => {
    expect(isInjectionEnabled("?inject_citation=out_of_bounds")).toBe(true);
    expect(isInjectionEnabled("?inject_citation=no_marks")).toBe(true);
    expect(isInjectionEnabled("?inject_citation=other")).toBe(false);
    expect(isInjectionEnabled("")).toBe(false);
  });

  test("越界样例：答案补 [refs.length+1] 标记，refs 不变（guard 必报坏引用）", () => {
    // refs 有 [1][2]，答案补 [3] → AC-F2-02「答案含 [3] 但 refs 只有 2 条」
    expect(injectOutOfBoundsText("结论：可以提取 [1]。", 2)).toBe("结论：可以提取 [1]。 [3]");
    expect(injectOutOfBoundsText("答案无标记", 0)).toBe("答案无标记 [1]");
  });

  test("缺引用样例：剥全部 [n] 标记（模拟生成异常无标记）", () => {
    expect(stripCitationMarks("材料见 [2]。")).toBe("材料见 。");
    expect(stripCitationMarks("无标记答案")).toBe("无标记答案");
  });
});
