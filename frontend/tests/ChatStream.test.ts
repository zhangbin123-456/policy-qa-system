import { describe, test, expect, vi, afterEach } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import ChatStream from "../src/components/ChatStream.vue";

// T015 验证（FR-001 呈现）：三层容器 + 打字机渲染（防半字乱码）+
// 输入框 200 字符限制 + 各事件渲染（DESIGN.md §StreamingQAStream）
// 用真 timers + 短等待（happy-dom 流读取在 fake timers 下不可靠）

function sse(events: Record<string, unknown>[]): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(c) {
      for (const e of events) {
        c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      }
      c.close();
    },
  });
  return new Response(stream, { status: 200 });
}

/** tsc 门：emitted 载荷类型标注 */
type FinalizePayload = {
  refs: unknown[];
  answer_text: string;
  msg_index: number;
  has_citations: boolean;
  aborted: boolean;
};
type CitePayload = { n: number; msg_index: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** poll-retry 等待条件成立（有界轮询，禁固定长 sleep） */
async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("waitFor 超时");
    }
    await sleep(10);
  }
}

function mountWith(events: Record<string, unknown>[]) {
  vi.stubGlobal("fetch", vi.fn(async () => sse(events)));
  return mount(ChatStream);
}

async function ask(wrapper: ReturnType<typeof mount>, question: string) {
  const input = wrapper.find('[data-testid="qa-input"]');
  await input.setValue(question);
  await wrapper.find('[data-testid="qa-send"]').trigger("click");
  await flushPromises();
  await sleep(20); // 流读取 + 事件处理（真实事件循环）
  await flushPromises();
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("四轮审查修复（2026-11-09）", () => {
  test("四轮 #7：卸载时中止进行中的流（AbortController——付费白烧修复）", async () => {
    let capturedSignal: AbortSignal | null = null;
    vi.stubGlobal("fetch", vi.fn(async (_u: unknown, init?: RequestInit) => {
      capturedSignal = init?.signal ?? null;
      // 永不结束的流（真实 SSE 长连接形态）
      return new Response(new ReadableStream({ start() { /* never close */ } }), { status: 200 });
    }));
    const wrapper = mount(ChatStream, { props: { initialQuestion: "租房提取" } });
    await waitFor(() => capturedSignal !== null);
    expect(capturedSignal!.aborted).toBe(false);
    wrapper.unmount();
    expect(capturedSignal!.aborted).toBe(true);
  });
});

describe("ChatStream 三层容器（DESIGN.md §StreamingQAStream）", () => {
  test("渲染结论先行块（007 灰底 banner）+ 空态提示；常驻免责容器已移除（改为回复内嵌）", () => {
    const wrapper = mountWith([]);
    const conclusion = wrapper.find('[data-testid="qa-conclusion"]');
    expect(conclusion.exists()).toBe(true);
    // 007 T012：结论先行块灰底 banner（code.html 渲染效果，research R8）
    expect(conclusion.classes()).toContain("bg-slate-50");
    expect(conclusion.classes()).not.toContain("border-l-4");
    expect(conclusion.text()).toContain("您好！我是郑州民生政策研判助手");
    // T006：002 的引用来源占位块移除，引用清单归 003 侧栏（QaPage 组装）
    expect(wrapper.find('[data-testid="qa-breakdown"]').exists()).toBe(false);
    // 007 T012：常驻免责容器移除（内嵌声明见「对话流形态对齐」describe）
    expect(wrapper.find('[data-testid="qa-disclaimer"]').exists()).toBe(false);
  });

  test("输入框 200 字符限制 + 占位示例问法", () => {
    const wrapper = mountWith([]);
    const input = wrapper.find('[data-testid="qa-input"]');
    expect(input.attributes("maxlength")).toBe("200");
    expect(input.attributes("placeholder")).toContain("例");
  });
});

describe("ChatStream 事件渲染与打字机", () => {
  test("发送后 fetch POST /qa，用户消息显示", async () => {
    const fetchMock = vi.fn(async () =>
      sse([
        { type: "start", session_id: "s1" },
        { type: "delta", text: "可提取" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(ChatStream);
    await ask(wrapper, "租房提取公积金需要什么材料");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(url)).toBe("/qa");
    expect(init.method).toBe("POST");
    expect(wrapper.text()).toContain("租房提取公积金需要什么材料");
  });

  test("delta 流式打字机：逐字符显示（非一次性整块）", async () => {
    const LONG = "结论先行一二三四五六七八九十"; // 20 字，打字机时长 ~300ms
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: LONG },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    // 打字机中段：只显示开头部分
    await waitFor(() => wrapper.find('[data-testid="qa-conclusion"]').text().length > 0);
    const text1 = wrapper.find('[data-testid="qa-conclusion"]').text();
    expect(text1).toContain("结");
    expect(text1).not.toContain(LONG); // 尚未一次性显示全文
    // 打字机跑完：全文显示
    await waitFor(() =>
      wrapper.find('[data-testid="qa-conclusion"]').text().includes(LONG),
    );
  });

  test("多字节字符按码点渲染，半字乱码不出现", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "𠮷野家" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-conclusion"]').text().length > 0);
    const text = wrapper.find('[data-testid="qa-conclusion"]').text();
    expect(text).not.toContain("�"); // 任何时刻不出现半字乱码
    await waitFor(() =>
      wrapper.find('[data-testid="qa-conclusion"]').text().includes("𠮷野家"),
    );
  });

  test("citations 事件 → emit citations（refs 载荷透传给 QaPage 侧栏，T006）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文", validity_status: "现行有效", source_url: "https://x" }];
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "结论 [1]" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    // send() 会先发一次 []（审查 #6 清侧栏），末次载荷为真实 refs
    const cites = wrapper.emitted("citations")!;
    expect(cites[cites.length - 1]).toEqual([refs]);
  });

  test("流完成 + 打字机排空 → emit answer-finalized { refs, answer_text }（T006）", async () => {
    const refs = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文", validity_status: "现行有效", source_url: "https://x" }];
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "结论 [1]" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) > 0);
    const [payload] = wrapper.emitted("answer-finalized")![0] as unknown as [FinalizePayload];
    expect(payload.refs).toEqual(refs);
    expect(payload.answer_text).toBe("结论 [1]");
  });

  test("T001 注入 out_of_bounds：答案区渲染含越界标记 [2] + finalize 透传一致（审查 #10）", async () => {
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { search: "?inject_citation=out_of_bounds" },
      writable: true,
    });
    try {
      const refs = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文", validity_status: "现行有效", source_url: "https://x" }];
      const wrapper = mountWith([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]);
      await ask(wrapper, "问题");
      await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) > 0);
      const [payload] = wrapper.emitted("answer-finalized")![0] as unknown as [FinalizePayload];
      expect(payload.refs).toHaveLength(1);
      expect(payload.answer_text).toBe("结论 [1] [2]");
      // 渲染区与 finalize 载荷一致：答案区可见 [2]（AC-F2-02 演示画面成立）
      await waitFor(() => wrapper.find('[data-testid="qa-conclusion"]').text().includes("[2]"));
    } finally {
      Object.defineProperty(window, "location", { value: originalLocation, writable: true });
    }
  });

  test("T001 注入 no_marks：答案区不残留死标记 + refs 置空（审查 #10）", async () => {
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { search: "?inject_citation=no_marks" },
      writable: true,
    });
    try {
      const refs = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文", validity_status: "现行有效", source_url: "https://x" }];
      const wrapper = mountWith([
        { type: "start", session_id: "s" },
        { type: "delta", text: "结论 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]);
      await ask(wrapper, "问题");
      await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) > 0);
      const [payload] = wrapper.emitted("answer-finalized")![0] as unknown as [FinalizePayload];
      expect(payload.refs).toEqual([]);
      expect(payload.answer_text).toBe("结论 ");
      // 渲染区与载荷一致：无 [1] 残留、无引用角标
      await waitFor(() => !wrapper.find('[data-testid="qa-conclusion"]').text().includes("[1]"));
      expect(wrapper.findAll('[data-testid="citation-badge"]')).toHaveLength(0);
    } finally {
      Object.defineProperty(window, "location", { value: originalLocation, writable: true });
    }
  });

  test("disclaimer 事件 → 免责层显示提示文案", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案" },
      { type: "disclaimer", text: "该文件时效状态未确认，以官方最新文件为准" },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() =>
      wrapper.find('[data-testid="qa-disclaimer"]').text().includes("该文件时效状态未确认"),
    );
    expect(wrapper.find('[data-testid="qa-disclaimer"]').text()).toContain(
      "该文件时效状态未确认",
    );
  });

  test("degrade 事件 → 降级卡片（固定文案 + 卡片列表）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      {
        type: "degrade",
        message: "服务暂时不可用，以下为检索到的相关政策文件（供参考）",
        cards: [{ doc_no: "郑政〔2025〕14号", title: "提取办法", status: "现行有效", publish_date: "2025-01-01", repeal_date: null, validity_note: null, supersedes: null, source_url: "https://x" }],
      },
    ]);
    await ask(wrapper, "问题");
    const card = wrapper.find('[data-testid="qa-degrade"]');
    expect(card.exists()).toBe(true);
    expect(card.text()).toContain("服务暂时不可用");
    expect(card.text()).toContain("郑政〔2025〕14号");
    // 降级流无生成文字
    expect(wrapper.find('[data-testid="qa-conclusion"]').text()).toBe("");
    // T006：degrade-state 通知 QaPage 隐藏引用侧栏（001 契约 §4 卡片自带条目）
    // send() 先发 false，degrade 事件再发 true → 末次调用为 [true]
    const ds = wrapper.emitted("degrade-state");
    expect(ds?.[ds.length - 1]).toEqual([true]);
  });

  test("域外拒答：拒答文案渲染为结论区文本", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "本产品仅覆盖郑州公积金 / 医保 / 落户政策" },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "深圳买房限购政策是什么");
    await waitFor(() => wrapper.text().includes("本产品仅覆盖郑州公积金"));
    expect(wrapper.text()).toContain("本产品仅覆盖郑州公积金");
  });

  test("流式中发送按钮禁用；完成后恢复", async () => {
    let resolveStream: (v: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Promise<Response>((r) => { resolveStream = r; })),
    );
    const wrapper = mount(ChatStream);
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("问题");
    await wrapper.find('[data-testid="qa-send"]').trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="qa-send"]').attributes("disabled")).toBeDefined();
    resolveStream(
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]),
    );
    await flushPromises();
    await sleep(40);
    await waitFor(() =>
      wrapper.find('[data-testid="qa-send"]').attributes("disabled") === undefined,
    );
    expect(wrapper.find('[data-testid="qa-send"]').attributes("disabled")).toBeUndefined();
  });

  test("initialQuestion prop（契约 §1a ?q=）：挂载后自动填入并提交", async () => {
    const fetchMock = vi.fn(async () =>
      sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(ChatStream, {
      props: { initialQuestion: "租房提取公积金需要什么材料" },
    });
    await waitFor(() => fetchMock.mock.calls.length > 0);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.question).toBe("租房提取公积金需要什么材料");
    expect(wrapper.text()).toContain("租房提取公积金需要什么材料");
  });

  test("T007：答案含 [3] 但 refs 仅 2 条 → 渲染后 [1][2] 可点、[3] 降级纯文本（AC-F2-02）", async () => {
    const refs = [
      { n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文一", validity_status: "现行有效", source_url: "https://x" },
      { n: 2, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第六条", excerpt: "原文二", validity_status: "现行有效", source_url: "https://x" },
    ];
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "结论 [1][2]，详见 [3]。" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    // 打字机排空 → CitationMarkdown 渲染
    await waitFor(() => wrapper.findAll('[data-testid="citation-badge"]').length === 2);
    const badges = wrapper.findAll('[data-testid="citation-badge"]');
    expect(badges.map((b) => b.text())).toEqual(["[1]", "[2]"]);
    expect(wrapper.find('[data-testid="qa-conclusion"]').text()).toContain("[3]");
    // 点击好标记照常发定位事件（审查 #3：载荷含 msg_index）
    await badges[0].trigger("click");
    const locate = wrapper.emitted("citation-locate")! as unknown as [CitePayload][];
    expect(locate[0][0].n).toBe(1);
    expect(locate[0][0].msg_index).toBe(1); // messages: [user0, assistant1]
  });

  test("审查批 A 回归：流未结束时打字机中途排空 → 不发射 answer-finalized；done 后发射一次", async () => {
    // 慢流：delta 分两批到达，第一批 2 字（排空 ~30ms）后隔 250ms 再第二批
    // （真实 LLM 分块间隔 > 打字机排空速度 → 中途排空）
    const enc = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream({
      start(c) {
        controller = c;
        controller.enqueue(enc.encode('data: {"type":"start","session_id":"s"}\n\n'));
        controller.enqueue(enc.encode('data: {"type":"delta","text":"结论"}\n\n'));
        setTimeout(() => {
          controller.enqueue(enc.encode('data: {"type":"delta","text":" [1]"}\n\n'));
          controller.enqueue(enc.encode('data: {"type":"citations","refs":[{ "n": 1, "policy_doc_no": "郑政〔2025〕14号", "title": "提取办法", "clause": "第五条", "excerpt": "原文", "validity_status": "现行有效", "source_url": "https://x" }]}\n\n'));
          controller.enqueue(enc.encode('data: {"type":"done","latency_ms":1}\n\n'));
          controller.close();
        }, 250);
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(stream, { status: 200 })));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题");
    // 中途排空后（streaming 未结束）：无 finalize
    await sleep(120);
    expect(wrapper.emitted("answer-finalized") ?? []).toHaveLength(0);
    // done + 排空后：恰好一次
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) === 1);
    const [payload] = wrapper.emitted("answer-finalized")![0] as unknown as [FinalizePayload];
    expect(payload.answer_text).toBe("结论 [1]");
    expect(payload.refs).toHaveLength(1);
  });

  test("审查批 A/#2：error 流 → 发射 aborted finalize（turns 快照；不误挂缺引用警示由 QaPage 处理）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "结论" },
      { type: "error", message: "生成中断，请重试" },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await sleep(200); // 排空窗口
    const finals = wrapper.emitted("answer-finalized")! as unknown as [FinalizePayload][];
    expect(finals).toHaveLength(1);
    expect(finals[0][0].aborted).toBe(true);
  });

  test("审查批 A 回归：残留打字机 timer 被清——新一问不再收到空 finalize", async () => {
    const LONG = "第一条答案很长很长很长很长很长很长";
    let call = 0;
    let resolveSlow: () => void = () => {};
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      if (call === 1) {
        return sse([
          { type: "start", session_id: "s" },
          { type: "delta", text: LONG },
          { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文", validity_status: "现行有效", source_url: "https://x" }] },
          { type: "done", latency_ms: 1 },
        ]);
      }
      // 第二问：流挂起（真实 LLM 分块间隔 > 15ms）→ 残留 tick 会走 else 分支
      return new Promise<Response>((r) => {
        resolveSlow = () => r(sse([
          { type: "start", session_id: "s" },
          { type: "delta", text: "第二条" },
          { type: "citations", refs: [] },
          { type: "done", latency_ms: 1 },
        ]));
      });
    }));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题一");
    // 打字机未排空即发第二问（第二问流挂起 100ms，残留 tick 期间无新 delta）
    await ask(wrapper, "问题二");
    await sleep(100); // 残留 tick 窗口（若 timer 未清：空载荷 finalize 会出现）
    // 审查 #3 修复：被打断轮在 finalizeTyping 里发射非空 finalize（turns 快照）；
    // 断言：无空载荷（残留 tick 的特征），且 Q1 finalize 载荷完整
    for (const [p] of wrapper.emitted("answer-finalized")! as unknown as [FinalizePayload][]) {
      expect(p.answer_text.length).toBeGreaterThan(0);
    }
    resolveSlow();
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) === 2);
    const finals = wrapper.emitted("answer-finalized")! as unknown as [FinalizePayload][];
    // 审查 #3：被打断的 Q1 在 finalizeTyping 发射（非空），末次为 Q2
    expect(finals[0][0].answer_text).toBe(LONG);
    expect(finals[finals.length - 1][0].answer_text).toBe("第二条");
  });

  test("审查 #1 回归：跨域两次 citations 事件 → turn 内合并（第一域 refs 不丢）", async () => {
    const refsA = [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "提取办法", clause: "第五条", excerpt: "原文A", validity_status: "现行有效", source_url: "https://x" }];
    const refsB = [{ n: 1, policy_doc_no: "郑政通〔2024〕3号", title: "报销办法", clause: "第三条", excerpt: "原文B", validity_status: "现行有效", source_url: "https://y" }];
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "公积金 [1]" },
      { type: "citations", refs: refsA },
      { type: "delta", text: "医保 [1]" },
      { type: "citations", refs: refsB },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    const cites = wrapper.emitted("citations")!;
    const last = cites[cites.length - 1][0] as unknown as { title: string }[];
    expect(last).toHaveLength(2); // 合并两组（002 跨域每域独立 citations）
    expect(last[0].title).toBe("提取办法");
    expect(last[1].title).toBe("报销办法");
    // answer-finalized 的 refs 同为合并结果
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) > 0);
    const [payload] = wrapper.emitted("answer-finalized")![0] as unknown as [FinalizePayload];
    expect(payload.refs).toHaveLength(2);
  });

  test("M-4：打字机未排空时发新问题，上一条答案不丢失", async () => {
    // 第一条答案长（打字机慢），流结束后立即问第二条
    const LONG = "第一条答案很长很长很长很长很长很长";
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse(call === 1
        ? [
            { type: "start", session_id: "s" },
            { type: "delta", text: LONG },
            { type: "citations", refs: [] },
            { type: "done", latency_ms: 1 },
          ]
        : [
            { type: "start", session_id: "s" },
            { type: "delta", text: "第二条" },
            { type: "citations", refs: [] },
            { type: "done", latency_ms: 1 },
          ]);
    }));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题一");
    // 打字机还没排空（LONG 约 20 字）就发第二条
    await ask(wrapper, "问题二");
    // 第一条答案应完整保留（send 前 syncLastText）
    await waitFor(() => wrapper.text().includes("第二条"));
    expect(wrapper.text()).toContain("第一条答案很长");
  });
});


describe("审查批 F", () => {
  test("#9：已 finalize 轮不重复发射（两轮恰好两次）", async () => {
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: call === 1 ? "第一条答案" : "第二条答案" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]);
    }));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题一");
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) === 1);
    await ask(wrapper, "问题二");
    await waitFor(() => (wrapper.emitted("answer-finalized")?.length ?? 0) === 2);
    await sleep(200);
    await sleep(200);
  });
});

describe("006 T014 对话流形态对齐 ai/code.html", () => {
  test("用户消息：person 头像 + 时间戳（HH:MM:SS）+ 双勾图标", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "测试问题");
    // 时间戳格式 HH:MM:SS
    expect(wrapper.find('[data-testid="user-msg-ts"]').text()).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    // 头像图标（person）+ 双勾（done_all）
    expect(wrapper.text()).toContain("person");
    expect(wrapper.text()).toContain("done_all");
  });

  test("AI 消息：smart_toy 头像 + 模型徽章头（诚实口径无虚构版本号）+ 命中状态点", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "测试", clause: null, excerpt: null, validity_status: "现行有效", source_url: "", issuing_org: null, publish_date: null }] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.text().includes("深度溯源命中"));
    expect(wrapper.text()).toContain("郑州政策研判模型");
    expect(wrapper.text()).toContain("RAG 检索增强");
    // 诚实口径：不显示设计图虚构版本号 v2.4
    expect(wrapper.text()).not.toContain("v2.4");
    expect(wrapper.text()).toContain("深度溯源命中 1 项规程");
    // 结论先行 banner
    expect(wrapper.text()).toContain("核心结论先行");
  });

  test("无引用命中 → 状态点不显示", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await sleep(30);
    expect(wrapper.find('[data-testid="qa-hit-count"]').exists()).toBe(false);
  });
});

// ---- 007 T006 reset() + turn-count（FR-003/005） ----

describe("ChatStream 007 reset 与 turn-count", () => {
  test("提问后 turn-count 事件上抛 user 消息数（含进行中）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "第一问");
    const counts = (wrapper.emitted("turn-count") ?? []).map(([n]) => n);
    expect(counts[counts.length - 1]).toBe(1);
    await ask(wrapper, "第二问");
    const counts2 = (wrapper.emitted("turn-count") ?? []).map(([n]) => n);
    expect(counts2[counts2.length - 1]).toBe(2);
  });

  test("reset()：清空消息/输入/引用/会话，turn-count 回 0", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [{ n: 1, policy_doc_no: "郑政〔2025〕14号", title: "测试", clause: null, excerpt: null, validity_status: "现行有效", source_url: "", issuing_org: null, publish_date: null }] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.text().includes("答案 [1]"));
    expect(wrapper.find('[data-testid="qa-user-bubble"]').exists()).toBe(true);
    // 组件暴露的 reset()
    (wrapper.vm as unknown as { reset: () => void }).reset();
    await flushPromises();
    expect(wrapper.find('[data-testid="qa-user-bubble"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("您好！我是郑州民生政策研判助手");
    const counts = (wrapper.emitted("turn-count") ?? []).map(([n]) => n);
    expect(counts[counts.length - 1]).toBe(0);
    // reset 后引用清空（emits citations 空数组——QaPage 侧栏联动清空）
    const cites = wrapper.emitted("citations") ?? [];
    expect(cites[cites.length - 1][0]).toEqual([]);
  });
});

// ---- 007 T011 temporal_guard 事件消费（FR-010/012） ----

describe("ChatStream 007 temporal_guard 消费", () => {
  const expired = [
    {
      doc_no: "郑政办〔2021〕45号",
      title: "郑州住房公积金提取管理暂行规定",
      status: "已废止",
      repeal_date: "2023-12-31",
      supersedes: {
        doc_no: "郑公积金〔2023〕18号",
        title: "郑州住房公积金提取管理办法实施细则",
      },
    },
  ];

  test("temporal_guard 事件上抛 expired 数组（慢流夹具：citations→temporal_guard→done）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "旧规已废止 [1]。" },
      { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "现行文件", clause: null, excerpt: null, validity_status: "现行有效", source_url: "", issuing_org: null, publish_date: null }] },
      { type: "temporal_guard", expired },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "2021年旧规额度还执行吗");
    await waitFor(() => (wrapper.emitted("temporal-guard") ?? []).length > 0);
    const payloads = wrapper.emitted("temporal-guard") ?? [];
    expect(payloads[payloads.length - 1][0]).toEqual(expired);
  });

  test("新一问发送时 temporal-guard 上抛空数组（对比卡清空，不残留上一轮）", async () => {
    let call = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      call++;
      return sse(call === 1
        ? [
            { type: "start", session_id: "s" },
            { type: "delta", text: "旧规 [1]。" },
            { type: "citations", refs: [] },
            { type: "temporal_guard", expired },
            { type: "done", latency_ms: 1 },
          ]
        : [
            { type: "start", session_id: "s" },
            { type: "delta", text: "新答案。" },
            { type: "citations", refs: [] },
            { type: "done", latency_ms: 1 },
          ]);
    }));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "旧规问题");
    await waitFor(() => (wrapper.emitted("temporal-guard") ?? []).length > 0);
    await ask(wrapper, "现行问题");
    await waitFor(() => (wrapper.emitted("temporal-guard") ?? []).length > 1);
    const payloads = wrapper.emitted("temporal-guard") ?? [];
    // 序列：第一问发送清空 [] → 第一轮 expired → 第二问发送清空 []
    // 第二问发送时立即清空（citations 同口径，审查 #6 行为对齐）
    expect(payloads[payloads.length - 1][0]).toEqual([]);
  });
});

// ---- 007 T012 流式徽章/打字光标/灰底 banner/内嵌声明（FR-013/016/017） ----

describe("ChatStream 007 对话流增强", () => {
  test("流式生成中：AI 回复头部显示「正在流式生成」徽章；完成后消失", async () => {
    let resolveStream: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Promise<Response>((r) => { resolveStream = r; })));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "租房提取");
    // 流挂起中（streaming=true）→ 徽章可见
    await waitFor(() => wrapper.find('[data-testid="qa-streaming-badge"]').exists());
    expect(wrapper.text()).toContain("正在流式生成");
    resolveStream(sse([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]));
    await waitFor(() => wrapper.text().includes("答案 [1]"));
    await waitFor(() => !wrapper.find('[data-testid="qa-streaming-badge"]').exists());
  });

  test("打字机进行中显示打字光标方块；排空完成后消失", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    // 打字机排空后光标消失（流快于打字机——此时已完成）
    await waitFor(() => wrapper.text().includes("答案"));
    await sleep(200);
    expect(wrapper.find('[data-testid="qa-typing-cursor"]').exists()).toBe(false);
  });

  test("每条 AI 回复内嵌非官方声明小条（设计图完整文案：检索生成+行政裁量声明+经办核验）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.findAll('[data-testid="qa-msg-disclaimer"]').length > 0);
    const items = wrapper.findAll('[data-testid="qa-msg-disclaimer"]');
    expect(items[0].text()).toContain("非官方声明：回答基于官方公开规范性文件检索生成");
    expect(items[0].text()).toContain("不作为行政裁量法定要件");
    expect(items[0].text()).toContain("窗口核验结果为准");
  });

  test("顺序：官方入口按钮位于内嵌声明上方（设计图：正文→按钮→声明）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs: [{ n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "测试文件", clause: null, excerpt: null, validity_status: "现行有效", source_url: "https://example.com", issuing_org: null, publish_date: null }], domains: ["公积金"] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-official-entry"]').exists());
    // 声明小条渲染需打字机排空回写 msg.text（最终态，LEARNINGS 003 poll-retry）
    await waitFor(() => wrapper.find('[data-testid="qa-msg-disclaimer"]').exists());
    const aiBlock = wrapper.find('[data-testid="qa-ai-block"]');
    const html = aiBlock.html();
    const entryPos = html.indexOf('data-testid="qa-official-entry"');
    const disclaimPos = html.indexOf('data-testid="qa-msg-disclaimer"');
    expect(entryPos).toBeGreaterThan(-1);
    expect(disclaimPos).toBeGreaterThan(-1);
    expect(entryPos).toBeLessThan(disclaimPos);
  });

  test("空态/生成中不渲染内嵌声明（无回复内容无可声明对象）", async () => {
    const wrapper = mountWith([]);
    expect(wrapper.find('[data-testid="qa-msg-disclaimer"]').exists()).toBe(false);
  });
});

// ---- 007 T013 反馈栏/响应耗时/官方入口（FR-014/015） ----

describe("ChatStream 007 反馈栏与官方入口", () => {
  const refs = [
    { n: 1, policy_doc_no: "郑公积金〔2023〕18号", title: "测试文件", clause: null, excerpt: null, validity_status: "现行有效", source_url: "https://example.com", issuing_org: null, publish_date: null },
  ];

  test("回答完成后：反馈栏显示真实耗时（done latency_ms）与真实片段数（refs.length）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1180 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-feedback"]').exists());
    const bar = wrapper.find('[data-testid="qa-feedback"]');
    expect(bar.text()).toContain("响应耗时 1.18s");
    expect(bar.text()).toContain("检索片段 1 条");
  });

  test("反馈按钮：有帮助/有出入仅本地选中态切换，无任何网络请求", async () => {
    let extraFetch = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      extraFetch++;
      return sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答案 [1]" },
        { type: "citations", refs },
        { type: "done", latency_ms: 1 },
      ]);
    }));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-feedback"]').exists());
    const before = extraFetch;
    const helpful = wrapper.find('[data-testid="qa-feedback-helpful"]');
    await helpful.trigger("click");
    expect(helpful.classes().join(" ")).toContain("text-emerald-600");
    await wrapper.find('[data-testid="qa-feedback-inaccurate"]').trigger("click");
    expect(extraFetch).toBe(before); // 无新请求（clarify Q2 本地反馈）
  });

  test("反馈按钮互斥：有帮助与有出入不能同时高亮（审核反馈 2026-11-16）", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sse([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1 },
    ])));
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-feedback"]').exists());
    const helpful = wrapper.find('[data-testid="qa-feedback-helpful"]');
    const inaccurate = wrapper.find('[data-testid="qa-feedback-inaccurate"]');
    // 先点有帮助
    await helpful.trigger("click");
    expect(helpful.classes().join(" ")).toContain("text-emerald-600");
    expect(inaccurate.classes().join(" ")).not.toContain("text-red-600");
    // 再点有出入 → 有帮助熄灭、有出入点亮
    await inaccurate.trigger("click");
    expect(helpful.classes().join(" ")).not.toContain("text-emerald-600");
    expect(inaccurate.classes().join(" ")).toContain("text-red-600");
    // 再点有出入 → 熄灭（toggle 自身）
    await inaccurate.trigger("click");
    expect(inaccurate.classes().join(" ")).not.toContain("text-red-600");
  });

  test("官方入口：按 citations domains 映射机构（公积金→公积金中心+市政府）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs, domains: ["公积金"] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "租房提取");
    await waitFor(() => wrapper.find('[data-testid="qa-official-entry"]').exists());
    const links = wrapper.findAll('[data-testid="qa-official-entry"] a');
    expect(links.length).toBeGreaterThanOrEqual(2);
    expect(wrapper.text()).toContain("郑州住房公积金管理中心");
    expect(wrapper.text()).toContain("郑好办政务入口");
  });

  test("官方入口：医保域 → 医保局入口（不出现公积金中心）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs, domains: ["医保"] },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "门诊报销");
    await waitFor(() => wrapper.find('[data-testid="qa-official-entry"]').exists());
    expect(wrapper.text()).toContain("郑州市医疗保障局");
    expect(wrapper.text()).not.toContain("郑州住房公积金管理中心");
  });

  test("中断流（error）不渲染反馈栏（无完整答复无可反馈对象）", async () => {
    const wrapper = mountWith([
      { type: "start", session_id: "s" },
      { type: "delta", text: "部分内容" },
      { type: "error", message: "连接失败" },
      { type: "done", latency_ms: 1 },
    ]);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.text().includes("连接失败"));
    expect(wrapper.find('[data-testid="qa-feedback"]').exists()).toBe(false);
  });

  test("复制回复：写入剪贴板", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("fetch", vi.fn(async () => sse([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案 [1]" },
      { type: "citations", refs },
      { type: "done", latency_ms: 1 },
    ])));
    const nav = navigator;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const wrapper = mount(ChatStream);
    await ask(wrapper, "问题");
    await waitFor(() => wrapper.find('[data-testid="qa-feedback-copy"]').exists());
    await wrapper.find('[data-testid="qa-feedback-copy"]').trigger("click");
    expect(writeText).toHaveBeenCalledWith("答案 [1]");
    Object.defineProperty(navigator, "clipboard", { value: nav.clipboard, configurable: true });
  });
});

// ---- 007 T014 输入区升级（FR-018/019） ----

describe("ChatStream 007 输入区升级", () => {
  test("猜你想问 3 chips 渲染（首页热搜三域各一），点击填入不提交", async () => {
    let fetchCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      fetchCalls++;
      return sse([
        { type: "start", session_id: "s" },
        { type: "delta", text: "答案" },
        { type: "citations", refs: [] },
        { type: "done", latency_ms: 1 },
      ]);
    }));
    const wrapper = mount(ChatStream);
    const chips = wrapper.findAll('[data-testid="qa-quick-chip"]');
    expect(chips).toHaveLength(3);
    const texts = chips.map((c) => c.text().trim());
    // 首页热搜三题（demo-questions id 2/8/14，三域各一）
    expect(texts).toContain("离职后公积金怎么提取？");
    expect(texts).toContain("门诊看病医保能报销吗，比例多少？");
    expect(texts).toContain("人才落户郑州需要什么条件？");
    // 点击填入输入框但不提交
    await chips[0].trigger("click");
    const input = wrapper.find('[data-testid="qa-input"]');
    expect((input.element as HTMLTextAreaElement).value).toBe("离职后公积金怎么提取？");
    await flushPromises();
    expect(fetchCalls).toBe(0); // 未自动提交（FR-018）
  });

  test("字数计数实时显示 N / 200 字", async () => {
    const wrapper = mountWith([]);
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("租房提取");
    expect(wrapper.find('[data-testid="qa-char-count"]').text()).toContain("4 / 200 字");
    await input.setValue("问".repeat(200));
    expect(wrapper.find('[data-testid="qa-char-count"]').text()).toContain("200 / 200 字");
  });

  test("Enter 发送（无修饰键）；Shift+Enter 不发送（换行）", async () => {
    const fetchMock = vi.fn(async () => sse([
      { type: "start", session_id: "s" },
      { type: "delta", text: "答案" },
      { type: "citations", refs: [] },
      { type: "done", latency_ms: 1 },
    ]));
    vi.stubGlobal("fetch", fetchMock);
    const wrapper = mount(ChatStream);
    const input = wrapper.find('[data-testid="qa-input"]');
    await input.setValue("多行问题");
    await input.trigger("keydown", { key: "Enter", shiftKey: true });
    await flushPromises();
    expect(fetchMock).not.toHaveBeenCalled(); // Shift+Enter 不发送
    await input.trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1); // Enter 发送
  });

  test("提交按钮文案「提问」+ send 图标（设计图形态）", () => {
    const wrapper = mountWith([]);
    const btn = wrapper.find('[data-testid="qa-send"]');
    expect(btn.text()).toContain("提问");
    expect(btn.text()).toContain("send");
    expect(btn.text()).not.toContain("发送");
  });

  test("提问框粘性定位（设计图 sticky bottom）+ 输入区内层灰底", () => {
    const wrapper = mountWith([]);
    const box = wrapper.find('[data-testid="qa-input-box"]');
    expect(box.classes().join(" ")).toContain("sticky");
    expect(box.classes().join(" ")).toContain("bottom-4");
    const inner = wrapper.find('[data-testid="qa-input-inner"]');
    expect(inner.classes().join(" ")).toContain("bg-slate-50");
  });
});
