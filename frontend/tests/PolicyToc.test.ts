import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import { extractToc, type TocItem } from "../src/components/PolicyMarkdown";
import PolicyToc from "../src/components/PolicyToc.vue";

// 006 T012 验证（FR-007）：阅读页 TOC 数据源 + 组件
// 数据源=extractToc（复用 parsePolicyContent 的章/节/条款块，research.md R7）；
// 组件渲染大纲，点击 emit locate(id)（PolicyReader 侧 scrollIntoView）。

const MD = [
  "关于调整郑州市住房公积金使用政策的通知",
  "郑公积金〔2024〕12号",
  "郑州住房公积金管理中心 2024-04-15",
  "",
  "第一章 总则",
  "第一条 为加强住房公积金管理，制定本通知。",
  "第二条 本通知适用于本市缴存职工。",
  "",
  "第二章 提取支持",
  "第三条 租房提取按季度或年度申请。",
].join("\n");

describe("extractToc 条款大纲导出（FR-007）", () => {
  test("章/条块导出为层级大纲（level 1/3，id 与正文块索引对应）", () => {
    const toc = extractToc(MD);
    expect(toc.length).toBeGreaterThanOrEqual(5);
    const h2 = toc.filter((t) => t.level === 1);
    const clauses = toc.filter((t) => t.level === 3);
    expect(h2.map((t) => t.label)).toEqual(["第一章 总则", "第二章 提取支持"]);
    expect(clauses.map((t) => t.label)).toEqual(
      expect.arrayContaining(["第一条", "第二条", "第三条"]),
    );
    // id 形如 toc-N
    for (const t of toc) expect(t.id).toMatch(/^toc-\d+$/);
  });

  test("无章条正文（纯附件文本）→ 空大纲", () => {
    const toc = extractToc("本通知附件如下：\n1. 申请表\n2. 承诺书");
    expect(toc).toEqual([]);
  });

  test("类型符合 TocItem（id/level/label）", () => {
    const toc = extractToc(MD);
    const item: TocItem = toc[0];
    expect(typeof item.id).toBe("string");
    expect([1, 2, 3]).toContain(item.level);
    expect(typeof item.label).toBe("string");
  });
});

describe("PolicyToc 大纲组件", () => {
  test("渲染大纲条目，层级缩进（条 > 章）", () => {
    const toc = extractToc(MD);
    const w = mount(PolicyToc, { props: { items: toc } });
    const entries = w.findAll('[data-testid="toc-entry"]');
    expect(entries.length).toBe(toc.length);
    // 第一条是章（level 1），缩进 class 与条（level 3）不同
    expect(entries[0].text()).toContain("第一章");
    expect(entries[0].classes()).not.toEqual(entries[1].classes());
  });

  test("点击条目 emit locate(id)", async () => {
    const toc = extractToc(MD);
    const w = mount(PolicyToc, { props: { items: toc } });
    await w.findAll('[data-testid="toc-entry"]')[0].trigger("click");
    expect(w.emitted("locate")).toEqual([[toc[0].id]]);
  });

  test("空大纲不渲染容器", () => {
    const w = mount(PolicyToc, { props: { items: [] } });
    expect(w.find('[data-testid="toc-panel"]').exists()).toBe(false);
  });
});
