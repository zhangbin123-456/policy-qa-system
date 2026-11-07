// eslint flat config（2026-11-07 tsc/lint 门）：正确性类规则，不含 style/format 类
// （避免格式化大战；vue3-essential + typescript-eslint recommended 双推荐集）
import js from "@eslint/js";
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";
import globals from "globals";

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
);
