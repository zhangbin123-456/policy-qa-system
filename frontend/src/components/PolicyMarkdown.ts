import { computed, defineComponent, h, type VNodeChild } from "vue";

/**
 * PolicyMarkdown：政策全文章节级渲染器（004 T006，FR-006）。
 *
 * 输入 = 后端 content_md（标题块/文号/机关日期头 + 章/节/条款正文）。
 * 解析（纯函数可测）：
 *  - meta：标题（可多行）+ 文号行 + "机关 日期"行
 *  - h2/h3：第X章 / 第X节（行首识别；标题后内联第X条拆分为条款块）
 *  - clause：第X条（同行的多条独立成块；条款号等宽，D7 code-clause）
 *  - ul/ol/p：附件文本等 markdown-lite 行
 * 复用 003 CitationMarkdown 思路（不引通用 markdown 库），003 不改动。
 */

// 中文序数：一~九、十、百、零 + 阿拉伯数字
const CN_NUM = "[一二三四五六七八九十百零0-9]+";
const HEADING_RE = new RegExp(`^第${CN_NUM}章\\s*(.*)$`);
const SECTION_RE = new RegExp(`^第${CN_NUM}节\\s*(.*)$`);
const CLAUSE_RE = new RegExp(`第${CN_NUM}条`, "g");
const DOC_NO_RE = /^[一-鿿]{1,12}(?:〔\d{4}〕\d+号|令第\d+号)$/;
const ORG_DATE_RE = /^(.*?)\s*(20\d{2}-\d{2}-\d{2})\s*$/;

export type PolicyMeta = { title: string; doc_no: string; org: string; date: string };

export type PolicyBlock =
  | { type: "meta"; meta: PolicyMeta }
  | { type: "h2" | "h3"; text: string }
  | { type: "clause"; no: string; text: string }
  | { type: "ul" | "ol"; items: string[] }
  | { type: "p"; text: string };

/**
 * 006 T012（FR-007）：正文条款大纲（TOC 数据源）。
 * 复用 parsePolicyContent 产出：h2 章 → level 1 / h3 节 → level 2 /
 * clause 条 → level 3；id 与正文渲染块的锚点 id 同源（toc-{块索引}）。
 */
export interface TocItem {
  id: string;
  level: 1 | 2 | 3;
  label: string;
}

export function extractToc(md: string): TocItem[] {
  const blocks = parsePolicyContent(md);
  const toc: TocItem[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.type === "h2") toc.push({ id: `toc-${i}`, level: 1, label: b.text });
    else if (b.type === "h3") toc.push({ id: `toc-${i}`, level: 2, label: b.text });
    else if (b.type === "clause") toc.push({ id: `toc-${i}`, level: 3, label: b.no });
  }
  return toc;
}

export function parsePolicyContent(md: string): PolicyBlock[] {
  const lines = md.split("\n");
  const blocks: PolicyBlock[] = [];
  let i = 0;

  // ---- 头部检测（前瞻）：前 8 个非空行内找文号行或"机关 日期"行 ----
  let j = 0;
  let seen = 0;
  let metaIdx = -1;
  let metaKind: "docno" | "orgdate" | null = null;
  while (j < lines.length && seen < 8) {
    const t = lines[j].trim();
    if (t) {
      seen += 1;
      if (seen > 1 && DOC_NO_RE.test(t)) {
        metaIdx = j;
        metaKind = "docno";
        break;
      }
      if (seen > 1 && ORG_DATE_RE.test(t)) {
        metaIdx = j;
        metaKind = "orgdate";
        break;
      }
    }
    j += 1;
  }
  if (metaIdx >= 0) {
    const titleLines: string[] = [];
    for (let k = 0; k < metaIdx; k += 1) {
      if (lines[k].trim()) titleLines.push(lines[k].trim());
    }
    let docNo = "";
    let org = "";
    let date = "";
    if (metaKind === "docno") {
      docNo = lines[metaIdx].trim();
      i = metaIdx + 1;
      while (i < lines.length && !lines[i].trim()) i += 1;
      if (i < lines.length) {
        const m = ORG_DATE_RE.exec(lines[i].trim());
        if (m) {
          org = m[1].trim();
          date = m[2];
          i += 1;
        }
      }
    } else {
      const m = ORG_DATE_RE.exec(lines[metaIdx].trim())!;
      org = m[1].trim();
      date = m[2];
      i = metaIdx + 1;
    }
    blocks.push({
      type: "meta",
      meta: { title: titleLines.join(" "), doc_no: docNo, org, date },
    });
  }

  // ---- 正文 ----
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  const flushList = (): void => {
    if (list && list.items.length > 0) {
      blocks.push({ type: list.type, items: list.items });
      list = null;
    }
  };

  /** 一行内按「第X条」拆分；headingType 非空时行首是章/节标题 */
  const emitLineWithClauses = (line: string, headingType?: "h2" | "h3"): void => {
    const marks = [...line.matchAll(CLAUSE_RE)];
    if (marks.length === 0) {
      if (headingType) blocks.push({ type: headingType, text: line });
      else blocks.push({ type: "p", text: line });
      return;
    }
    const head = line.slice(0, marks[0].index).trim();
    if (headingType) {
      blocks.push({ type: headingType, text: head });
    } else if (head) {
      blocks.push({ type: "p", text: head });
    }
    for (let k = 0; k < marks.length; k += 1) {
      const start = marks[k].index + marks[k][0].length;
      const end = k + 1 < marks.length ? marks[k + 1].index : line.length;
      blocks.push({ type: "clause", no: marks[k][0], text: line.slice(start, end).trim() });
    }
  };

  while (i < lines.length) {
    const line = lines[i].trim();
    i += 1;
    if (!line) {
      flushList();
      continue;
    }
    if (HEADING_RE.test(line)) {
      flushList();
      emitLineWithClauses(line, "h2");
      continue;
    }
    if (SECTION_RE.test(line)) {
      flushList();
      emitLineWithClauses(line, "h3");
      continue;
    }
    const ul = /^[-*]\s+(.*)$/.exec(line);
    if (ul) {
      if (!list || list.type !== "ul") {
        flushList();
        list = { type: "ul", items: [] };
      }
      list.items.push(ul[1]);
      continue;
    }
    const ol = /^\d+[.、]\s+(.*)$/.exec(line);
    if (ol) {
      if (!list || list.type !== "ol") {
        flushList();
        list = { type: "ol", items: [] };
      }
      list.items.push(ol[1]);
      continue;
    }
    flushList();
    emitLineWithClauses(line);
  }
  flushList();
  return blocks;
}

/** D7：公文标识（文号/日期/条款号）等宽 + label-badge 语义 */
const MONO_BADGE = "font-mono text-[12px] font-semibold leading-5 text-slate-600";

export default defineComponent({
  name: "PolicyMarkdown",
  props: {
    text: { type: String, required: true },
  },
  setup(props) {
    const blocks = computed(() => parsePolicyContent(props.text));

    const renderBlock = (b: PolicyBlock, idx: number): VNodeChild => {
      switch (b.type) {
        case "meta":
          return h("header", { class: "policy-meta mb-2" }, [
            h(
              "h1",
              { class: "mb-1 text-xl font-semibold leading-7 text-slate-900" },
              b.meta.title,
            ),
            b.meta.doc_no
              ? h(
                  "div",
                  { class: "mb-1" },
                  h("span", { "data-testid": "policy-docno", class: MONO_BADGE }, b.meta.doc_no),
                )
              : null,
            (b.meta.org || b.meta.date)
              ? h(
                  "div",
                  { class: "mb-1 text-[12px] text-slate-500" },
                  [
                    b.meta.org ? h("span", b.meta.org + " ") : null,
                    b.meta.date
                      ? h("span", { "data-testid": "policy-date", class: "font-mono" }, b.meta.date)
                      : null,
                  ],
                )
              : null,
          ]);
        case "h2":
          return h(
            "h2",
            { id: `toc-${idx}`, "data-testid": "policy-h2", class: "mb-1 mt-4 text-base font-bold text-slate-900" },
            b.text,
          );
        case "h3":
          return h(
            "h3",
            { id: `toc-${idx}`, "data-testid": "policy-h3", class: "mb-1 mt-3 text-[15px] font-bold text-slate-900" },
            b.text,
          );
        case "clause":
          return h(
            "p",
            { id: `toc-${idx}`, class: "my-1 text-[14px] leading-relaxed text-slate-800" },
            [
              h("span", { "data-testid": "clause-no", class: MONO_BADGE }, b.no),
              h("span", " " + b.text),
            ],
          );
        case "ul":
          return h(
            "ul",
            { class: "my-1 list-disc space-y-1 pl-5 text-[14px] leading-relaxed text-slate-800" },
            b.items.map((item) => h("li", item)),
          );
        case "ol":
          return h(
            "ol",
            { class: "my-1 list-decimal space-y-1 pl-5 text-[14px] leading-relaxed text-slate-800" },
            b.items.map((item) => h("li", item)),
          );
        case "p":
          return h("p", { class: "my-1 text-[14px] leading-relaxed text-slate-800" }, b.text);
      }
    };

    return () =>
      h(
        "div",
        { class: "policy-markdown text-sm text-slate-800" },
        blocks.value.map((b, i) => renderBlock(b, i)),
      );
  },
});
