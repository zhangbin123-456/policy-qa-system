import { describe, expect, test } from "bun:test";
import { parseProviderSpec } from "../src/app";

// 回归：LLM_PRIMARY 解析曾把 https:// 的冒号劈开（fetch URL invalid）

describe("parseProviderSpec 网关配置解析", () => {
  test("URL 含冒号时 baseUrl 完整保留", () => {
    const p = parseProviderSpec(
      "deepseek:deepseek-flash:https://api.deepseek.com",
      "k",
    );
    expect(p).toEqual({
      name: "deepseek-flash",
      model: "deepseek-flash",
      baseUrl: "https://api.deepseek.com",
      apiKey: "k",
    });
  });

  test("缺段或缺密钥 → null（通道跳过）", () => {
    expect(parseProviderSpec("", "k")).toBeNull();
    expect(parseProviderSpec("a:b:c", "")).toBeNull();
    expect(parseProviderSpec("a:b", "k")).toBeNull();
  });

  test("多段配置（带路径的 base_url）", () => {
    const p = parseProviderSpec(
      "dashscope:qwen-plus:https://dashscope.aliyuncs.com/compatible-mode/v1",
      "k2",
    );
    expect(p?.baseUrl).toBe(
      "https://dashscope.aliyuncs.com/compatible-mode/v1",
    );
    expect(p?.model).toBe("qwen-plus");
  });
});
