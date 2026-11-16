import { describe, test, expect } from "vitest";
import { mount } from "@vue/test-utils";
import CitationEntry from "../src/components/CitationEntry.vue";
import type { CitationRef } from "../src/lib/citation-guard";

// T003 验证（FR-001/005/006）：单条目卡片——标题/条款号/excerpt 高亮（折叠可展开）/
// 时效角标（001 契约 §5 文案）/官方链接（source_url 空 → 链接不可用，excerpt 仍可见）

function entry(over: Partial<CitationRef> = {}): CitationRef {
  return {
    n: 1,
    policy_doc_no: "郑公积金〔2023〕18号",
    title: "郑州住房公积金提取管理办法实施细则",
    clause: "第十八条",
    excerpt: "职工连续足额缴存满3个月，本人及配偶在郑州市行政区域内无自有产权住房且租赁住房的，可申请提取。",
    validity_status: "现行有效",
    source_url: "https://example.com/doc",
    issuing_org: null,
    publish_date: null,
    ...over,
  };
}

describe("CitationEntry 单条目卡片", () => {
  test("完整条目：标题 + 文号 + 条款号 + excerpt + 时效角标 + 官方链接", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry() } });
    const text = wrapper.text();
    expect(text).toContain("郑州住房公积金提取管理办法实施细则");
    expect(text).toContain("郑公积金〔2023〕18号");
    expect(text).toContain("第十八条");
    expect(text).toContain("职工连续足额缴存满3个月");
    expect(text).toContain("现行有效");
    const link = wrapper.find('[data-testid="citation-entry-link"]');
    expect(link.exists()).toBe(true);
    expect(link.attributes("href")).toBe("https://example.com/doc");
    // 007 T008：链接文案对齐设计图「查阅官方印发红头文件」（FR-009）
    expect(link.text()).toContain("查阅官方印发红头文件");
  });

  test("002 契约 v1.5：元信息行渲染发文机关 · 施行日期（D7 等宽）", () => {
    const wrapper = mount(CitationEntry, {
      props: {
        entry: entry({
          issuing_org: "郑州市人民政府办公厅",
          publish_date: "2023-09-01",
        }),
      },
    });
    const meta = wrapper.find('[data-testid="citation-meta"]');
    expect(meta.exists()).toBe(true);
    expect(meta.text()).toContain("郑州市人民政府办公厅");
    expect(meta.text()).toContain("2023-09-01 施行");
  });

  test("002 契约 v1.5：机关/日期均空 → 元信息行不渲染", () => {
    const wrapper = mount(CitationEntry, {
      props: { entry: entry({ issuing_org: null, publish_date: null }) },
    });
    expect(wrapper.find('[data-testid="citation-meta"]').exists()).toBe(false);
  });

  test("FR-006：四状态角标文案各渲染一次（001 契约 §5）", () => {
    const cases: Array<[string, string]> = [
      ["现行有效", "现行有效"],
      ["已修订", "已修订"],
      ["已废止", "已废止"],
      ["未确认", "时效待确认"],
    ];
    for (const [status, label] of cases) {
      const wrapper = mount(CitationEntry, { props: { entry: entry({ validity_status: status }) } });
      expect(wrapper.text()).toContain(label);
    }
  });

  test("FR-005：source_url 为空 → 链接不可用标记，excerpt 仍可见", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry({ source_url: "" }) } });
    expect(wrapper.find('[data-testid="citation-entry-link"]').exists()).toBe(false);
    const unavailable = wrapper.find('[data-testid="citation-entry-link-unavailable"]');
    expect(unavailable.exists()).toBe(true);
    expect(unavailable.text()).toContain("链接不可用");
    expect(wrapper.text()).toContain("职工连续足额缴存满3个月");
  });

  test("excerpt 超长 → 折叠（前后各约 100 字），点击展开全文", async () => {
    const long = "甲乙丙丁".repeat(80); // 320 字
    const wrapper = mount(CitationEntry, { props: { entry: entry({ excerpt: long }) } });
    const excerpt = wrapper.find('[data-testid="citation-excerpt"]');
    // 折叠态：前 100 + 省略 + 后 100，不显示全文
    expect(excerpt.text()).not.toBe(long);
    expect(excerpt.text().length).toBeLessThan(220);
    const expand = wrapper.find('[data-testid="citation-excerpt-expand"]');
    expect(expand.exists()).toBe(true);
    await expand.trigger("click");
    expect(wrapper.find('[data-testid="citation-excerpt"]').text()).toBe(long);
    expect(expand.text()).toContain("收起");
  });

  test("短 excerpt 不折叠（无展开按钮）", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry() } });
    expect(wrapper.find('[data-testid="citation-excerpt-expand"]').exists()).toBe(false);
  });

  test("clause 为 null → 条款定位条不渲染", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry({ clause: null }) } });
    expect(wrapper.find('[data-testid="citation-clause"]').exists()).toBe(false);
  });


  test("审查 #15：excerpt 为 null → 不渲染空金黄框", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry({ excerpt: null }) } });
    expect(wrapper.find("[data-testid=citation-excerpt]").exists()).toBe(false);
    expect(wrapper.text()).toContain("郑州住房公积金提取管理办法实施细则");
  });
});

// ---- 007 T008 引用中心升级（FR-007/008/009） ----

describe("CitationEntry 007 标签徽章与核验行", () => {
  test("「政策原件条款」标签徽章渲染", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry() } });
    const badge = wrapper.find('[data-testid="citation-clause-badge"]');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toContain("政策原件条款");
  });

  test("「权威法规原文节录」标签渲染于 excerpt 区", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry() } });
    const label = wrapper.find('[data-testid="citation-excerpt-label"]');
    expect(label.exists()).toBe(true);
    expect(label.text()).toContain("权威法规原文节录");
  });

  test("excerpt 为 null → 原文节录标签同样不渲染（无孤立标签）", () => {
    const wrapper = mount(CitationEntry, { props: { entry: entry({ excerpt: null }) } });
    expect(wrapper.find('[data-testid="citation-excerpt-label"]').exists()).toBe(false);
  });

  test("guard_ok=true → 底部「官方规章数据库核验无误」行；false 不渲染", () => {
    const ok = mount(CitationEntry, { props: { entry: entry(), guard_ok: true } });
    const row = ok.find('[data-testid="citation-verified"]');
    expect(row.exists()).toBe(true);
    expect(row.text()).toContain("官方规章数据库核验无误");

    const bad = mount(CitationEntry, { props: { entry: entry(), guard_ok: false } });
    expect(bad.find('[data-testid="citation-verified"]').exists()).toBe(false);
  });
});


describe("审查批 F", () => {
  test("#10：entry 变化时 expanded 重置（跨轮不泄漏展开态）", async () => {
    const long = "甲乙丙丁".repeat(80);
    const wrapper = mount(CitationEntry, { props: { entry: entry({ excerpt: long }) } });
    await wrapper.find("[data-testid=citation-excerpt-expand]").trigger("click");
    expect(wrapper.find("[data-testid=citation-excerpt]").text()).toBe(long);
    // 同 n 不同条目（另一轮同文号条款）
    await wrapper.setProps({ entry: entry({ excerpt: "新原文" }) });
    expect(wrapper.find("[data-testid=citation-excerpt]").text()).toBe("新原文");
    expect(wrapper.find("[data-testid=citation-excerpt-expand]").exists()).toBe(false);
  });
});
