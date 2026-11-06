import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CitationMarkdown, { parseBlocks, parseInline } from "../src/components/CitationMarkdown";

// T005 验证（FR-002）：答案 markdown 轻量渲染器（标题/分点/加粗/段落）+ [n] 点击化
// - 点击 [n] → 发 citation-locate { n } 事件
// - 只识别答案流约定格式的 [n]：正文非引用 [数字] 不被误判（宁可少标，宪法 III）

describe("parseInline 行内解析", () => {
  test("加粗 + 引用标记 + 文本切分", () => {
    const nodes = parseInline("需缴存满 **3 个月**[1]。");
    expect(nodes).toEqual([
      { type: "text", text: "需缴存满 " },
      { type: "bold", children: [{ type: "text", text: "3 个月" }] },
      { type: "cite", n: 1 },
      { type: "text", text: "。" },
    ]);
  });

  test("审查 #8：bold 内的 [n] 点击化（guard 与渲染器口径一致）", () => {
    const nodes = parseInline("**满 3 个月[1]**");
    // bold children 内点击化（嵌套 cite）
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe("bold");
    if (nodes[0].type === "bold") {
      expect(nodes[0].children.filter((c) => c.type === "cite")).toHaveLength(1);
    }
  });
});

describe("parseBlocks 块级解析", () => {
  test("标题/分点/加粗段落混合", () => {
    const blocks = parseBlocks("### 材料清单\n- 身份证\n- 无房证明\n\n**注意**：以上材料需原件。");
    expect(blocks).toEqual([
      { type: "h3", text: "材料清单" },
      { type: "ul", items: ["身份证", "无房证明"] },
      { type: "p", text: "**注意**：以上材料需原件。" },
    ]);
  });

  test("编号列表与多级标题", () => {
    const blocks = parseBlocks("## 结论\n1. 第一条\n2. 第二条");
    expect(blocks).toEqual([
      { type: "h2", text: "结论" },
      { type: "ol", items: ["第一条", "第二条"] },
    ]);
  });

  test("空文本 → 无块", () => {
    expect(parseBlocks("")).toEqual([]);
  });
});

describe("CitationMarkdown 组件", () => {
  test("点击 [n] → citation-locate { n } 事件（FR-002）", async () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "可以提取 [1]。材料见 [2]。" } });
    const badges = wrapper.findAll('[data-testid="citation-badge"]');
    expect(badges).toHaveLength(2);
    await badges[0].trigger("click");
    expect(wrapper.emitted("citation-locate")).toEqual([[{ n: 1 }]]);
    await badges[1].trigger("click");
    expect(wrapper.emitted("citation-locate")![1]).toEqual([{ n: 2 }]);
  });

  test("口径统一（#6）：正文 [数字] 全部识别（与后端一致，超范围由 guard 判坏）", () => {
    const wrapper = mount(CitationMarkdown, {
      props: { text: "本政策自[2025]年1月起施行；提取周期为[1]月至[3]月。" },
    });
    expect(wrapper.findAll('[data-testid="citation-badge"]')).toHaveLength(3); // [2025]/[1]/[3]
  });

  test("markdown 子集渲染：标题/分点/加粗/段落", () => {
    const wrapper = mount(CitationMarkdown, {
      props: { text: "### 材料清单\n- 身份证\n**必须**原件\n\n补充说明。" },
    });
    expect(wrapper.find("h3").text()).toBe("材料清单");
    expect(wrapper.findAll("li")).toHaveLength(1);
    expect(wrapper.find("strong").text()).toBe("必须");
    expect(wrapper.text()).toContain("补充说明。");
  });

  test("同一 [n] 出现多次 → 各自可点，事件同 n（Edge Cases）", async () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "可以提取 [1]。也可以 [1]。" } });
    const badges = wrapper.findAll('[data-testid="citation-badge"]');
    expect(badges).toHaveLength(2);
    await badges[1].trigger("click");
    expect(wrapper.emitted("citation-locate")).toEqual([[{ n: 1 }]]);
  });

  test("[n] 紧跟句号与行尾均识别（答案流约定格式）", () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "第一条[1]\n第二条[2]。" } });
    expect(wrapper.findAll('[data-testid="citation-badge"]')).toHaveLength(2);
  });

  test("T007：badRefs 中的 [n] 降级为纯文本不点击化；好标记照常（FR-004）", async () => {
    const wrapper = mount(CitationMarkdown, {
      props: { text: "可以提取 [1]。详见 [3]。", badRefs: [3] },
    });
    const badges = wrapper.findAll('[data-testid="citation-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].text()).toBe("[1]");
    // [3] 保留在文本中（不删答案内容），但不作为引用角标渲染
    expect(wrapper.text()).toContain("[3]");
    await badges[0].trigger("click");
    expect(wrapper.emitted("citation-locate")).toEqual([[{ n: 1 }]]);
  });

describe("审查批 D 回归", () => {
  test("#4：行首小数金额不切成列表（宪法 V 金额不篡改）", () => {
    expect(parseBlocks("1.5万元以下部分免缴")).toEqual([{ type: "p", text: "1.5万元以下部分免缴" }]);
    expect(parseBlocks("3.1倍计算")).toEqual([{ type: "p", text: "3.1倍计算" }]);
    expect(parseBlocks("1. 第一条")).toEqual([{ type: "ol", items: ["第一条"] }]);
  });

  test("#14：标题行内 **加粗** 渲染为 strong", () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "## 结论 **可以提取**" } });
    expect(wrapper.find("h2 strong").exists()).toBe(true);
    expect(wrapper.find("h2 strong").text()).toBe("可以提取");
  });

  test("#8：标题行 [n] 点击化（可见即可点）", async () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "## 结论[1]" } });
    const badge = wrapper.find("h2 [data-testid=citation-badge]");
    expect(badge.exists()).toBe(true);
    await badge.trigger("click");
    expect(wrapper.emitted("citation-locate")).toEqual([[{ n: 1 }]]);
  });

  test("#13：根类 font-medium 视觉回归锁定", () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "文本" } });
    expect(wrapper.find(".citation-markdown").classes()).toContain("font-medium");
  });
});
});

describe("审查批 F", () => {
  test("#5：中文折行段落不插半角空格（不篡改原文）", () => {
    expect(parseBlocks("line1\nline2")).toEqual([{ type: "p", text: "line1line2" }]);
  });
  test("#5：换行拆开的 [n] 不被静默丢失", () => {
    const wrapper = mount(CitationMarkdown, { props: { text: "see [1" + String.fromCharCode(10) + "]." } });
    expect(wrapper.findAll("[data-testid=citation-badge]")).toHaveLength(1);
  });
});
