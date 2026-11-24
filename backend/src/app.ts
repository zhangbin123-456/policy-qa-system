import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import type { Pool } from "pg";
import { policyValidityRoutes } from "./routes/policy-validity";
import { qaRoutes } from "./routes/qa";
import { policiesRoutes } from "./routes/policies";
import { classify } from "./services/query-classifier";
import { SessionStore } from "./services/session-store";
import {
  LlmGateway,
  type ProviderConfig,
} from "./services/llm-gateway";
import {
  QaService,
  QA_SYSTEM_PROMPT,
  type RetrieverResult,
} from "./services/qa-service";

/** 组装应用（测试注入 pool；index.ts 注入真实连接）
 * 横切：CORS（F1 前端跨域）+ 请求日志（m2） */
export interface AppOptions {
  /** 测试注入：qa 生成网关（默认从 env 组装主备） */
  qaGateway?: LlmGateway;
  /** 测试注入：qa 检索（默认 HTTP 调 rag 检索服务） */
  qaRetrieve?: (question: string, domain: string) => Promise<RetrieverResult[]>;
  /** 测试注入：相关性阈值（默认 0.43；2026-11-08 用户裁决 S3/S4 标定） */
  qaThreshold?: number;
  /** rag 检索服务地址（默认 http://127.0.0.1:8100） */
  ragUrl?: string;
}

/** QA_THRESHOLD 解析（审查 M-6：NaN/空串会使阈值兜底恒失效；"0"=合法禁用值） */
export function parseThreshold(v: string | undefined): number {
  if (!v) return 0.43;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0.43;
}

const ACCOUNT_KEYS: Record<string, string> = {
  deepseek: "DEEPSEEK_API_KEY",
  zhipu: "ZHIPU_API_KEY",
  dashscope: "DASHSCOPE_API_KEY",
  siliconflow: "SILICONFLOW_API_KEY",
};

/** 解析 "账户:模型:base_url" 配置（URL 含冒号，只劈前两个分隔符——回归测试覆盖） */
export function parseProviderSpec(
  spec: string,
  apiKey: string,
): ProviderConfig | null {
  const i1 = spec.indexOf(":");
  const i2 = spec.indexOf(":", i1 + 1);
  if (i1 <= 0 || i2 <= i1) return null;
  const account = spec.slice(0, i1);
  const model = spec.slice(i1 + 1, i2);
  const baseUrl = spec.slice(i2 + 1);
  if (!account || !model || !baseUrl || !apiKey) return null;
  return { name: model, model, baseUrl, apiKey };
}

function buildGatewayFromEnv(): LlmGateway {
  const providers: ProviderConfig[] = [];
  for (const envName of ["LLM_PRIMARY", "LLM_BACKUP_1", "LLM_BACKUP_2"]) {
    const spec = process.env[envName] ?? "";
    const account = spec.slice(0, spec.indexOf(":"));
    const provider = parseProviderSpec(
      spec,
      process.env[ACCOUNT_KEYS[account] ?? ""] ?? "",
    );
    if (provider) providers.push(provider);
  }
  return new LlmGateway({ providers, systemPrompt: QA_SYSTEM_PROMPT });
}

function httpRetrieve(ragUrl: string) {
  return async (question: string, domain: string): Promise<RetrieverResult[]> => {
    const res = await fetch(`${ragUrl}/retrieve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // include_unconfirmed：召回未确认文件并附 needs_disclaimer（宪法 II：
      // 被召回时 MUST 提示以官方最新文件为准；qa-service 已消费该标注）
      body: JSON.stringify({
        question,
        top_k: 5,
        domain,
        include_unconfirmed: true,
      }),
      signal: AbortSignal.timeout(8000), // 韧性：检索服务 8s 超时（审查类别①）
    });
    if (!res.ok) {
      throw new Error(`检索服务 HTTP ${res.status}`);
    }
    const data = (await res.json()) as { hits?: RetrieverResult[] };
    return data.hits ?? [];
  };
}

export function createApp(pool: Pool, opts: AppOptions = {}): Hono {
  const app = new Hono();
  app.use("*", cors());
  app.use("*", logger());
  app.route("/", policyValidityRoutes(pool));
  app.route("/", policiesRoutes(pool));

  const gateway = opts.qaGateway ?? buildGatewayFromEnv();
  // 008 T008：容器内以服务名访问 rag（默认 127.0.0.1:8100 保持本机开发语义）；
  // 尾斜杠剥除：RAG_URL 带尾斜杠会拼出 //retrieve（code-review 2026-11-24）
  const ragUrl = (
    opts.ragUrl ?? process.env.RAG_URL ?? "http://127.0.0.1:8100"
  ).replace(/\/+$/, "");
  const retrieve = opts.qaRetrieve ?? httpRetrieve(ragUrl);
  const qa = new QaService({
    classify,
    retrieve,
    // 断连取消链必须透传到上游 LLM 请求（审查 I-1：曾在此丢弃 signal）
    generate: (userContent, signal) =>
      gateway.generateStream(userContent, signal),
    sessionStore: new SessionStore(), // 内存态游客会话（FR-004，进程级单例）
    // FR-007：初始 0.5，评测集标定后调整（T012）；QA_THRESHOLD env 便于 dev 验证
    threshold: opts.qaThreshold ?? parseThreshold(process.env.QA_THRESHOLD),
    // 008 裁决 4：零通道=密钥缺配 → error 缺配提示（装配点，勿丢）
    hasProviders: () => gateway.providerCount > 0,
  });
  app.route("/", qaRoutes(qa));

  // 008 T007：/health 就绪探测（契约 health.md：统一路径、DB SELECT 1、
  // 依赖不可达即不健康 → 503）。连接池自身 3s 超时快速失败（index.ts）。
  app.get("/health", async (c) => {
    try {
      await pool.query("SELECT 1");
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  return app;
}
