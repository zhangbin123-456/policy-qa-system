import { describe, expect, test } from "bun:test";
import { QaService, type QaDeps, type RetrieverResult } from "../src/services/qa-service";
import type { Turn } from "../src/services/session-store";

// T006 验证（FR-001/003/005/006/007）：
// 单轮事件序列 start→delta*→citations→done；超长输入固定错误文案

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
    expect(events[3].refs).toEqual([
      expect.objectContaining({ n: 1, policy_doc_no: "郑政〔2025〕14号", clause: "第五条" }),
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
    // 阈值不足不生成
    expect(events.find((e) => e.type === "delta")).toBeUndefined();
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
});
