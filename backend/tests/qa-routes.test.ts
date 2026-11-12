import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { qaRoutes } from "../src/routes/qa";
import { QaService, type QaDeps, type RetrieverResult } from "../src/services/qa-service";
import { SessionStore } from "../src/services/session-store";

// T007 验证（FR-001/009，契约 §2）：SSE 完整事件序列；断连后流正确终止

function hit(): RetrieverResult {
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
  };
}

function makeService(deps: Partial<QaDeps> = {}): QaService {
  return new QaService({
    classify: () => ({ domain: "公积金", domains: ["公积金"], is_followup: false }),
    retrieve: async () => [hit()],
    generate: async function* () {
      yield "结论";
      yield "内容 [1]";
    },
    sessionStore: new SessionStore(),
    ...deps,
  });
}

function parseSse(text: string): { type: string }[] {
  return text
    .split("\n\n")
    .filter((block) => block.startsWith("data:"))
    .map((block) => JSON.parse(block.slice(5).trim()));
}

describe("POST /qa SSE 接口", () => {
  test("正常流：完整事件序列（start→delta*→citations→done）", async () => {
    const app = qaRoutes(makeService());
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取公积金需要什么材料", session_id: "s1" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const events = parseSse(await res.text());
    expect(events.map((e) => e.type)).toEqual(["start", "delta", "delta", "citations", "done"]);
    expect((events[0] as { session_id: string }).session_id).toBe("s1");
    expect((events[3] as { refs: unknown[] }).refs).toHaveLength(1);
  });

  test("超长输入：error 事件带固定文案", async () => {
    const app = qaRoutes(makeService());
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "问".repeat(201) }),
    });
    const events = parseSse(await res.text());
    expect(events.map((e) => e.type)).toEqual(["start", "error"]);
    expect((events[1] as { message: string }).message).toBe("问题过长，请精简后重试");
  });

  test("body 非 JSON / 缺 question：走空输入校验", async () => {
    const app = qaRoutes(makeService());
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not-json",
    });
    const events = parseSse(await res.text());
    expect(events[1].type).toBe("error");
    expect((events[1] as { message: string }).message).toBe("请输入政策问题");
  });

  test("断连后流终止：abort 信号传播到生成器，上游请求被取消", async () => {
    let interrupted = false;
    const service = makeService({
      generate: async function* (userContent, signal) {
        try {
          yield "第一块";
          // 模拟长流：每块产出点检查 abort（与真实 gateway fetch abort 语义一致）
          for (;;) {
            if (signal?.aborted) throw new Error("aborted");
            yield "x";
          }
        } finally {
          interrupted = true;
        }
      },
    });
    const app = qaRoutes(service);
    const res = await app.request("http://x/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "租房提取" }),
    });
    // 读一小段后断连（客户端 cancel → Hono stream.abort() → signal 传播）
    const reader = res.body!.getReader();
    await reader.read(); // 读到首个 SSE 事件
    await reader.cancel();
    // 等待微任务让生成器 finally 执行
    await Bun.sleep(50);
    expect(interrupted).toBe(true);
  });
});
