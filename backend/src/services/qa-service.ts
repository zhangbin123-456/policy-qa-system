/**
 * qa-service：问答编排主链路（FR-001/003/005/006/007）。
 *
 * 流程：输入校验（1-200 字符）→ 领域判定 → 检索（消费 001 filtered_search +
 * hybrid_rerank，经 rag 检索服务）→ 相关性阈值（默认 0.5 可配置）→ 流式生成 →
 * 事件组装（contracts/qa-answer-contract.md §2 事件序列）。
 *
 * 追问链（T009）、跨域分支（T011）、阈值兜底细化（T012）、降级卡片（T013）
 * 在后续 task 增量接入。
 */
import { classify } from "./query-classifier";
import {
  checkCitations,
  CITATION_GUARD_MESSAGES,
} from "./citation-guard";
import type { SessionStore } from "./session-store";

/** 检索条目（rag 检索服务返回：001 过滤结果 + 条款片段 + 卡片字段） */
export interface RetrieverResult {
  doc_no: string;
  title: string;
  status: string;
  score: number;
  clause: string | null;
  excerpt: string | null;
  source_url: string;
  needs_disclaimer: boolean;
  // PolicyValidityCard 字段（001 契约 §1，degrade 卡片组装用）
  publish_date: string | null;
  repeal_date: string | null;
  validity_note: string | null;
  supersedes: { doc_no: string; title: string } | null;
  /** 002 契约 v1.5（2026-11-12）：CitationEntry 元信息行（发文机关，rag 检索返回） */
  issuing_org: string | null;
}

export interface CitationRef {
  n: number;
  policy_doc_no: string;
  /** 003 集成修复（002 契约 v1.4）：政策标题——003 FR-001 条目展示必填 */
  title: string;
  clause: string | null;
  excerpt: string | null;
  validity_status: string;
  source_url: string;
  /** 002 契约 v1.5（2026-11-12）：CitationEntry 元信息行（发文机关 + 施行日期） */
  issuing_org: string | null;
  publish_date: string | null;
}

/** 007 契约 v1.6：temporal_guard 载荷条目——进生成上下文的废止/已修订文件
 *  （clarify Q1；字段全部来自检索结果真实数据，MUST NOT 推算） */
export interface TemporalGuardEntry {
  doc_no: string;
  title: string;
  status: string;
  repeal_date: string | null;
  supersedes: { doc_no: string; title: string } | null;
}

export type QaEvent =
  | { type: "start"; session_id: string }
  | { type: "delta"; text: string }
  | { type: "citations"; refs: CitationRef[]; domains: string[] }
  | { type: "temporal_guard"; expired: TemporalGuardEntry[] }
  | { type: "disclaimer"; text: string }
  | { type: "done"; latency_ms: number }
  | { type: "degrade"; message: string; cards: PolicyValidityCard[] }
  | { type: "error"; message: string };

/** 001 契约 §1 PolicyValidityCard（degrade 卡片形状） */
export interface PolicyValidityCard {
  doc_no: string;
  title: string;
  status: string;
  publish_date: string | null;
  repeal_date: string | null;
  validity_note: string | null;
  supersedes: { doc_no: string; title: string } | null;
  source_url: string;
}

/** 001 契约 §4 降级固定文案（与 rag/retrieve/degrade.py DEGRADE_MESSAGE 一致） */
export const DEGRADE_MESSAGE =
  "服务暂时不可用，以下为检索到的相关政策文件（供参考）";

/** 检索条目 → PolicyValidityCard（001 契约 §1 形状） */
function toValidityCards(hits: RetrieverResult[]): PolicyValidityCard[] {
  return hits.map((h) => ({
    doc_no: h.doc_no,
    title: h.title,
    status: h.status,
    publish_date: h.publish_date,
    repeal_date: h.repeal_date,
    validity_note: h.validity_note,
    supersedes: h.supersedes,
    source_url: h.source_url,
  }));
}

export interface QaDeps {
  classify: typeof classify;
  /** 检索（生产 = HTTP 调 rag 检索服务；测试注入 fake）；domain 域过滤（FR-002） */
  retrieve: (question: string, domain: string) => Promise<RetrieverResult[]>;
  /** 流式生成（生产 = LlmGateway.generateStream；测试注入 fake）；
   * signal：客户端断连时取消上游 LLM 请求 */
  generate: (
    userContent: string,
    signal?: AbortSignal,
  ) => AsyncGenerator<string>;
  /** 游客会话（FR-004 追问链窗口；生产 = SessionStore 单例） */
  sessionStore: SessionStore;
  /** 相关性阈值（FR-007，初始 0.5 可配置） */
  threshold?: number;
  /** 模型通道是否可用（008 裁决 4：零通道=密钥缺配 → error 缺配提示而非降级卡） */
  hasProviders?: () => boolean;
}

/** 契约 §1 / quickstart §7 固定文案 */
export const ERROR_TOO_LONG = "问题过长，请精简后重试";
export const ERROR_EMPTY = "请输入政策问题";

/** 008 裁决 4（2026-11-24）：模型密钥缺配的明确提示（与降级卡区分——
 * 降级卡=临时故障语义；缺配=配置问题，修复前不可用，必须明示） */
export const CONFIG_MISSING_MESSAGE =
  "问答服务配置缺失（模型密钥未配置），暂无法生成回答，请检查部署配置后重试，" +
  "或通过官方渠道查询：郑州住房公积金管理中心（gjj.zhengzhou.gov.cn）、" +
  "郑州市医疗保障局（ylbz.zhengzhou.gov.cn）、" +
  "郑州市公安局户政（gaj.zhengzhou.gov.cn）。";

/** 契约 §5 域外拒答（官方渠道按三域入口列出） */
export const REJECT_TEXT =
  "本产品仅覆盖郑州公积金 / 医保 / 落户政策，建议通过官方渠道查询：" +
  "郑州住房公积金管理中心（gjj.zhengzhou.gov.cn）、" +
  "郑州市医疗保障局（ylbz.zhengzhou.gov.cn）、" +
  "郑州市公安局户政（gaj.zhengzhou.gov.cn）。";

/** FR-008 检索无结果固定文案 */
export const NOT_FOUND_TEXT =
  "未收录该问题相关文件，建议通过官方渠道查询：" +
  "郑州住房公积金管理中心（gjj.zhengzhou.gov.cn）、" +
  "郑州市医疗保障局（ylbz.zhengzhou.gov.cn）、" +
  "郑州市公安局户政（gaj.zhengzhou.gov.cn）。";

/** 契约 §4 无把握兜底：固定开头 + 官方查询引导 */
export const DISCLAIMER_PREFIX =
  "以下回答仅供参考，建议以官方最新文件为准。" +
  "可通过官方渠道查询：郑州住房公积金管理中心（gjj.zhengzhou.gov.cn）、" +
  "郑州市医疗保障局（ylbz.zhengzhou.gov.cn）、" +
  "郑州市公安局户政（gaj.zhengzhou.gov.cn）。";

/** 001 契约 §3 未确认条目提示 */
export const DISCLAIMER_UNCONFIRMED =
  "该文件时效状态未确认，以官方最新文件为准";

/**
 * 生成网关稳定 system 前缀（缓存命中红利，plan.md R6）：
 * 逐字节一致——2026-11-05 增第 5 条（R2 层级指令，审查 I-4）时已评估
 * 缓存失效成本（主通道 qwen-plus，dashscope 侧缓存同样受益于前缀稳定）。
 */
export const QA_SYSTEM_PROMPT =
  "你是郑州政策问答助手。回答必须：1. 结论先行、分点陈述；" +
  "2. 每条关键断言带引用标记 [n]（n 为参考文件编号）；" +
  "3. 金额/比例/额度数据必须来自原文并带引用，不得推算；" +
  "4. 信息不足时明示不确定并引导官方渠道；" +
  "5. 同一问题同时存在国家版与郑州版政策时，优先引用郑州版并注明层级差异；" +
  "6. 参考文件标注\"已废止/已被替代\"时，必须先声明其失效状态，" +
  "不得将其作为现行政策依据；引用原文未给出具体数值时，" +
  "禁止在答案中给出任何金额/比例/时限数字；" +
  "7. 每个数字必须来自你实际标注 [n] 引用的文件原文，" +
  "若数字出自其他文件则必须改引该文件的编号。";

const DEFAULT_THRESHOLD = 0.43; // 2026-11-08 用户裁决：S3/S4 真实数据标定值（原 0.5）
const MAX_QUESTION_CHARS = 200;

/** 生成上下文：问题 + 编号检索材料 + 指令（引用标记 + 表格数据 R7）
 * 追问时 historyText 前置（FR-004：原文拼接不做改写） */
function buildUserContent(
  question: string,
  hits: RetrieverResult[],
  historyText: string | null = null,
): string {
  const refs = hits
    .map((h, i) => {
      const parts = [`[${i + 1}] ${h.doc_no}《${h.title}》`];
      const expired = h.status === "已废止" || h.status === "已修订";
      if (expired) {
        const label = h.status === "已修订" ? "已被替代" : "已废止";
        parts.push(`时效状态：${label}（仅可用于告知失效/被替代，不得作为现行政策依据）`);
        if (h.supersedes) parts.push(`现行版本：${h.supersedes.doc_no}《${h.supersedes.title}》`);
      } else {
        if (h.clause) parts.push(`${h.clause}`);
        if (h.excerpt) parts.push(`原文：${h.excerpt}`);
        if (h.status !== "现行有效") parts.push(`时效状态：${h.status}`);
      }
      return parts.join(" ");
    })
    .join("\n");
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return [
    `【今天日期】${today}（判断年度政策是否已生效时以该日期为准）`,
    ...(historyText ? [`【对话历史】\n${historyText}`] : []),
    `【问题】${question}`,
    "【参考政策文件】",
    refs,
    "【要求】结论先行、分点陈述；每条关键断言必须带引用标记 [n]（n 为文件编号）；" +
      "金额/比例/额度数据必须来自原文并带引用，不得推算；" +
      "每个数字必须来自你实际标注 [n] 引用的文件原文，若数字出自其他文件则改引该文件；" +
      "引用文件标注\"已废止\"或\"已被替代\"的，必须先声明该文件已失效或已被替代，" +
      "不得作为现行政策依据；引用原文未给出具体数值时，禁止给出金额/比例/时限数字。",
  ].join("\n");
}

/**
 * 引用编号偏移流（2026-11-07 裁决：跨域聚合根治）。
 *
 * 跨域第二段生成时 prompt 保持局部编号（[1..k]），输出流经本变换器把
 * [n]→[n+offset]，使答案文本全局连续。跨 chunk 边界（"[1" 与 "]" 分属
 * 两 chunk）用尾部缓冲处理，不残留半截标记。
 */
export async function* offsetCitationMarks(
  gen: AsyncGenerator<string>,
  offset: number,
): AsyncGenerator<string> {
  if (offset === 0) {
    yield* gen;
    return;
  }
  let pending = "";
  for await (const chunk of gen) {
    const text = pending + chunk;
    const replaced = text.replace(/\[(\d+)\]/g, (_, n) => `[${Number(n) + offset}]`);
    const tail = replaced.match(/\[\d*$/);
    if (tail) {
      pending = tail[0];
      yield replaced.slice(0, -pending.length);
    } else {
      pending = "";
      yield replaced;
    }
  }
  if (pending) yield pending;
}

/** 历史原文拼接（一问一答成对） */
function historyText(turns: { question: string; answer: string }[]): string {
  return turns
    .map((t) => `用户：${t.question}\n助手：${t.answer}`)
    .join("\n");
}

export class QaService {
  constructor(private deps: QaDeps) {
    this.deps.hasProviders = deps.hasProviders ?? (() => true);
  }

  async *ask(
    question: string,
    sessionId: string | null,
    signal?: AbortSignal,
  ): AsyncGenerator<QaEvent> {
    const started = Date.now();
    const sid = sessionId ?? crypto.randomUUID();
    yield { type: "start", session_id: sid };

    // 1) 输入校验（FR-001）
    const q = question.trim();
    if (!q) {
      yield { type: "error", message: ERROR_EMPTY };
      return;
    }
    if (q.length > MAX_QUESTION_CHARS) {
      yield { type: "error", message: ERROR_TOO_LONG };
      return;
    }

    // 2) 领域判定 + 追问判定（FR-002/004：特征词 && 会话有历史）
    const turns = this.deps.sessionStore.history(sid);
    const cls = this.deps.classify(q, { hasHistory: turns.length > 0 });
    if (cls.domain === "域外") {
      yield { type: "delta", text: REJECT_TEXT };
      yield { type: "done", latency_ms: Date.now() - started };
      return;
    }
    const isFollowup = cls.is_followup && turns.length > 0;
    const ctx = isFollowup ? historyText(turns) : null;
    // 2026-11-20 用户裁决：追问检索词用「历史最后一问 + 当前问」增强——
    // 裸追问（省略主语短句）向量检索得分低，会误走阈值兜底（真栈实测 0.366 < 0.43）
    const retrieveQ =
      isFollowup ? `${turns[turns.length - 1].question} ${q}` : q;

    // 3) 检索 + 生成（单域一段；跨域按域分别回答、各自注明依据，FR-002）
    // 2026-11-07 裁决：跨域聚合根治——citations 单次 + n 全局连续 +
    // 第二段文本偏移编号（offsetCitationMarks）
    const domains =
      cls.domains.length >= 2 ? cls.domains : [cls.domain];
    const answers: string[] = [];
    const allHits: RetrieverResult[] = [];
    for (const domain of domains) {
      const gen = this.answerDomain(q, domain, ctx, signal, allHits.length, retrieveQ);
      for (;;) {
        const r = await gen.next();
        if (r.done) {
          if (r.value) {
            answers.push(r.value.fullText);
            allHits.push(...r.value.hits);
          }
          break;
        }
        yield r.value;
      }
    }

    // 4) citations 聚合单次（跨域 n 全局连续；单域等价原行为）
    // 007 契约 v1.6：domains=该轮业务域（前端按域官方入口，research R2）
    if (allHits.length > 0) {
      yield {
        type: "citations",
        refs: allHits.map((h, i) => ({
          n: i + 1,
          policy_doc_no: h.doc_no,
          title: h.title,
          clause: h.clause,
          excerpt: h.excerpt,
          validity_status: h.status,
          source_url: h.source_url,
          issuing_org: h.issuing_org,
          publish_date: h.publish_date,
        })),
        domains: cls.domains,
      };
      const guard = checkCitations(answers.join("\n"));
      if (!guard.ok) {
        yield {
          type: "disclaimer",
          text: CITATION_GUARD_MESSAGES[guard.reason ?? "no_citations"],
        };
      }
      if (allHits.some((h) => h.needs_disclaimer)) {
        yield { type: "disclaimer", text: DISCLAIMER_UNCONFIRMED };
      }
    }

    // 4b) 007 契约 v1.6：temporal_guard——进生成上下文的废止/已修订文件
    // （clarify Q1 触发范围；expired 非空才发射，位于 citations 后 done 前）
    const expired: TemporalGuardEntry[] = allHits
      .filter((h) => h.status === "已废止" || h.status === "已修订")
      .map((h) => ({
        doc_no: h.doc_no,
        title: h.title,
        status: h.status,
        repeal_date: h.repeal_date,
        supersedes: h.supersedes,
      }));
    if (expired.length > 0) {
      yield { type: "temporal_guard", expired };
    }

    // 5) 会话写入（FR-004：一问一答算一轮；跨域答案拼接为一轮）
    if (answers.length > 0) {
      this.deps.sessionStore.append(sid, {
        question: q,
        answer: answers.join("\n"),
      });
    }

    yield { type: "done", latency_ms: Date.now() - started };
  }

  /**
   * 单域完整流程：检索 → 阈值/无结果分支 → 流式生成（delta 经编号偏移）。
   * 返回 { fullText, hits }（citations 由 ask() 聚合统一发）。
   */
  private async *answerDomain(
    q: string,
    domain: string,
    ctx: string | null,
    signal?: AbortSignal,
    refOffset = 0,
    retrieveQ?: string,
  ): AsyncGenerator<QaEvent, { fullText: string; hits: RetrieverResult[] }> {
    // 008 裁决 4：模型密钥缺配（零通道）→ error 缺配提示。
    // 必须在检索之前：全密钥缺失时 rag embedding 同样失败，若先检索会拿到
    // 误导性的「检索服务不可用」（code-review 2026-11-24 实测路径）。
    if (!this.deps.hasProviders()) {
      yield { type: "error", message: CONFIG_MISSING_MESSAGE };
      return { fullText: "", hits: [] };
    }

    // 检索（FR-005 消费 001 + hybrid_rerank；domain 域过滤防跨域混用文件）
    // 检索失败必须走契约 error 事件（审查 I-2：曾裸抛导致 SSE 断流）
    let hits: RetrieverResult[];
    try {
      hits = await this.deps.retrieve(retrieveQ ?? q, domain);
    } catch (e) {
      yield {
        type: "error",
        message: `检索服务不可用，请稍后重试（${e instanceof Error ? e.message : String(e)}）`,
      };
      return { fullText: "", hits: [] };
    }

    // 检索无结果（FR-008）：明示未收录 + 官方渠道引导，不发生成
    if (hits.length === 0) {
      yield { type: "delta", text: NOT_FOUND_TEXT };
      return { fullText: "", hits: [] };
    }

    // 相关性阈值（FR-007，初始 0.5；T012 细化兜底引导）
    const threshold = this.deps.threshold ?? DEFAULT_THRESHOLD;
    const topScore = Math.max(...hits.map((h) => h.score));
    if (topScore < threshold) {
      yield { type: "disclaimer", text: DISCLAIMER_PREFIX };
      return { fullText: "", hits: [] };
    }

    // 流式生成（FR-001/011）+ 引用标记校验（T008：全文收集后标注）
    // signal 检查：断连时中止流（真实网关靠 fetch abort 抛错，这里双保险）
    const gen = offsetCitationMarks(
      this.deps.generate(buildUserContent(q, hits, ctx), signal),
      refOffset,
    );
    let fullText = "";
    let emitted = false;
    try {
      for await (const chunk of gen) {
        if (signal?.aborted) {
          throw new Error("流已中断");
        }
        fullText += chunk;
        yield { type: "delta", text: chunk };
        emitted = true;
      }
    } catch (e) {
      if (!emitted) {
        // 契约：降级流 MUST 只出现 start → degrade，无任何 delta（FR-009）
        yield {
          type: "degrade",
          message: DEGRADE_MESSAGE,
          cards: toValidityCards(hits),
        };
        return { fullText: "", hits: [] };
      }
      // 已发 delta 后失败：degrade 与 delta 互斥（契约 §2）→ error 事件
      yield {
        type: "error",
        message: `生成中断，请重试（${e instanceof Error ? e.message : String(e)}）`,
      };
      return { fullText: "", hits: [] };
    }
    return { fullText, hits };
  }
}
