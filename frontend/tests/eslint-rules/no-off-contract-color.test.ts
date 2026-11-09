import { test } from "vitest";
import { RuleTester } from "eslint";
import rule from "../../eslint-rules/no-off-contract-color.js";

/**
 * token lint 门回归（test-routing-advisor 缺口① → frontend-testing，2026-11-09）。
 * 断言本门：契约内色值/命名色/非颜色任意值放行；契约外 hex / rgb() 拦截；
 * 块注释与 HTML 模板注释排除。白名单与 DESIGN.md 同步（含 2026-11-09 入约的
 * #475569/#64748b）。
 */
const rt = new RuleTester({
  languageOptions: { ecmaVersion: 2022, sourceType: "module" },
});

test("no-off-contract-color：契约内放行 / 契约外拦截 / 注释排除", () => {
  rt.run("no-off-contract-color", rule, {
    valid: [
      // 契约内 hex（含 2026-11-09 入约两值）
      {
        code: 'const a = `<div class="bg-[#1E40AF] hover:text-[#1D4ED8] text-[#475569]"></div>`;',
      },
      { code: 'const a = `<span class="text-[#64748b]"></span>`;' },
      // Tailwind 命名色（走设计系统中性色体系）
      { code: 'const a = `<div class="bg-slate-50 text-slate-600 border-slate-200"></div>`;' },
      // 非颜色任意值（尺寸/宽度）放行
      { code: 'const a = `<div class="text-[13px] w-[85%] max-w-3xl"></div>`;' },
      // 注释内色值排除（C 风格 + HTML 模板注释）
      { code: "const a = `/* #909399 注释内色值忽略 */ <div class=\"bg-white\"></div>`;" },
      { code: "const a = `<!-- #123456 模板注释忽略 --><div class=\"bg-white\"></div>`;" },
      // script 内样式对象（ValidityBadge 形态）
      { code: 'const s = { dot: "#059669" };' },
    ],
    invalid: [
      {
        code: 'const a = `<div class="bg-[#123456]"></div>`;',
        errors: [{ messageId: "offContractHex" }],
      },
      {
        code: "const a = `<style>.x{color:#abcdef}</style>`;",
        errors: [{ messageId: "offContractHex" }],
      },
      {
        code: "const a = `<div class=\"bg-[rgb(1,2,3)]\"></div>`;",
        errors: [{ messageId: "offContractFn" }],
      },
      {
        code: "const a = `<div class=\"text-[hsl(120,50%,50%)]\"></div>`;",
        errors: [{ messageId: "offContractFn" }],
      },
    ],
  });
});
