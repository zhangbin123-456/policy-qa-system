import { describe, expect, test } from "bun:test";
import { QaService, type QaDeps, type RetrieverResult } from "../src/services/qa-service";
import { SessionStore } from "../src/services/session-store";

// T006 验证（FR-001/003/005/006/007）：
// 单轮事件序列 start→delta*→citations→done；超长输入固定错误文案
// T009 验证（FR-004）：追问链并入 ≤3 轮/2000 字历史（原文拼接）

const SYSTEM = "稳定前缀";

function hit(over: Partial<RetrieverResult> = {}): RetrieverResult {
  return {
    doc_no: "郑政〔2025〕14号",
    title: "郑州市住房公积金提取管理办法",
    status: "现行有效",
    score: 0.8,
    clause: "第五条",
    excerpt: "租房提取公积金的，应当提供……",
    source_url: "https://example.com/sample",
    needs_disclaimer: false,
    publish_date: "2025-01-01",
    repeal_date: null,
    validity_note: null,
    supersedes: null,
    issuing_org: "郑州市人民政府办公厅",
    ...over,
  };
}

function makeDeps(over: Partial<QaDeps> = {}): QaDeps {
  return {
    classify: (q, opts) => ({
      domain: "公积金",
      domains: ["公积金"],
      is_followup: false,
    }),
    retrieve: async () => [hit()],
    generate: async function* () {
      yield "结论：";
      yield "可以提取 [1]。";
    },
    sessionStore: new SessionStore(),
    threshold: 0.5,
    ...over,
  };
}

async function collect(service: QaService, q: string, sid: string | null = null) {
  const events = [];
  for await (const e of service.ask(q, sid)) events.push(e);
  return events;
}

describe("qa-service 单轮主链路", () => {
  test("正常单轮：start→delta*→citations→done 序列", async () => {
    const deps = makeDeps();
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取公积金需要什么材料", "sid-1");

    expect(events.map((e) => e.type)).toEqual(["start", "delta", "delta", "citations", "done"]);
    expect(events[0].session_id).toBe("sid-1");
    expect(events[1].text).toBe("结论：");
    expect(events[2].text).toBe("可以提取 [1]。");
    // 003 集成修复：refs 补 title（003 FR-001 引用条目展示政策标题；002 契约 v1.4）
    expect(events[3].refs).toEqual([
      expect.objectContaining({
        n: 1,
        policy_doc_no: "郑政〔2025〕14号",
        title: "郑州市住房公积金提取管理办法",
        clause: "第五条",
      }),
    ]);
    expect(events[4].latency_ms).toBeGreaterThanOrEqual(0);
  });

  test("超长输入（>200 字符）：拒绝，固定文案，不发起检索与生成", async () => {
    let retrieved = false;
    let generated = false;
    const deps = makeDeps({
      retrieve: async () => {
        retrieved = true;
        return [];
      },
      generate: async function* () {
        generated = true;
        yield "x";
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "问".repeat(201));
    expect(events.map((e) => e.type)).toEqual(["start", "error"]);
    expect(events[1].message).toBe("问题过长，请精简后重试");
    expect(retrieved).toBe(false);
    expect(generated).toBe(false);
  });

  test("空输入：请输入政策问题，不发起检索", async () => {
    let retrieved = false;
    const deps = makeDeps({
      retrieve: async () => {
        retrieved = true;
        return [];
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "   ");
    expect(events.map((e) => e.type)).toEqual(["start", "error"]);
    expect(events[1].message).toBe("请输入政策问题");
    expect(retrieved).toBe(false);
  });

  test("域外问题：start→delta（拒答文案）→done，无 citations", async () => {
    const deps = makeDeps({
      classify: () => ({ domain: "域外", domains: [], is_followup: false }),
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "深圳买房限购政策是什么");
    expect(events.map((e) => e.type)).toEqual(["start", "delta", "done"]);
    expect(events[1].text).toContain("本产品仅覆盖郑州公积金 / 医保 / 落户政策");
    expect(events.find((e) => e.type === "citations")).toBeUndefined();
  });

  test("无 session_id 时生成新会话 id（uuid 格式）", async () => {
    const svc = new QaService(makeDeps());
    const events = await collect(svc, "租房提取");
    const sid = events[0].session_id;
    expect(sid).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("阈值不足（最高分 < threshold）：发 disclaimer 事件（契约 §4 开头文案）", async () => {
    const deps = makeDeps({ retrieve: async () => [hit({ score: 0.3 })] });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const dis = events.find((e) => e.type === "disclaimer");
    expect(dis).toBeDefined();
    expect(dis.text).toContain("以下回答仅供参考，建议以官方最新文件为准");
    // 契约 §4：后接官方查询引导
    expect(dis.text).toContain("官方渠道查询");
    // 阈值不足不生成
    expect(events.find((e) => e.type === "delta")).toBeUndefined();
  });

  test("阈值可配置：调高后中分样例也触发；调低后低分样例不触发（T012）", async () => {
    // threshold=0.9：0.8 分也触发
    const high = new QaService(makeDeps({ threshold: 0.9 }));
    const eventsHigh = await collect(high, "租房提取");
    expect(eventsHigh.find((e) => e.type === "disclaimer")).toBeDefined();
    expect(eventsHigh.find((e) => e.type === "delta")).toBeUndefined();

    // threshold=0.1：0.3 分不触发，正常生成
    const low = new QaService(
      makeDeps({
        threshold: 0.1,
        retrieve: async () => [hit({ score: 0.3 })],
      }),
    );
    const eventsLow = await collect(low, "租房提取");
    expect(eventsLow.find((e) => e.type === "disclaimer")).toBeUndefined();
    expect(eventsLow.find((e) => e.type === "delta")).toBeDefined();
  });

  test("检索条目 needs_disclaimer：发 disclaimer 事件（001 契约 §3）", async () => {
    const deps = makeDeps({ retrieve: async () => [hit({ needs_disclaimer: true })] });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const dis = events.find((e) => e.type === "disclaimer");
    expect(dis).toBeDefined();
    expect(dis.text).toContain("该文件时效状态未确认，以官方最新文件为准");
  });

  test("生成上下文携带检索材料（标题+条款+原文片段）", async () => {
    let captured = "";
    const deps = makeDeps({
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "x";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料");
    expect(captured).toContain("租房提取公积金需要什么材料");
    expect(captured).toContain("郑政〔2025〕14号");
    expect(captured).toContain("第五条");
    expect(captured).toContain("租房提取公积金的，应当提供");
  });

  test("生成输出无引用标记：发 disclaimer 异常标注（T008）", async () => {
    const deps = makeDeps({
      generate: async function* () {
        yield "答案没有引用标记。";
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const dis = events.filter((e) => e.type === "disclaimer");
    expect(dis.length).toBe(1);
    expect(dis[0].text).toContain("引用标记");
  });

  test("生成输出序号断裂 [1][3]：发 disclaimer 异常标注（T008）", async () => {
    const deps = makeDeps({
      generate: async function* () {
        yield "依据 [1] 与 [3]。";
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const dis = events.filter((e) => e.type === "disclaimer");
    expect(dis.length).toBe(1);
    expect(dis[0].text).toContain("序号不连续");
  });

  test("正常 [1] 标记：无引用异常 disclaimer", async () => {
    const deps = makeDeps({
      generate: async function* () {
        yield "结论：可以提取 [1]。";
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const dis = events.filter((e) => e.type === "disclaimer");
    expect(dis).toHaveLength(0);
  });

  test("生成上下文固化 R7：金额/比例/额度数据必须来自原文并带引用不得推算（T014）", async () => {
    let captured = "";
    const deps = makeDeps({
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "起付线八百元 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "住院报销起付线是多少");
    expect(captured).toContain("金额/比例/额度数据必须来自原文并带引用");
    expect(captured).toContain("不得推算");
  });

  test("评测修复：生成上下文要求非现行有效文件先声明失效（陷阱题拦截，2026-11-10）", async () => {
    let captured = "";
    const deps = makeDeps({
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "该文件已废止 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "2002年通知还执行吗");
    expect(captured).toContain("已废止");
    expect(captured).toContain("先声明");
    expect(captured).toContain("禁止给出");
  });

  test("评测修复：生成上下文对废止文件追加显式失效指令（2026-11-10）", async () => {
    let captured = "";
    const deps = makeDeps({
      retrieve: async () => [
        hit({
          status: "已废止",
          doc_no: "郑政〔2002〕15号",
          supersedes: { doc_no: "郑政〔2025〕14号", title: "提取管理办法" },
        }),
      ],
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "该文件已废止 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "2002年通知还执行吗");
    expect(captured).toContain("仅可用于告知");
    expect(captured).toContain("不得作为现行政策依据");
  });

  test("评测修复：已废止文件不输出正文摘录，仅状态+替代文件（2026-11-11）", async () => {
    let captured = "";
    const deps = makeDeps({
      retrieve: async () => [
        hit({
          status: "已废止",
          doc_no: "郑政〔2002〕15号",
          excerpt: "旧条款：缴存比例为百分之十。",
          clause: "第三条",
          supersedes: { doc_no: "郑政〔2025〕14号", title: "提取管理办法" },
        }),
      ],
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "该文件已废止 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "2002年通知还执行吗");
    expect(captured).not.toContain("旧条款");
    expect(captured).toContain("现行版本：郑政〔2025〕14号");
    expect(captured).toContain("不得作为现行政策依据");
  });

  test("评测修复：已修订文件显示已被替代并附现行版本（2026-11-11）", async () => {
    let captured = "";
    const deps = makeDeps({
      retrieve: async () => [
        hit({
          status: "已修订",
          doc_no: "郑公积金〔2025〕11号",
          supersedes: { doc_no: "郑公积金〔2026〕18号", title: "调整2026年度缴存基数" },
        }),
      ],
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "已被替代 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "2025年基数还执行吗");
    expect(captured).toContain("已被替代");
    expect(captured).toContain("现行版本：郑公积金〔2026〕18号");
  });

  test("评测修复：生成上下文注入今天日期（年度政策时效判定，2026-11-11）", async () => {
    let captured = "";
    const deps = makeDeps({
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "已生效 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "2025年基数还执行吗");
    expect(captured).toContain("今天日期");
    expect(captured).toMatch(/20\d{2}-\d{2}-\d{2}/);
  });
});

// ---- T009 追问链（FR-004，AC-F1-04） ----

describe("qa-service 追问链", () => {
  test("追问时 classify 收到 hasHistory=true", async () => {
    const classified: boolean[] = [];
    const store = new SessionStore();
    const deps = makeDeps({
      sessionStore: store,
      classify: (q, opts) => {
        classified.push(opts.hasHistory);
        return { domain: "公积金", domains: ["公积金"], is_followup: false };
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s1"); // 第一问：无历史
    await collect(svc, "那离职后呢？", "s1"); // 第二问：有历史
    expect(classified).toEqual([false, true]);
  });

  test("追问时检索查询用「历史最后一问+当前问」增强（2026-11-20 用户裁决：裸追问检索得分低走阈值兜底）", async () => {
    const queries: string[] = [];
    const store = new SessionStore();
    const deps = makeDeps({
      sessionStore: store,
      classify: (q, opts) => ({
        domain: "公积金",
        domains: ["公积金"],
        is_followup: opts.hasHistory && q.includes("那"),
      }),
      retrieve: async (q) => {
        queries.push(q);
        return [hit()];
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s2");
    await collect(svc, "那离职后呢？", "s2");
    expect(queries).toHaveLength(2);
    expect(queries[0]).toBe("租房提取公积金需要什么材料");
    expect(queries[1]).toBe("租房提取公积金需要什么材料 那离职后呢？"); // 增强检索词
  });

  test("生成上下文含历史原文（原文拼接不做改写）", async () => {
    let captured = "";
    const store = new SessionStore();
    const deps = makeDeps({
      sessionStore: store,
      classify: (q, opts) => ({
        domain: "公积金",
        domains: ["公积金"],
        is_followup: opts.hasHistory && q.includes("那"),
      }),
      generate: async function* (userContent: string) {
        captured = userContent;
        yield "离职后可以提取 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s3");
    await collect(svc, "那离职后呢？", "s3");
    expect(captured).toContain("租房提取公积金需要什么材料");
    expect(captured).toContain("那离职后呢？");
  });

  test("无特征词新问题（有历史）→ 不带历史", async () => {
    const queries: string[] = [];
    const store = new SessionStore();
    const deps = makeDeps({
      sessionStore: store,
      classify: (q, opts) => ({
        domain: "公积金",
        domains: ["公积金"],
        is_followup: opts.hasHistory && q.includes("那"),
      }),
      retrieve: async (q) => {
        queries.push(q);
        return [hit()];
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s4");
    await collect(svc, "公积金贷款额度是多少", "s4"); // 全新问题
    expect(queries[1]).toBe("公积金贷款额度是多少"); // 不并历史
  });

  test("每轮问答写入会话（一问一答算一轮）", async () => {
    const store = new SessionStore();
    const deps = makeDeps({
      sessionStore: store,
      generate: async function* () {
        yield "答案 [1]。";
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s5");
    const h = store.history("s5");
    expect(h).toHaveLength(1);
    expect(h[0].question).toBe("租房提取公积金需要什么材料");
    expect(h[0].answer).toContain("答案 [1]");
  });
});

// ---- T010 追问边界四场景（FR-004 窗口规则，data-model.md） ----

describe("qa-service 追问边界", () => {
  function followupDeps(store: SessionStore, ctxLog: string[]) {
    return makeDeps({
      sessionStore: store,
      classify: (q, opts) => ({
        domain: "公积金",
        domains: ["公积金"],
        is_followup: opts.hasHistory && /那|这个|呢|还有/.test(q),
      }),
      generate: async function* (userContent: string) {
        ctxLog.push(userContent);
        yield "答 [1]。";
      },
    });
  }

  test("场景1 刷新清空：新 sessionId 含特征词 → hasHistory=false 不带历史", async () => {
    const store = new SessionStore();
    const ctxLog: string[] = [];
    const deps = followupDeps(store, ctxLog);
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s-a");
    // 刷新后新会话：同特征词问题（模拟用户新开页面重问）
    await collect(svc, "那怎么办理呢？", "s-b");
    expect(ctxLog[1]).not.toContain("租房提取公积金需要什么材料");
  });

  test("场景2 3 轮截断：5 轮后追问只带最近 3 轮", async () => {
    const store = new SessionStore();
    const ctxLog: string[] = [];
    const deps = followupDeps(store, ctxLog);
    const svc = new QaService(deps);
    const questions = ["问题一", "问题二", "问题三", "问题四", "问题五"];
    for (const q of questions) {
      await collect(svc, q, "s-c");
    }
    await collect(svc, "那第六问呢？", "s-c");
    const last = ctxLog[ctxLog.length - 1];
    expect(last).toContain("问题三");
    expect(last).toContain("问题四");
    expect(last).toContain("问题五");
    expect(last).not.toContain("问题一");
    expect(last).not.toContain("问题二");
  });

  test("场景3 指代不明：特征词追问 → 按最近话题并入历史（不强制澄清）", async () => {
    const store = new SessionStore();
    const ctxLog: string[] = [];
    const deps = followupDeps(store, ctxLog);
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s-d");
    await collect(svc, "这个怎么办理？", "s-d"); // 指代不明
    expect(ctxLog[1]).toContain("租房提取公积金需要什么材料");
  });

  test("场景4 新话题：无特征词新问题 → 不带历史", async () => {
    const store = new SessionStore();
    const ctxLog: string[] = [];
    const deps = followupDeps(store, ctxLog);
    const svc = new QaService(deps);
    await collect(svc, "租房提取公积金需要什么材料", "s-e");
    await collect(svc, "住院报销起付线是多少", "s-e"); // 全新话题
    expect(ctxLog[1]).not.toContain("租房提取公积金需要什么材料");
  });
});

// ---- T011 跨域分支与无结果（US3，FR-002/008） ----

describe("qa-service 跨域与无结果", () => {
  test("跨域问题：聚合根治——单次 citations + n 全局连续 + 第二段文本偏移（2026-11-07 裁决）", async () => {
    const retrieveCalls: string[] = [];
    const deps = makeDeps({
      classify: () => ({ domain: "跨域", domains: ["公积金", "医保"], is_followup: false }),
      retrieve: async (q, domain) => {
        retrieveCalls.push(domain);
        return [hit({ doc_no: `${domain}-文件号` })];
      },
      generate: async function* () {
        yield `答案 [1]。`;
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "提取公积金和医保报销可以同时办吗");

    expect(retrieveCalls).toEqual(["公积金", "医保"]);
    const types = events.map((e) => e.type);
    expect(types).toEqual([
      "start",
      "delta", // 公积金段：[1]
      "delta", // 医保段：[1]→偏移为 [2]
      "citations", // 聚合单次
      "done",
    ]);
    // 第二段 delta 文本已偏移
    expect((events[2] as { text: string }).text).toBe("答案 [2]。");
    // citations 单次 + n 全局连续（两域文件都在）
    const cites = events.filter((e) => e.type === "citations");
    expect(cites).toHaveLength(1);
    const refs = (cites[0] as { refs: { n: number; policy_doc_no: string }[] }).refs;
    expect(refs.map((r) => r.n)).toEqual([1, 2]);
    expect(refs.map((r) => r.policy_doc_no)).toEqual(["公积金-文件号", "医保-文件号"]);
  });

  test("跨域第二段偏移跨 chunk 边界：[1 与 ] 分块时不漏替换", async () => {
    const deps = makeDeps({
      classify: () => ({ domain: "跨域", domains: ["公积金", "医保"], is_followup: false }),
      retrieve: async (q, domain) => [hit({ doc_no: `${domain}-文件号` })],
      generate: async function* () {
        yield "答[1";
        yield "]完。";
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "提取公积金和医保报销可以同时办吗");
    const deltas = events.filter((e) => e.type === "delta").map((e) => (e as { text: string }).text);
    expect(deltas.join("")).toBe("答[1]完。答[2]完。");
  });

  test("单域检索传 domain 参数（域过滤基础，US3 AC 第 19 题）", async () => {
    const retrieveCalls: string[] = [];
    const deps = makeDeps({
      retrieve: async (q, domain) => {
        retrieveCalls.push(domain);
        return [hit()];
      },
    });
    const svc = new QaService(deps);
    await collect(svc, "提取公积金影响贷款额度吗");
    expect(retrieveCalls).toEqual(["公积金"]);
  });

  test("检索无结果：明示未收录 + 官方渠道引导（FR-008）", async () => {
    const deps = makeDeps({ retrieve: async () => [] });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const types = events.map((e) => e.type);
    expect(types).toEqual(["start", "delta", "done"]);
    expect((events[1] as { text: string }).text).toContain("未收录该问题相关文件");
    expect((events[1] as { text: string }).text).toContain("官方渠道");
    expect(events.find((e) => e.type === "citations")).toBeUndefined();
  });
});

// ---- T013 失败路径降级（US4，FR-009，001 契约 §4） ----

describe("qa-service 失败降级", () => {
  test("生成失败（首字节前）：start→degrade，无任何 delta，卡片 8 字段", async () => {
    const deps = makeDeps({
      generate: async function* () {
        throw new Error("主备全部失败");
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    expect(events.map((e) => e.type)).toEqual(["start", "degrade", "done"]);
    const deg = events[1] as { message: string; cards: Record<string, unknown>[] };
    expect(deg.message).toBe("服务暂时不可用，以下为检索到的相关政策文件（供参考）");
    expect(deg.cards).toHaveLength(1);
    expect(Object.keys(deg.cards[0]).sort()).toEqual([
      "doc_no", "publish_date", "repeal_date", "source_url", "status",
      "supersedes", "title", "validity_note",
    ]);
    expect(events.find((e) => e.type === "delta")).toBeUndefined();
  });

  test("生成中途失败（已发 delta）：发 error 事件（契约：degrade 与 delta 互斥）", async () => {
    const deps = makeDeps({
      generate: async function* () {
        yield "结论部分";
        throw new Error("连接中断");
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const types = events.map((e) => e.type);
    expect(types).toEqual(["start", "delta", "error", "done"]);
    expect((events[2] as { message: string }).message).toContain("中断");
    expect(events.find((e) => e.type === "degrade")).toBeUndefined();
  });

  test("正常流不触发 degrade/error", async () => {
    const deps = makeDeps();
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    expect(events.find((e) => e.type === "degrade")).toBeUndefined();
    expect(events.find((e) => e.type === "error")).toBeUndefined();
  });
});

// ---- 007 T002 temporal_guard 与 citations domains（契约 v1.6） ----

describe("qa-service 007 temporal_guard 与 domains", () => {
  test("命中已废止文件：temporal_guard 位于 citations 后 done 前，expired 形状完整", async () => {
    const deps = makeDeps({
      retrieve: async () => [
        hit(),
        hit({
          doc_no: "郑政办〔2021〕45号",
          title: "郑州住房公积金提取管理暂行规定",
          status: "已废止",
          repeal_date: "2023-12-31",
          supersedes: {
            doc_no: "郑公积金〔2023〕18号",
            title: "郑州住房公积金提取管理办法实施细则",
          },
        }),
      ],
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取公积金每月最高多少");
    const types = events.map((e) => e.type);
    expect(types.indexOf("temporal_guard")).toBeGreaterThan(types.indexOf("citations"));
    expect(types.indexOf("temporal_guard")).toBeLessThan(types.indexOf("done"));
    const tg = events.find((e) => e.type === "temporal_guard");
    expect(tg.expired).toEqual([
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
    ]);
  });

  test("已修订文件同样触发；repeal_date/supersedes 可为 null", async () => {
    const deps = makeDeps({
      retrieve: async () => [
        hit({ status: "已修订", repeal_date: null, supersedes: null }),
      ],
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "商转公现在还能办吗");
    const tg = events.find((e) => e.type === "temporal_guard");
    expect(tg.expired).toEqual([
      expect.objectContaining({
        status: "已修订",
        repeal_date: null,
        supersedes: null,
      }),
    ]);
  });

  test("全部现行文件：不发射 temporal_guard", async () => {
    const deps = makeDeps();
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    expect(events.find((e) => e.type === "temporal_guard")).toBeUndefined();
  });

  test("citations 含 domains：单域单元素", async () => {
    const svc = new QaService(makeDeps());
    const events = await collect(svc, "租房提取");
    const cit = events.find((e) => e.type === "citations");
    expect(cit.domains).toEqual(["公积金"]);
  });

  test("跨域问题：domains 多值", async () => {
    const deps = makeDeps({
      classify: () => ({ domain: "跨域", domains: ["公积金", "医保"], is_followup: false }),
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "提取公积金和医保报销可以同时办吗");
    const cit = events.find((e) => e.type === "citations");
    expect(cit.domains).toEqual(["公积金", "医保"]);
  });

  test("降级流不发射 temporal_guard", async () => {
    const deps = makeDeps({
      generate: async function* () {
        throw new Error("主备全部失败");
      },
    });
    const svc = new QaService(deps);
    const events = await collect(svc, "租房提取");
    const types = events.map((e) => e.type);
    expect(types).toEqual(["start", "degrade", "done"]);
    expect(events.find((e) => e.type === "temporal_guard")).toBeUndefined();
  });
});
