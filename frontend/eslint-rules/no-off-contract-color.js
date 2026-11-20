/**
 * local rule：no-off-contract-color —— 设计 token lint 门
 * （test-routing-advisor 路由缺口① → frontend-testing 执行器落地，2026-11-09）。
 *
 * 语义：src 里出现的色值必须是 DESIGN.md 视觉契约内的值（或 Tailwind 命名色——
 * 命名色走设计系统中性色体系，天然在契约内）。契约外裸 hex / rgb() / hsl()
 * 一律报错。C 风格块注释与 HTML 模板注释排除（占位等宽替换保持
 * 行列号对齐，报错位置准确）。
 *
 * 白名单：从 specs/design-reference/stitch-export/civic_intelligence_system/
 * DESIGN.md 全量提取（58 个色值，大小写折叠去重）。DESIGN.md 增删色值时
 * 必须同步本文件，否则门会与契约漂移。
 */

const CONTRACT_HEX = new Set([
  "001453", "001d31", "002114", "00288e", "003d28", "00476e", "004b73",
  "005137", "00563a", "006398", "007a55", "020617", "0284c7", "059669",
  "0f172a", "10b981", "131b2e", "173bab", "1d4ed8", "1e293b", "1e40af",
  "2563eb", "283044", "334155", "3755c3", "38bdf8", "444653", "475569",
  "5bb8fe", "5bcf9e", "64748b", "68dba9", "757684", "85f8c4", "93000a",
  "93ccff", "a8b8ff", "b8c4ff", "ba1a1a", "c4c5d5", "cbd5e1", "cce5ff",
  "d2d9f4", "d97706", "dae2fd", "dc2626", "dde1ff", "e2e7ff", "e2e8f0",
  "eaedff", "eef0ff", "ef4444", "f1f5f9", "f2f3ff", "f59e0b", "f8fafc",
  "faf8ff", "ffdad6", "ffffff",
]);

const HEX_RE = /#([0-9a-fA-F]{3,8})\b/g;
const FN_COLOR_RE = /\b(?:rgb|hsl)a?\(/gi;

/** 块注释占位等宽替换（保持偏移对齐，报错行列号准确） */
function stripBlockComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (c) => " ".repeat(c.length))
    .replace(/<!--[\s\S]*?-->/g, (c) => " ".repeat(c.length));
}

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "禁 DESIGN.md 视觉契约外的色值（token lint 门：契约外 hex / rgb / hsl 一律报错）",
    },
    messages: {
      offContractHex:
        "契约外色值 '#{{hex}}'——DESIGN.md token 表中无此值；请改用契约内 token 或 Tailwind 命名色",
      offContractFn:
        "契约外函数色值 '{{fn}}'——DESIGN.md 契约只含 hex token；请改用契约内 token",
    },
    schema: [],
  },
  create(context) {
    const src = context.sourceCode.getText();
    const stripped = stripBlockComments(src);
    return {
      Program() {
        for (const m of stripped.matchAll(HEX_RE)) {
          const hex = m[1].toLowerCase();
          if (CONTRACT_HEX.has(hex)) continue;
          context.report({
            loc: {
              start: context.sourceCode.getLocFromIndex(m.index),
              end: context.sourceCode.getLocFromIndex(m.index + m[0].length),
            },
            messageId: "offContractHex",
            data: { hex },
          });
        }
        for (const m of stripped.matchAll(FN_COLOR_RE)) {
          context.report({
            loc: {
              start: context.sourceCode.getLocFromIndex(m.index),
              end: context.sourceCode.getLocFromIndex(m.index + m[0].length),
            },
            messageId: "offContractFn",
            data: { fn: m[0] },
          });
        }
      },
    };
  },
};
