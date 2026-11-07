/**
 * CitationMarkdown.ts：答案 markdown 轻量渲染器（T005，FR-002）。
 *
 * 自研特色组件（宪法 D8 / research D1：不引通用 markdown 库，只支持答案流所需
 * 子集——标题(##/###)/分点(- 与 1.)/加粗(**)/段落）+ [n] 点击化。
 *
 * [n] 识别与 citation-guard 共享同一口径（findCitationMarks：1-2 位数字 +
 * 后接标点/空白/另一标记/行尾）——正文 "[2025]年"、"[1]月" 不点击化
 * （宁可少标，不可标错，宪法 III）。点击发 citation-locate { n }（契约 §2）。
 */
import { computed, defineComponent, h, type VNodeChild } from "vue";
import { findCitationMarks } from "../lib/citation-guard";

// ---- 行内解析（纯函数，可测） ----

export type InlineNode =
  | { type: "text"; text: string }
  | { type: "bold"; children: InlineNode[] }
  | { type: "cite"; n: number };

export function parseInline(text: string, badRefs: number[] = []): InlineNode[] {
  interface Span {
    start: number;
    end: number;
    node: InlineNode;
  }
  const bad = new Set(badRefs);
  const spans: Span[] = [];
  for (const m of text.matchAll(/\*\*([^*]+)\*\*/g)) {
    const start = m.index ?? 0;
    spans.push({
      start,
      end: start + m[0].length,
      node: { type: "bold", children: parseInline(m[1], badRefs) }, // 审查 #8：bold 内 [n] 点击化
    });
  }
  for (const mk of findCitationMarks(text)) {
    // bold 内的 [n] 由上面的递归处理，这里跳过避免重复
    if (spans.some((s) => mk.index >= s.start && mk.end <= s.end)) continue;
    // T007（FR-004）：坏标记不渲染为引用角标——降级为纯文本，保留答案原文
    if (bad.has(mk.n)) continue;
    spans.push({ start: mk.index, end: mk.end, node: { type: "cite", n: mk.n } });
  }
  spans.sort((a, b) => a.start - b.start);
  const nodes: InlineNode[] = [];
  let pos = 0;
  for (const s of spans) {
    if (s.start > pos) nodes.push({ type: "text", text: text.slice(pos, s.start) });
    nodes.push(s.node);
    pos = Math.max(pos, s.end);
  }
  if (pos < text.length) nodes.push({ type: "text", text: text.slice(pos) });
  return nodes;
}

// ---- 块级解析（纯函数，可测） ----

export type Block =
  | { type: "h2" | "h3"; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "p"; text: string };

export function parseBlocks(md: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;

  const flushPara = (): void => {
    if (para.length > 0) {
      blocks.push({ type: "p", text: para.join("") }); // 审查 #5：中文折行不插半角空格（不篡改原文）
      para = [];
    }
  };
  const flushList = (): void => {
    if (list && list.items.length > 0) {
      blocks.push({ type: list.type, items: list.items });
      list = null;
    }
  };

  for (const line of md.split("\n")) {
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      blocks.push({ type: h[1] === "###" ? "h3" : "h2", text: h[2].trim() });
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(line);
    if (ul) {
      flushPara();
      if (!list || list.type !== "ul") {
        flushList();
        list = { type: "ul", items: [] };
      }
      list.items.push(ul[1]);
      continue;
    }
    const ol = /^\d+[.、]\s+(.*)$/.exec(line);
    if (ol) {
      flushPara();
      if (!list || list.type !== "ol") {
        flushList();
        list = { type: "ol", items: [] };
      }
      list.items.push(ol[1]);
      continue;
    }
    if (line.trim() === "") {
      flushPara();
      flushList();
      continue;
    }
    para.push(line);
  }
  flushPara();
  flushList();
  return blocks;
}

// ---- 组件 ----

/** [n] 角标视觉：DESIGN.md §CitationBadge（等宽 mono + sky 引用专属色，D5/D7） */
const BADGE_CLASS =
  "mx-0.5 inline-flex items-center rounded border border-sky-300 bg-sky-50 px-1 " +
  "font-mono text-[12px] font-bold leading-5 text-sky-700 hover:bg-sky-100 cursor-pointer";

export default defineComponent({
  name: "CitationMarkdown",
  props: {
    text: { type: String, required: true },
    /** T007（FR-004）：坏引用序号——对应 [n] 不渲染为引用角标（降级纯文本） */
    badRefs: { type: Array as () => number[], default: () => [] },
  },
  emits: ["citation-locate"],
  setup(props, { emit }) {
    const blocks = computed(() => parseBlocks(props.text));

    const renderNode = (n: InlineNode): VNodeChild => {
      if (n.type === "text") return n.text;
      if (n.type === "bold")
        return h("strong", { class: "font-bold text-slate-900" }, renderInlineChildren(n.children));
      return h(
        "button",
        {
          type: "button",
          "data-testid": "citation-badge",
          class: BADGE_CLASS,
          onClick: () => emit("citation-locate", { n: n.n }),
        },
        `[${n.n}]`,
      );
    };
    const renderInline = (text: string) => parseInline(text, props.badRefs).map(renderNode);
    const renderInlineChildren = (nodes: InlineNode[]): VNodeChild[] => nodes.map(renderNode);

    return () =>
      h(
        "div",
        { class: "citation-markdown text-sm font-medium leading-relaxed text-slate-800" },
        blocks.value.map((b) => {
          switch (b.type) {
            case "h2":
              return h(
                "h2",
                { class: "mb-1 mt-3 text-base font-bold text-slate-900" },
                renderInline(b.text),
              );
            case "h3":
              return h(
                "h3",
                { class: "mb-1 mt-3 text-[15px] font-bold text-slate-900" },
                renderInline(b.text),
              );
            case "ul":
              return h(
                "ul",
                { class: "my-1 list-disc space-y-1 pl-5" },
                b.items.map((item) => h("li", renderInline(item))),
              );
            case "ol":
              return h(
                "ol",
                { class: "my-1 list-decimal space-y-1 pl-5" },
                b.items.map((item) => h("li", renderInline(item))),
              );
            case "p":
              return h("p", { class: "my-1" }, renderInline(b.text));
          }
        }),
      );
  },
});
