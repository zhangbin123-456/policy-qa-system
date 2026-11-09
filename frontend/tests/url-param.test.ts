import { describe, test, expect, beforeEach } from "vitest";
import { getSearchParam } from "../src/lib/url-param";

/**
 * 四轮审查修复（2026-11-09）RED→GREEN：
 * #1 畸形 % 序列 → ""（002 行为：静默不提交，防付费 LLM 白烧）；
 * #2 + 与 %20 同口径（写侧 URLSearchParams 空格→+，读侧必须解 +）；
 * #3 参数值内部的 ?q= 不误命中（正则全串扫描回归）。
 */

beforeEach(() => {
  window.history.replaceState({}, "", "/");
});

function setSearch(search: string): void {
  window.history.replaceState({}, "", "/qa" + search);
}

describe("getSearchParam", () => {
  test("无参数 → null；空值（?q=）→ 空串", () => {
    setSearch("?other=1");
    expect(getSearchParam("q")).toBeNull();
    setSearch("?q=");
    expect(getSearchParam("q")).toBe("");
  });

  test("正常解码：%E7%A7%9F → 租房", () => {
    setSearch("?q=%E7%A7%9F%E6%88%BF");
    expect(getSearchParam("q")).toBe("租房");
  });

  test("四轮 #1：畸形 % 序列（?q=%ZZ）→ 空串而非回退原值（防自动付费提交）", () => {
    setSearch("?q=%ZZ");
    expect(getSearchParam("q")).toBe("");
  });

  test("四轮 #1：合法值内的 % 字面量（?q=100%25）不被误拒", () => {
    setSearch("?q=100%25");
    expect(getSearchParam("q")).toBe("100%");
  });

  test("四轮 #2：+ 与空格同口径（写侧 URLSearchParams 空格→+，读侧解 +）", () => {
    setSearch("?q=" + encodeURIComponent("异地") + "+" + encodeURIComponent("就医"));
    expect(getSearchParam("q")).toBe("异地 就医");
  });

  test("四轮 #3：参数值内部的 ?q= 不误命中（按 & 对拆分）", () => {
    setSearch("?inject_citation=x?q=" + encodeURIComponent("公积金"));
    expect(getSearchParam("q")).toBeNull();
  });

  test("参数值内部的 &（编码为 %26）不切裂", () => {
    setSearch("?q=" + encodeURIComponent("租房&提取"));
    expect(getSearchParam("q")).toBe("租房&提取");
  });

  test("仅 ?q（无 =）→ null（与旧正则行为一致）", () => {
    setSearch("?q");
    expect(getSearchParam("q")).toBeNull();
  });
});
