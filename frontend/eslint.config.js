// eslint flat config（2026-11-07 tsc/lint 门）：正确性类规则，不含 style/format 类
// （避免格式化大战；vue3-essential + typescript-eslint recommended 双推荐集）
// 2026-11-09 四轮路由缺口①：设计 token lint 门（local rule，仅 src）——
// 契约外色值在编译期拦截，见 eslint-rules/no-off-contract-color.js
import js from "@eslint/js";
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";
import globals from "globals";
import noOffContractColor from "./eslint-rules/no-off-contract-color.js";

export default tseslint.config(
  { ignores: ["node_modules/**", "dist/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs["flat/essential"],
  {
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  {
    files: ["**/*.vue"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      // 测试断言风格豁免（toBeTruthy 等）
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    // 设计 token lint 门：仅 src（tests/e2e 的夹具色值不属视觉契约范围）
    files: ["src/**/*.vue", "src/**/*.ts"],
    plugins: {
      "local-contract": { rules: { "no-off-contract-color": noOffContractColor } },
    },
    rules: { "local-contract/no-off-contract-color": "error" },
  },
);
