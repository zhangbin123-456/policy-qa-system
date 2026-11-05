/**
 * routes/qa：POST /qa SSE 流式接口（FR-001/009，契约 §2）。
 *
 * 事件序列由 qa-service 编排；本层只负责 SSE 传输与断连终止
 * （课程 agent-gateway stream.ts 同款纪律：abort 即停，不再产出）。
 */
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { QaService } from "../services/qa-service";

export function qaRoutes(service: QaService): Hono {
  const app = new Hono();

  app.post("/qa", async (c) => {
    let body: { question?: unknown; session_id?: unknown } = {};
    try {
      body = (await c.req.json()) ?? {}; // 审查 M-2：字面 null body 防 TypeError
    } catch {
      // 非 JSON body：按空输入走校验
    }
    const question = typeof body.question === "string" ? body.question : "";
    const sessionId =
      typeof body.session_id === "string" ? body.session_id : null;

    return streamSSE(c, async (stream) => {
      // 断连 → abort signal 传播到上游 LLM 请求（取消生成，省成本）
      const ctrl = new AbortController();
      stream.onAbort(() => ctrl.abort());
      for await (const ev of service.ask(question, sessionId, ctrl.signal)) {
        if (stream.aborted) return; // 断连即停（课程 stream.ts 同款）
        await stream.writeSSE({ data: JSON.stringify(ev) });
      }
    });
  });

  return app;
}
