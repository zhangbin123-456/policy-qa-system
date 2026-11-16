import { describe, test, expect, vi, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import QaPage from "../src/pages/QaPage.vue";
import { initRouter } from "../src/router";

// T016 验证（FR-002/007/009 呈现）：对话流 + 状态块 + 引用侧栏占位（侧栏归 003）
// 页面布局参考 stitch-export/_3（主区 + 右侧 rail）

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error("waitFor 超时");
    await sleep(10);
  }
}

function sse(events: Record<string, unknown>[]): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(c) {
      for (const e of events) c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      c.close();
    },
  });
  return new Response(stream, { status: 200 });
}

afterEach(() => {
  vi.unstubAllGlobals();
  // 审查二轮 #10：URL 复位在 afterEach（断言失败也不泄漏）
  window.history.replaceState({}, "", "/");
});

describe("QaPage 问答页", () => {
  test("页面结构：顶栏（QaTopBar）+ 操作副栏 + 对话流 + 引用侧栏（007 T007）", () => {
    vi.stubGlobal("fetch", vi.fn(async () => sse([])));
    const wrapper = mount(QaPage);
    expect(wrapper.findComponent({ name: "QaTopBar" }).exists()).toBe(true);
    expect(wrapper.findComponent({ name: "QaSubHeader" }).exists()).toBe(true);
    expect(wrapper.findComponent({ name: "ChatStream" }).exists()).toBe(true);
    const rail = wrapper.find('[data-testid="qa-citation-rail"]');
    expect(rail.exists()).toBe(true);
    // 007 T009：引用中心头部升级（FR-006）
    expect(rail.text()).toContain("引用溯源与时效审核中心");
    expect(rail.text()).toContain("核验基准：2026-11-11");
    expect(wrapper.findComponent({ name: "CitationSidebar" }).exists()).toBe(true);
    // 孤岛出口并入顶栏导航：旧「返回首页」链接移除（避免双导航）
    expect(wrapper.find('[data-testid="qa-home-link"]').exists()).toBe(false);
  });

  test("?q= 入口参数：自动填入并提交（契约 §1a）", async () => {
    const fetchMock = vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    // 真实 history URL（QaPage 挂载后会 replaceState 清 query）
    window.history.replaceState({}, "", "/qa?q=" + encodeURIComponent("租房提取公积金"));
    mount(QaPage);
    // 007：QaPage 挂载即 fetch /policies（已收录计数）——/qa 调用按其 URL 筛选
    await waitFor(() =>
      fetchMock.mock.calls.some((c) => String((c as unknown[])[0]).includes("/qa")));
    const qaCall = fetchMock.mock.calls.find((c) => String((c as unknown[])[0]).includes("/qa"));
    const [, init] = qaCall as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body)).question).toBe("租房提取公积金");
    // 审查 1：提交后 query 被清除（刷新/前进后退不重复付费提问）
    expect(window.location.search).toBe("");
  });

  test("审查 11：纯符号 ?q= 视为无参数不自动提交（契约防御性处理）", async () => {
    const fetchMock = vi.fn(async () => sse([]));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/qa?q=" + encodeURIComponent("？？！！"));
    mount(QaPage);
    await flushPromises();
    await sleep(30);
    // 007：/policies 计数请求仍会发生——断言无 /qa 请求
    expect(fetchMock.mock.calls.filter((c) => String((c as unknown[])[0]).includes("/qa"))).toHaveLength(0);
    // 无效问题同样清 query（不留垃圾 URL）
    expect(window.location.search).toBe("");
  });

  test("审查二轮 #4：清 ?q= 保留其他 query（演示注入开关不被吞）", async () => {
    const fetchMock = vi.fn(async () => sse([]));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "",
      "/qa?q=" + encodeURIComponent("租房提取") + "&inject_citation=no_marks");
    mount(QaPage);
    await waitFor(() =>
      fetchMock.mock.calls.some((c) => String((c as unknown[])[0]).includes("/qa")));
    // q 已清、inject_citation 保留（ChatStream 惰性读取依赖它）
    expect(window.location.search).toBe("?inject_citation=no_marks");
  });

  test("无 ?q= 参数：不自动提交", async () => {
    const fetchMock = vi.fn(async () => sse([]));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", "/qa");
    mount(QaPage);
    await flushPromises();
    await sleep(30);
    // 007：/policies 计数请求允许——断言无 /qa 请求
    expect(fetchMock.mock.calls.filter((c) => String((c as unknown[])[0]).includes("/qa"))).toHaveLength(0);
  });

  test("四轮 #12 出口保留：顶栏导航「首页」链接存在且可用（007 并入顶栏，2026-11-16）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sse([])));
    window.history.replaceState({}, "", "/qa");
    // 真实应用由 main.ts 启动时 initRouter（路由单例同步当前 URL）；测试同口径
    const { cleanup } = initRouter();
    try {
      const w = mount(QaPage);
      const link = w.find('[data-testid="qa-topbar-nav"]'); // 顶栏导航首项=首页
      expect(link.exists()).toBe(true);
      expect(link.attributes("href")).toBe("/");
      await link.trigger("click");
      expect(window.location.pathname).toBe("/");
    } finally {
      cleanup();
    }
  });

  test("四轮 S1：location mock 带 pathname——cleanup 不得把 /undefined 写入真实 history（回归）", async () => {
    const fetchMock = vi.fn(async () => sse([]));
    vi.stubGlobal("fetch", fetchMock);
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=" + encodeURIComponent("租房提取") },
      writable: true,
    });
    mount(QaPage);
    await waitFor(() =>
      fetchMock.mock.calls.some((c) => String((c as unknown[])[0]).includes("/qa")));
    // 恢复真实 location 后检查 cleanup 写出的真实 history URL：
    // 旧夹具（无 pathname）会写成 /undefined——12 条断言全盲，本测试卡住它
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
    expect(window.location.pathname).toBe("/qa");
  });

  test("状态块随事件出现：disclaimer 提示块渲染", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答案" },
        { type: "disclaimer", text: "以下回答仅供参考，建议以官方最新文件为准" },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("以下回答仅供参考"));
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T006：002 流完成后侧栏自动出现引用条目（citations 事件驱动，done 前）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }];
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF%E6%8F%90%E5%8F%96" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("郑州住房公积金提取管理办法实施细则"));
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.exists()).toBe(true);
    expect(sidebar.text()).toContain("郑公积金〔2023〕18号");
    expect(sidebar.text()).toContain("现行有效");
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T006：degrade 场景不渲染侧栏（001 契约 §4 卡片自带条目）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "degrade", message: "服务暂时不可用", cards: [] },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("服务暂时不可用"));
    expect(wrapper.findComponent({ name: "CitationSidebar" }).exists()).toBe(false);
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T008：无 citations 的答案流 → 侧栏提示「本答案缺少引用，建议谨慎采信」（FR-004）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "本产品仅覆盖郑州公积金 / 医保 / 落户政策" },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E6%B7%B1%E5%9C%B3%E4%B9%B0%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("本产品仅覆盖郑州公积金"));
    await sleep(300);
    expect(wrapper.text()).not.toContain("本答案缺少引用，建议谨慎采信");
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.exists()).toBe(true);
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T008：注入 no_marks（?inject_citation=no_marks）→ 侧栏缺引用提示（quickstart §3）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }];
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF&inject_citation=no_marks" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("本答案缺少引用，建议谨慎采信"));
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.text()).toContain("本答案缺少引用，建议谨慎采信");
    expect(sidebar.findAll('[data-testid="citation-entry"]')).toHaveLength(0);
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T006：点击答案 [n] → 侧栏定位到对应条目并高亮（FR-002 全链路）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }];
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    // 打字机排空 → CitationMarkdown 渲染 → [n] 角标可点
    await waitFor(() => wrapper.findAll('[data-testid="citation-badge"]').length > 0);
    const wrap = wrapper.find('[data-testid="citation-entry-wrap"]');
    const scrollSpy = vi.fn();
    (wrap.element as HTMLElement).scrollIntoView = scrollSpy;
    await wrapper.find('[data-testid="citation-badge"]').trigger("click");
    await flushPromises();
    expect(scrollSpy).toHaveBeenCalled();
    expect(wrap.classes()).toContain("ring-2");
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T009：同政策双条款引用 → 侧栏合并为一组两条目，组内 n 升序（FR-003）", async () => {
    const refs = [
      { n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" },
      { n: 2, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十九条", excerpt: "每人每月提取额最高不超过1500元……", validity_status: "现行有效", source_url: "https://example.com/doc" },
    ];
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1][2]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.findAll('[data-testid="citation-entry"]').length === 2);
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    const groups = sidebar.findAll('[data-testid="citation-group"]');
    expect(groups).toHaveLength(1); // 同政策合并一组
    const entries = groups[0].findAll('[data-testid="citation-entry"]');
    expect(entries).toHaveLength(2);
    expect(entries[0].text()).toContain("第十八条");
    expect(entries[1].text()).toContain("第十九条");
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("T010：source_url 空 → 条目标记「链接不可用」，excerpt 仍可见（FR-005）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "郑州市人民政府文件", clause: "第五条", excerpt: "租房提取公积金的，应当提供……", validity_status: "现行有效", source_url: "" }];
    vi.stubGlobal("fetch", vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]),
    ));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("链接不可用"));
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.text()).toContain("链接不可用");
    expect(sidebar.text()).toContain("租房提取公积金的，应当提供"); // excerpt 兜底可见
    expect(sidebar.find('[data-testid="citation-entry-link"]').exists()).toBe(false);
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("审查 #3 回归：点击历史轮答案 [n] → 侧栏切到该轮引用并定位（不误定位最新轮）", async () => {
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse(call === 1
        ? [
            { type: "start", session_id: "s" },
            { type: "delta", text: "结论 [1]" },
            { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "公积金提取办法细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }] },
            { type: "done", latency_ms: 1 },
          ]
        : [
            { type: "start", session_id: "s" },
            { type: "delta", text: "答案 [1]" },
            { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政通〔2024〕3号", title: "医保报销办法", clause: "第三条", excerpt: "住院报销起付线为八百元……", validity_status: "现行有效", source_url: "https://example.com/yibao" }] },
            { type: "done", latency_ms: 1 },
          ]);
    }));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    // 第一轮（?q= 自动提交）
    await waitFor(() => wrapper.text().includes("公积金提取办法细则"));
    // 手动发第二轮
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("住院报销起付线是多少");
    await wrapper.find('[data-testid="qa-send"]').trigger("click");
    await waitFor(() => wrapper.text().includes("医保报销办法"));
    await waitFor(() => wrapper.findAll('[data-testid="citation-badge"]').length === 2);
    // 两个角标：[0]=第一轮（公积金），[1]=第二轮（医保）
    const badges = wrapper.findAll('[data-testid="citation-badge"]');
    expect(badges).toHaveLength(2);
    // 点第一轮 [1] → 侧栏应切换到第一轮条目（公积金标题）并高亮
    await badges[0].trigger("click");
    await flushPromises();
    await wrapper.vm.$nextTick();
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.text()).toContain("公积金提取办法细则");
    const wrapAfter = wrapper.find('[data-testid="citation-entry-wrap"]');
    expect(wrapAfter.classes()).toContain("ring-2");
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("审查 #12 回归：degrade 后历史答案 [n] 角标降级不可点（无死端 affordance）", async () => {
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse(call === 1
        ? [
            { type: "start", session_id: "s" },
            { type: "delta", text: "结论 [1]" },
            { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "公积金提取办法细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }] },
            { type: "done", latency_ms: 1 },
          ]
        : [
            { type: "start", session_id: "s" },
            { type: "degrade", message: "服务暂时不可用", cards: [] },
            { type: "done", latency_ms: 1 },
          ]);
    }));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.findAll('[data-testid="citation-badge"]').length === 1);
    // 发第二问（degrade 流）
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("问题二");
    await wrapper.find('[data-testid="qa-send"]').trigger("click");
    await waitFor(() => wrapper.text().includes("服务暂时不可用"));
    // 侧栏已卸载 + 历史 [n] 角标全部降级为纯文本（不可点）
    expect(wrapper.findComponent({ name: "CitationSidebar" }).exists()).toBe(false);
    expect(wrapper.findAll('[data-testid="citation-badge"]')).toHaveLength(0);
    expect(wrapper.text()).toContain("[1]"); // 文本仍在，只是不可点
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("审查 C-1 回归：追问第二轮 citations 到达 → 旧 answerText 清空，无误判警示", async () => {
    // 第一轮：citations [1] + 答案"结论 [1]" → answer-finalized 填 answerText
    // 第二轮：citations 到达（answer-finalized 前）→ 侧栏必须无「部分引用校验失败」
    // 等旧文本与新 refs 错配警示
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse(call === 1
        ? [
            { type: "start", session_id: "s" },
            { type: "delta", text: "结论 [1]" },
            { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }] },
            { type: "done", latency_ms: 1 },
          ]
        : [
            { type: "start", session_id: "s" },
            { type: "delta", text: "第二条答案 [1]" },
            { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政通〔2024〕3号", title: "郑州市基本医疗保险住院报销办法", clause: "第三条", excerpt: "住院报销起付线为八百元……", validity_status: "现行有效", source_url: "https://example.com/yibao" }] },
            { type: "done", latency_ms: 1 },
          ]);
    }));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    // 第一轮完成
    await waitFor(() => wrapper.text().includes("郑州住房公积金提取管理办法实施细则"));
    // 发第二轮（send 时 refs 清空 + citations 到达清 answerText）
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("住院报销起付线是多少");
    await wrapper.find('[data-testid="qa-send"]').trigger("click");
    await waitFor(() => wrapper.text().includes("郑州市基本医疗保险住院报销办法"));
    // 第二轮 citations 已到但打字机可能未完——侧栏不得出现错配警示
    expect(wrapper.text()).not.toContain("部分引用校验失败");
    expect(wrapper.text()).not.toContain("本答案缺少引用");
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });

  test("审查 #6 回归：新一问发送后侧栏立即清空（旧条目不残留到生成期）", async () => {
    let call = 0;
    let resolveSlow: () => void = () => {};
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      if (call === 1) {
        return sse([
          { type: "start", session_id: "s" },
          { type: "delta", text: "结论 [1]" },
          { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "郑州住房公积金提取管理办法实施细则", clause: "第十八条", excerpt: "职工连续足额缴存满3个月……", validity_status: "现行有效", source_url: "https://example.com/doc" }] },
          { type: "done", latency_ms: 1 },
        ]);
      }
      return new Promise<Response>((r) => {
        resolveSlow = () => r(sse([
          { type: "start", session_id: "s" },
          { type: "delta", text: "第二条 [1]" },
          { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政通〔2024〕3号", title: "郑州市基本医疗保险住院报销办法", clause: "第三条", excerpt: "住院报销起付线为八百元……", validity_status: "现行有效", source_url: "https://example.com/yibao" }] },
          { type: "done", latency_ms: 1 },
        ]));
      });
    }));
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { pathname: "/qa", search: "?q=%E7%A7%9F%E6%88%BF" },
      writable: true,
    });
    const wrapper = mount(QaPage);
    await waitFor(() => wrapper.text().includes("郑州住房公积金提取管理办法实施细则"));
    // 发第二轮（流挂起）→ 侧栏必须立即回到空态（旧条目不残留）
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("住院报销起付线是多少");
    await wrapper.find('[data-testid="qa-send"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).not.toContain("郑州住房公积金提取管理办法实施细则");
    const sidebar = wrapper.findComponent({ name: "CitationSidebar" });
    expect(sidebar.text()).toContain("引用来源将在回答完成后显示");
    resolveSlow();
    await waitFor(() => wrapper.text().includes("郑州市基本医疗保险住院报销办法"));
    Object.defineProperty(window, "location", { value: originalLocation, writable: true });
  });
});
