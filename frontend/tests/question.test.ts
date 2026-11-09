import { describe, test, expect } from "vitest";
import { isValidQuestion } from "../src/lib/question";

/**
 * 四轮审查 #15（2026-11-09）：isValidQuestion 漏全角字母区——
 * 全角英文字母（Ａ-Ｚａ-ｚ）是有效字符，不应误拒。
 */
describe("isValidQuestion", () => {
  test("汉字 / 数字 / 半角字母有效", () => {
    expect(isValidQuestion("租房提取")).toBe(true);
    expect(isValidQuestion("2026年基数")).toBe(true);
    expect(isValidQuestion("abc")).toBe(true);
  });

  test("四轮 #15：全角字母有效（ＡＢＣ / ａｂｃ）", () => {
    expect(isValidQuestion("ＡＢＣ")).toBe(true);
    expect(isValidQuestion("ａｂｃ")).toBe(true);
  });

  test("全角数字与〇有效（既有口径）", () => {
    expect(isValidQuestion("１２３")).toBe(true);
    expect(isValidQuestion("〇")).toBe(true);
  });

  test("纯符号 / 空白无效", () => {
    expect(isValidQuestion("？？！！")).toBe(false);
    expect(isValidQuestion("   ")).toBe(false);
    expect(isValidQuestion("")).toBe(false);
  });
});
