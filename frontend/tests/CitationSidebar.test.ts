import { describe, test, expect, vi, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import CitationSidebar from "../src/components/CitationSidebar.vue";
import type { CitationRef } from "../src/lib/citation-guard";

// T004 验证（FR-002/003/004）：侧栏主体——按 n 排序 + policy_doc_no 分组（组头=
// 政策标题+文号）、滚动定位与条目高亮（1.8s ring，样本交互）、警示条渲染位

function ref(over: Partial<CitationRef> = {}): CitationRef {
  return {
    n: 1,
    policy_doc_no: "郑公积金〔2023〕18号",
    title: "郑州住房公积金提取管理办法实施细则",
    clause: "第十八条",
    excerpt: "职工连续足额缴存满3个月……",
    validity_status: "现行有效",
    source_url: "https://example.com/doc",
    issuing_org: null,
    publish_date: null,
    ...over,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CitationSidebar 引用侧栏", () => {
  test("分组与排序：组内按 n 升序、组间按首个 n 升序；组头=标题+文号（FR-003）", () => {
    const refs = [
      ref({ n: 3, policy_doc_no: "郑政〔2025〕14号", title: "政策甲" }),
      ref({ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "政策乙" }),
      ref({ n: 2, policy_doc_no: "郑公积金〔2023〕18号", title: "政策乙" }),
    ];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1][2][3]。" } });
    const groups = wrapper.findAll('[data-testid="citation-group"]');
    expect(groups).toHaveLength(2);
    // 组 1：郑公积金（首个 n=1）；组 2：郑政（首个 n=3）
    expect(groups[0].text()).toContain("政策乙");
    expect(groups[0].text()).toContain("郑公积金〔2023〕18号");
    expect(groups[1].text()).toContain("政策甲");
    // 组 1 内条目顺序 n=1 → n=2
    const entries0 = groups[0].findAll('[data-testid="citation-entry"]');
    expect(entries0).toHaveLength(2);
    expect(entries0[0].text()).toContain("第十八条");
    expect(entries0[1].text()).toContain("第十八条");
  });

  test("guard 接入：答案 [3] 越界 → 警示条 + [1][2] 好条目照常 + [3] 无条目（FR-004）", () => {
    const refs = [ref({ n: 1 }), ref({ n: 2, clause: "第五条" })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1][2]，详见 [3]。" } });
    expect(wrapper.find('[data-testid="citation-warning"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="citation-warning"]').text()).toContain(
      "部分引用校验失败，已隐藏无效引用",
    );
    expect(wrapper.findAll('[data-testid="citation-entry"]')).toHaveLength(2);
  });

  test("缺引用提示：refs 空 + 答案非空 → 提示文案（FR-004 第二分支）", () => {
    const wrapper = mount(CitationSidebar, { props: { refs: [], answer_text: "结论：可以提取。" } });
    const warn = wrapper.find('[data-testid="citation-warning"]');
    expect(warn.exists()).toBe(true);
    expect(warn.text()).toContain("本答案缺少引用，建议谨慎采信");
    expect(wrapper.findAll('[data-testid="citation-entry"]')).toHaveLength(0);
  });

  test("空态：refs 空 + 答案空 → 占位文案，无警示", () => {
    const wrapper = mount(CitationSidebar, { props: { refs: [], answer_text: "" } });
    expect(wrapper.find('[data-testid="citation-warning"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("引用来源将在回答完成后显示");
  });

  test("locate(n)：滚动定位 + 条目 1.8s ring 高亮（样本交互）", async () => {
    vi.useFakeTimers();
    const refs = [ref({ n: 1 }), ref({ n: 2, clause: "第五条" })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1][2]。" } });
    const wraps = wrapper.findAll('[data-testid="citation-entry-wrap"]');
    const scrollSpy = vi.fn();
    // happy-dom 无 scrollIntoView 实现 → stub 包裹层（组件收集的就是该元素）后断言调用
    (wraps[1].element as HTMLElement).scrollIntoView = scrollSpy;

    (wrapper.vm as unknown as { locate: (n: number) => void }).locate(2);
    await wrapper.vm.$nextTick();

    expect(scrollSpy).toHaveBeenCalled();
    expect(wraps[1].classes()).toContain("ring-2");
    // 审查 #11：locate 自动展开移动抽屉（桌面 md:translate-y-0 无副作用）
    expect(wrapper.find("[data-testid=citation-sidebar]").classes()).toContain("translate-y-0");
    expect(wrapper.find("[data-testid=citation-drawer-mask]").exists()).toBe(true);
    // 1.8s 后高亮消失
    await vi.advanceTimersByTimeAsync(1800);
    expect(wraps[1].classes()).not.toContain("ring-2");
  });

  test("locate 不存在条目：不抛错不误标", async () => {
    const refs = [ref({ n: 1 })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1]。" } });
    expect(() => (wrapper.vm as unknown as { locate: (n: number) => void }).locate(99)).not.toThrow();
  });

  // ---- T011：移动端底部抽屉（<768px；桌面布局不受影响） ----

  test("T011：移动抽屉开关（menu_book 图标 + 计数）；桌面静态面板类保留", () => {
    const refs = [ref({ n: 1 }), ref({ n: 2, clause: "第五条" })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1][2]。" } });
    const toggle = wrapper.find('[data-testid="citation-drawer-toggle"]');
    expect(toggle.exists()).toBe(true);
    expect(toggle.text()).toContain("溯源证据 (2)");
    // 桌面回归：面板含 md:static 静态定位类（移动 fixed → 桌面 static）
    const panel = wrapper.find('[data-testid="citation-sidebar"]');
    expect(panel.classes()).toContain("md:static");
  });

  test("T011：点击开关展开抽屉 → 关闭按钮收起；遮罩点击收起", async () => {
    const refs = [ref({ n: 1 })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1]。" } });
    const panel = wrapper.find('[data-testid="citation-sidebar"]');
    // 初始收起（移动：translate-y-full 屏幕外；桌面 md:translate-y-0 恒显）
    expect(panel.classes()).toContain("translate-y-full");
    await wrapper.find('[data-testid="citation-drawer-toggle"]').trigger("click");
    expect(panel.classes()).toContain("translate-y-0");
    // 遮罩出现
    expect(wrapper.find('[data-testid="citation-drawer-mask"]').exists()).toBe(true);
    // 关闭按钮收起
    await wrapper.find('[data-testid="citation-drawer-close"]').trigger("click");
    expect(panel.classes()).toContain("translate-y-full");
    expect(wrapper.find('[data-testid="citation-drawer-mask"]').exists()).toBe(false);
    // 再次展开 → 遮罩点击收起
    await wrapper.find('[data-testid="citation-drawer-toggle"]').trigger("click");
    expect(panel.classes()).toContain("translate-y-0");
    await wrapper.find('[data-testid="citation-drawer-mask"]').trigger("click");
    expect(panel.classes()).toContain("translate-y-full");
  });

  test("T011：抽屉展开状态条目完整渲染（桌面移动同内容源）", async () => {
    const refs = [ref({ n: 1 }), ref({ n: 2, clause: "第五条" })];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1][2]。" } });
    await wrapper.find('[data-testid="citation-drawer-toggle"]').trigger("click");
    expect(wrapper.findAll('[data-testid="citation-entry"]')).toHaveLength(2);
  });
});


describe("审查批 F", () => {
  test("#1：重复 n（跨域合并）→ 定位首个匹配且高亮唯一", async () => {
    const refs = [
      ref({ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "政策甲" }),
      ref({ n: 1, policy_doc_no: "郑政通〔2024〕3号", title: "政策乙" }),
    ];
    const wrapper = mount(CitationSidebar, { props: { refs, answer_text: "见 [1]。" } });
    const wraps = wrapper.findAll("[data-testid=citation-entry-wrap]");
    expect(wraps).toHaveLength(2);
    const spy = vi.fn();
    (wraps[0].element as HTMLElement).scrollIntoView = spy;
    (wrapper.vm as unknown as { locate: (n: number) => void }).locate(1);
    await wrapper.vm.$nextTick();
    expect(spy).toHaveBeenCalled(); // 定位第一个 n=1（域A 优先）
    expect(wraps[0].classes()).toContain("ring-2");
    expect(wraps[1].classes()).not.toContain("ring-2"); // 高亮唯一，不双亮
  });
});

// ---- 007 T009 guard_ok 透传（FR-008） ----

describe("CitationSidebar 007 guard_ok 透传", () => {
  test("guard 无警示 → CitationEntry 收到 guard_ok=true（核验行显示）", () => {
    const wrapper = mount(CitationSidebar, {
      props: { refs: [ref()], answer_text: "结论 [1]" },
    });
    const entry = wrapper.findComponent({ name: "CitationEntry" });
    expect(entry.exists()).toBe(true);
    expect(entry.props("guard_ok")).toBe(true);
  });

  test("guard 有警示（越界引用 [2]）→ guard_ok=false（核验行不显示）", () => {
    const wrapper = mount(CitationSidebar, {
      props: { refs: [ref()], answer_text: "结论 [1][2]" },
    });
    const warning = wrapper.find('[data-testid="citation-warning"]');
    expect(warning.exists()).toBe(true);
    const entry = wrapper.findComponent({ name: "CitationEntry" });
    expect(entry.props("guard_ok")).toBe(false);
  });
});

// ---- 007 T011 expired prop 对比卡渲染（FR-010/012） ----

describe("CitationSidebar 007 已废止对比卡", () => {
  const expired = [
    {
      doc_no: "郑政办〔2021〕45号",
      title: "郑州住房公积金提取管理暂行规定",
      status: "已废止",
      repeal_date: "2023-12-31",
      supersedes: null,
    },
  ];

  test("expired 非空 → 渲染 TemporalGuardCard 列表（位于引用分组之后）", () => {
    const wrapper = mount(CitationSidebar, {
      props: { refs: [ref()], answer_text: "结论 [1]", expired },
    });
    const cards = wrapper.findAll('[data-testid="temporal-guard-card"]');
    expect(cards).toHaveLength(1);
    expect(cards[0].text()).toContain("郑州住房公积金提取管理暂行规定");
  });

  test("expired 空/未传 → 不渲染对比卡", () => {
    const w1 = mount(CitationSidebar, {
      props: { refs: [ref()], answer_text: "结论 [1]", expired: [] },
    });
    expect(w1.find('[data-testid="temporal-guard-card"]').exists()).toBe(false);
    const w2 = mount(CitationSidebar, { props: { refs: [], answer_text: "" } });
    expect(w2.find('[data-testid="temporal-guard-card"]').exists()).toBe(false);
  });
});
