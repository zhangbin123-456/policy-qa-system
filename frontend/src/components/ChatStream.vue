<script setup lang="ts">
/**
 * ChatStream：自研流式对话组件（宪法 D8 特色组件自绘）。
 *
 * 三层容器（DESIGN.md §StreamingQAStream，常驻可见）：
 * - 结论先行块：bold card + 机构蓝左侧线（border-l-4 border-l-blue-700）
 *   流完成后由 CitationMarkdown 渲染结构化答案（003 T006 接入）
 * - 底部免责声明层：Slate-500 muted + 固定站点免责（DESIGN.md 原文）
 *
 * 打字机渲染：delta 按码点逐字显示（Array.from 防半字乱码），
 * 流结束后剩余字符继续走打字机（不做一次性 flush）。
 * 显示源切换由 typingActive 驱动（LEARNINGS：流结束 ≠ 打字机排空）。
 * 事件消费：契约 §2 全事件序列（start/delta/citations/disclaimer/done/degrade/error）。
 *
 * 003 集成（T006）：citations / answer-finalized / citation-locate / degrade-state
 * 事件向上抛出，由 QaPage 组装 CitationSidebar。
 */
import { computed, ref, onBeforeUnmount, onMounted } from "vue";
import CitationMarkdown from "./CitationMarkdown";
import { checkCitations, extractMarks, type CitationRef } from "../lib/citation-guard";
import { officialLinks, type OfficialLink } from "../config/official-links";
import { demoQuestions } from "../config/demo-questions";
import {
  injectionMode,
  isInjectionEnabled,
  stripCitationMarks,
} from "../lib/citation-inject";

/** 契约 §1a：?q= 入口参数——挂载后自动填入并提交（等价手输提交） */
const props = withDefaults(
  defineProps<{
  initialQuestion?: string;
  /** 审查 #12：degrade 等无侧栏场景为 false——历史答案 [n] 降级不可点 */
  interactive?: boolean;
  }>(),
  { interactive: true }, // Vue 对未传 Boolean prop 默认 false，必须显式默认 true
);

const emit = defineEmits<{
  /** citations 事件 refs（003 侧栏数据源；含注入变换） */
  citations: [refs: CitationRef[]];
  /** 流完成 + 打字机排空后的最终 { refs, answer_text, msg_index }
   *  msg_index=该轮 assistant 消息在 messages 中的索引（审查 #3 历史轮定位） */
  "answer-finalized": [
    payload: {
      refs: CitationRef[];
      answer_text: string;
      msg_index: number; // 审查 #3：历史轮定位用消息身份
      has_citations: boolean; // 审查 #4：拒答流不判缺引用
      aborted: boolean; // 审查 #2：error 中断轮只填 turns 快照
    },
  ];
  /** 答案 [n] 点击 → 侧栏定位（契约 §2；msg_index 区分多轮，审查 #3） */
  "citation-locate": [payload: { n: number; msg_index: number }];
  /** degrade 场景：侧栏不渲染（001 契约 §4 卡片自带条目） */
  "degrade-state": [degraded: boolean];
  /** 007 T006（FR-003）：会话轮数上抛（= user 消息数，含进行中）——副栏徽章 */
  "turn-count": [count: number];
  /** 007 T011（FR-010/012）：时效对比信息上抛（temporal_guard 事件 expired 数组；
   *  新一问/清空时上抛空数组——QaPage 对比卡联动） */
  "temporal-guard": [expired: { doc_no: string; title: string; status: string; repeal_date: string | null; supersedes: { doc_no: string; title: string } | null }[]];
}>();

interface PolicyValidityCard {
  doc_no: string;
  title: string;
  status: string;
  publish_date: string | null;
  repeal_date: string | null;
  validity_note: string | null;
  supersedes: { doc_no: string; title: string } | null;
  source_url: string;
}

interface Msg {
  role: "user" | "assistant";
  text: string;
  /** assistant 消息的引用快照（003 T007：citations 到达时绑定，多轮各答各用） */
  refs: CitationRef[];
  /** 006 T014：消息时间戳（创建时生成，设计图对话流同款展示） */
  ts: string;
  /** 007 T013：done 事件 latency_ms（服务端真实耗时）；error/degrade 轮为 null */
  latency_ms: number | null;
  /** 007 T013：本地反馈态（clarify Q2：选中态高亮，刷新即失，不上传不存储） */
  feedback: { helpful: boolean; inaccurate: boolean } | null;
  /** 007 T013：citations 事件 domains（官方入口按域映射，research R2/R3） */
  domains: string[];
}

/** 007 T013：域 → 官方机构映射（research R3：复用 official-links 实测链接，
 *  006 T004 已 curl 可达性核验） */
const DOMAIN_ORG: Record<string, OfficialLink> = {
  公积金: officialLinks[0],
  医保: officialLinks[1],
  落户: officialLinks[2],
};
/** 市政府门户（郑好办政务入口，次按钮固定） */
const GOV_PORTAL = officialLinks[3];

/** 007 T013：服务端真实耗时格式化（done 事件 latency_ms，research R5） */
function fmtLatency(ms: number): string {
  return `${(ms / 1000).toFixed(2)}s`;
}

/** 007 T013：本地反馈态切换（clarify Q2：不发起任何请求）；
 *  审核反馈 2026-11-16：有帮助/有出入互斥——点亮一个必须熄灭另一个 */
function toggleFeedback(idx: number, kind: "helpful" | "inaccurate"): void {
  const msg = messages.value[idx];
  if (!msg || msg.role !== "assistant") return;
  const fb = msg.feedback ?? { helpful: false, inaccurate: false };
  if (kind === "helpful") {
    fb.helpful = !fb.helpful;
    if (fb.helpful) fb.inaccurate = false; // 互斥：点亮有帮助则熄灭有出入
  } else {
    fb.inaccurate = !fb.inaccurate;
    if (fb.inaccurate) fb.helpful = false; // 互斥：点亮有出入则熄灭有帮助
  }
  msg.feedback = fb;
}

/** 007 T013：复制回复（剪贴板不可用时静默降级——本地反馈语义，不阻塞） */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // no-op
  }
}

const TICK_MS = 15;
const MAX_CHARS = 200;

/** 007 T014：猜你想问=首页热搜三题（demo-questions id 2/8/14，三域各一；
 *  预审表 R20 用户裁决） */
const QUICK_QUESTION_IDS = [2, 8, 14];
const quickQuestions = demoQuestions.filter((q) => QUICK_QUESTION_IDS.includes(q.id));

/** 007 T014：chip 点击填入输入框（不自动提交，设计图行为） */
function fillInput(q: string): void {
  input.value = q;
}

/** 006 T014：消息时间戳 HH:MM:SS（设计图对话流同款；本地时区） */
function nowHms(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
/** 四轮 #7：进行中的 SSE 请求控制器——卸载时中止（后端继续生成 = 付费白烧） */
let activeAbort: AbortController | null = null;
/** 内嵌声明固定文案（审核反馈 2026-11-16：对齐设计图完整表述——
 *  检索生成 + 非行政裁量声明 + 经办核验；机构泛化为「各行政机构」，
 *  设计图原文为公积金中心单域） */
const SITE_DISCLAIMER =
  "非官方声明：回答基于官方公开规范性文件检索生成，仅供参考，不作为行政裁量" +
  "法定要件。具体经办要求以各行政机构最新政策及窗口核验结果为准。";

const input = ref("");
const messages = ref<Msg[]>([]);
const refs = ref<CitationRef[]>([]);
const disclaimers = ref<string[]>([]);
const degrade = ref<{ message: string; cards: PolicyValidityCard[] } | null>(null);
const errorMsg = ref<string | null>(null);
const streaming = ref(false);
const sessionId = ref<string | null>(null); // 组件级=页面刷新即清（FR-004）

// ---- 坏引用注入开关（T001；仅 DEV，?inject_citation=out_of_bounds/no_marks） ----
const injectEnabled = computed(() => isInjectionEnabled(window.location.search));
// 审查 #4：本轮是否收到过 citations 事件（拒答/无结果流为 false，侧栏不判缺引用）
const citationsReceived = ref(false);
// 审查 #9：per-turn finalize 闩锁——已发射的轮不重复发射
let lastFinalizedIndex = -1;
const injectMode = computed(() => injectionMode(window.location.search));

// ---- 打字机（码点队列，防半字乱码） ----
const typingShown = ref("");
const typingActive = ref(false); // 打字机进行中（流结束后剩余 pending 仍逐字渲染）
const pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function syncLastText(): void {
  const last = messages.value[messages.value.length - 1];
  if (last && last.role === "assistant") last.text = typingShown.value;
}

/** 审查 M-4：新发送前把上一条剩余 pending 一次性并入（答案完整不丢）
 *  审查 #5：同时清掉已排期的打字机 timer——残留 tick 会对新一问的空消息
 *  走 else 分支发射空 finalize，冲掉侧栏 */
function finalizeTyping(): void {
  typingShown.value += pending.join("");
  pending.length = 0;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  syncLastText();
  typingActive.value = false;
  // 审查 #3：被打断轮也要 finalize（QaPage turns 快照依赖它；
  // 此时 send() 尚未置 streaming=true，maybeFinalize 门禁放行）
  maybeFinalize();
}

function scheduleTick(): void {
  timer = setTimeout(() => {
    const ch = pending.shift();
    if (ch !== undefined) {
      typingShown.value += ch;
      timer = null;
      if (pending.length > 0) {
        scheduleTick();
      } else {
        typingActive.value = false;
        syncLastText();
        maybeFinalize();
      }
    } else {
      timer = null;
      typingActive.value = false;
      syncLastText();
      maybeFinalize();
    }
  }, TICK_MS);
}

/** 审查 #2/#7/#9：finalize 发射门禁——流未结束（streaming）或打字机在跑或
 *  pending 未排空时不发（真实 LLM 分块流会中途反复排空，半截答案+空 refs 会
 *  触发假警示）；error 流不 finalize（缺引用 ≠ 生成中断）；done 后由 finally
    // 审查 #2：error 中断轮也发一次 aborted finalize——QaPage turns 快照需要它，
    // 点击该轮 [n] 才能切到该轮引用（aborted 载荷不更新侧栏显示）
    if (errorMsg.value && pending.length === 0 && !typingActive.value) {
      emitAnswerFinalized(true);
    }
 *  兜底保证恰好一次发射（打字机比流快的场景）。 */
/** 003（T006）：流完成 + 打字机排空 → 抛最终 { refs, answer_text, msg_index }
 *  审查 #10：纯透传——注入已在事件入口变换 SSE 流；
 *  msg_index=该轮 assistant 消息索引（审查 #3 历史轮定位） */
function emitAnswerFinalized(aborted = false): void {
  const last = messages.value[messages.value.length - 1];
  if (!last || last.role !== "assistant") return;
  const msgIndex = messages.value.length - 1;
  if (msgIndex === lastFinalizedIndex) return; // 审查 #9：per-turn 闩锁
  lastFinalizedIndex = msgIndex;
  emit("answer-finalized", {
    refs: refs.value,
    answer_text: last.text,
    msg_index: msgIndex, // 审查 #3：历史轮定位用消息身份
    has_citations: citationsReceived.value, // 审查 #4：拒答流不判缺引用
    aborted, // 审查 #2：error 中断轮只填 turns 快照，QaPage 不更新侧栏显示
  });
}

function maybeFinalize(): void {
  if (streaming.value || typingActive.value || pending.length > 0) return;
  if (errorMsg.value) { emitAnswerFinalized(true); return; } // 审查 #2：error 轮排空后发 aborted（turns 快照）
  emitAnswerFinalized();
}

/** T007（FR-004）：消息级 guard——坏引用序号用于 [n] 降级渲染（不点击化） */
function badRefsOf(msg: Msg): number[] {
  return checkCitations({ refs: msg.refs, answer_text: msg.text }).bad_refs;
}

function pushDelta(text: string): void {
  pending.push(...Array.from(text));
  typingActive.value = true;
  if (pending.length > 0 && timer === null) scheduleTick();
}

onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer);
  // 四轮 #7：卸载中止进行中的流（SSE 继续读 = 后端继续生成，付费白烧）
  activeAbort?.abort();
});

/** 007 T006（FR-005）：清空重置会话——清对话/会话上下文/引用/流状态/打字机/
 *  每轮闩锁；副作用对齐 send() 开头清理序列（侧栏由 QaPage 消费 citations 空
 *  事件与 turn-count=0 联动清空） */
function reset(): void {
  activeAbort?.abort();
  activeAbort = null;
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  messages.value = [];
  input.value = "";
  refs.value = [];
  disclaimers.value = [];
  degrade.value = null;
  errorMsg.value = null;
  streaming.value = false;
  typingShown.value = "";
  pending.length = 0;
  typingActive.value = false;
  sessionId.value = null;
  citationsReceived.value = false;
  lastFinalizedIndex = -1;
  emit("citations", []); // 侧栏联动清空（审查 #6 同口径）
  emit("temporal-guard", []); // 007 T011：对比卡联动清空
  emit("turn-count", 0);
  emit("degrade-state", false);
}

defineExpose({ reset });

onMounted(() => {
  // 契约 §1a：?q= 有值时自动填入并提交；无值正常进入页面不自动提交
  const q = (props.initialQuestion ?? "").trim();
  if (q) {
    input.value = q;
    void send();
  }
});

// ---- 事件处理（契约 §2） ----
function handleEvent(ev: Record<string, unknown>): void {
  switch (ev.type) {
    case "start":
      sessionId.value = String(ev.session_id ?? "");
      break;
    case "delta":
      // 审查 #10：注入在事件入口变换 SSE 流（渲染与 guard 输入一致；
      // no_marks 剥标记用 guard 同一口径，正文 [2025]年 不破坏）
      if (injectEnabled.value && injectMode.value === "no_marks") {
        pushDelta(stripCitationMarks(String(ev.text ?? "")));
      } else {
        pushDelta(String(ev.text ?? ""));
      }
      break;
    case "citations": {
      const incoming = (ev.refs as CitationRef[]) ?? [];
      if (injectEnabled.value && injectMode.value === "no_marks") {
        refs.value = []; // 注入 no_marks：refs 置空（模拟生成异常：断言完全无标记）
      } else {
        // 审查 #1：turn 内合并（002 跨域每域独立 citations，覆盖会丢第一域）
        refs.value = [...refs.value, ...incoming];
      }
      // 注入 out_of_bounds：越界标记进打字机（答案区可见 [n+1]，AC-F2-02 画面）
      if (injectEnabled.value && injectMode.value === "out_of_bounds") {
        pushDelta(` [${refs.value.length + 1}]`);
      }
      // T007：refs 快照绑定到当前 assistant 消息（多轮各答各用，不串）
      {
        const last = messages.value[messages.value.length - 1];
        if (last && last.role === "assistant") {
          last.refs = refs.value;
          // 007 T013：domains 绑定（官方入口按域；契约 v1.6）
          last.domains = (ev.domains as string[]) ?? [];
        }
      }
      citationsReceived.value = true;
      emit("citations", refs.value);
      // 审查 #9 双保险：批次分离场景（打字机已排空）下立即补 finalize
      maybeFinalize();
      break;
    }
    case "temporal_guard":
      // 007 T011：契约 v1.6 事件——expired 上抛（对比卡数据源；不参与打字机）
      emit("temporal-guard", (ev.expired ?? []) as {
        doc_no: string; title: string; status: string; repeal_date: string | null;
        supersedes: { doc_no: string; title: string } | null;
      }[]);
      break;
    case "disclaimer":
      disclaimers.value.push(String(ev.text ?? ""));
      break;
    case "degrade":
      degrade.value = {
        message: String(ev.message ?? ""),
        cards: (ev.cards as PolicyValidityCard[]) ?? [],
      };
      emit("degrade-state", true);
      break;
    case "error":
      errorMsg.value = String(ev.message ?? "");
      break;
    case "done":
      // 007 T013：done 事件 latency_ms 绑定当轮（反馈栏真实耗时，research R5）
      {
        const last = messages.value[messages.value.length - 1];
        if (last && last.role === "assistant") {
          last.latency_ms = Number(ev.latency_ms ?? 0);
        }
      }
      break;
  }
}

// ---- 发送（SSE 流式读取；?q= 入口参数由 QaPage 负责） ----
async function send(): Promise<void> {
  const q = input.value.trim();
  if (!q || streaming.value) return;
  if (q.length > MAX_CHARS) {
    errorMsg.value = "问题过长，请精简后重试";
    return;
  }
  // 审查 M-4：新发送前先把上一条打字机剩余同步到消息（防答案丢失）
  finalizeTyping();
  errorMsg.value = null;
  degrade.value = null;
  disclaimers.value = [];
  refs.value = [];
  citationsReceived.value = false;
  emit("degrade-state", false); // 新一问开始：侧栏恢复可用
  emit("citations", []); // 审查 #6：立即清空侧栏（旧条目不残留到生成期）
  emit("temporal-guard", []); // 007 T011：对比卡同口径清空（上一轮不残留）
  streaming.value = true;
  typingShown.value = "";
  pending.length = 0;
  messages.value.push({
    role: "user", text: q, refs: [], ts: nowHms(),
    latency_ms: null, feedback: null, domains: [],
  });
  messages.value.push({
    role: "assistant", text: "", refs: [], ts: nowHms(),
    latency_ms: null, feedback: null, domains: [],
  });
  input.value = "";
  // 007 T006：轮数=user 消息数（含进行中一问）
  emit("turn-count", messages.value.filter((m) => m.role === "user").length);

  try {
    // 四轮 #7：每问一个 controller——卸载即 abort（防付费白烧）
    const controller = new AbortController();
    activeAbort = controller;
    const res = await fetch("/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q, session_id: sessionId.value }),
      signal: controller.signal,
    });
    if (!res.body) throw new Error("无响应流");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const raw = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        for (const line of raw.split("\n")) {
          if (!line.startsWith("data:")) continue;
          handleEvent(JSON.parse(line.slice(5).trim()));
        }
      }
    }
  } catch (e) {
    if (!errorMsg.value) {
      errorMsg.value = `连接失败：${e instanceof Error ? e.message : String(e)}`;
    }
  } finally {
    // 剩余 pending 继续走打字机（不 flush）；消息文本由 syncLastText 收口
    streaming.value = false;
    // 审查 #2：error 中断轮也发一次 aborted finalize——QaPage turns 快照需要它，
    // 点击该轮 [n] 才能切到该轮引用（aborted 载荷不更新侧栏显示）
    if (errorMsg.value && pending.length === 0 && !typingActive.value) {
      emitAnswerFinalized(true);
    }
    // 审查 #9：打字机比流快的场景——done 时 pending 已排空则立即 finalize
    // （正常场景由排空出口发射；此处兜底保证恰好一次）
    maybeFinalize();
  }
}
</script>

<template>
  <div class="chat-stream flex flex-col gap-4">
    <!-- 消息区：用户气泡 + 结论先行块（常驻容器，DESIGN.md Top Layer）
         多轮消息全部渲染（M-4 回归：追问后历史答案不丢） -->
    <div class="flex flex-col gap-2">
      <template v-for="(msg, i) in messages" :key="i">
        <!-- 用户消息（006 T014 对齐 ai/code.html：头像 + 气泡 + 时间戳双勾） -->
        <div v-if="msg.role === 'user'" class="flex items-start justify-end gap-2 pl-10">
          <div class="flex max-w-[85%] flex-col items-end gap-1">
            <div
              data-testid="qa-user-bubble"
              class="rounded-xl rounded-tr-none bg-[#1E40AF] px-4 py-2 text-sm font-medium leading-relaxed text-white shadow-md"
            >
              {{ msg.text }}
            </div>
            <div class="flex items-center gap-1 font-mono text-xs text-slate-500">
              <span data-testid="user-msg-ts">{{ msg.ts }}</span>
              <span class="material-symbols-outlined text-[12px] text-[#006398]" aria-hidden="true">
                done_all
              </span>
            </div>
          </div>
          <div
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-500 shadow-sm"
            aria-hidden="true"
          >
            <span class="material-symbols-outlined text-[18px]">person</span>
          </div>
        </div>

        <!-- AI 消息（006 T014 对齐 ai/code.html：AI 头像 + 模型徽章头 +
             深度溯源命中状态点 + 结论先行块） -->
        <div v-else class="flex items-start gap-2 pr-2">
          <div
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1E40AF] text-white shadow-md"
            aria-hidden="true"
          >
            <span class="material-symbols-outlined text-[18px]">smart_toy</span>
          </div>
          <div data-testid="qa-ai-block" class="flex min-w-0 flex-1 flex-col gap-2">
            <!-- 模型徽章头 + 流式状态徽章（007 T012，FR-013） -->
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-1.5">
                <span class="text-sm font-bold text-[#1E40AF]">郑州政策研判模型</span>
                <span class="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-xs text-[#1E40AF]">
                  RAG 检索增强
                </span>
              </div>
              <div class="flex items-center gap-2">
                <div
                  v-if="msg.refs.length > 0"
                  class="flex items-center gap-1 text-xs text-slate-500"
                >
                  <span class="h-1.5 w-1.5 rounded-full bg-[#00563A]" aria-hidden="true"></span>
                  <span data-testid="qa-hit-count">深度溯源命中 {{ msg.refs.length }} 项规程</span>
                </div>
                <span
                  v-if="i === messages.length - 1 && streaming"
                  data-testid="qa-streaming-badge"
                  class="flex items-center gap-1 font-mono text-xs text-[#006398]"
                >
                  <span class="h-1.5 w-1.5 rounded-full bg-[#006398] animate-ping" aria-hidden="true"></span>
                  正在流式生成
                </span>
              </div>
            </div>
            <!-- 007 T012：结论先行块灰底 banner（code.html 渲染效果，research R8；
                 DESIGN.md §StreamingQAStream 同步修订见 T017） -->
            <div
              data-testid="qa-conclusion"
              class="rounded-xl rounded-tl-none bg-slate-50 p-4 shadow-sm"
            >
              <!-- 结论先行 banner（设计图 Key Takeaways：lightbulb + label；
                   空消息（degrade 等无生成内容场景）不显示） -->
              <div
                v-if="msg.text || (i === messages.length - 1 && (streaming || typingActive))"
                class="mb-2 flex items-center gap-1.5"
              >
                <span class="material-symbols-outlined text-[18px] text-[#1E40AF]" aria-hidden="true">
                  lightbulb
                </span>
                <span class="text-sm font-bold text-[#1E40AF]">核心结论先行</span>
              </div>
              <!-- LEARNINGS：显示源由 typingActive 驱动——打字机中显示原文，
                   排空完成后切换 CitationMarkdown 结构化渲染（003 T006）；
                   007 T012：打字机光标方块（FR-013） -->
              <span
                v-if="i === messages.length - 1 && (streaming || typingActive)"
                class="font-semibold text-slate-900"
              >{{ typingShown }}<span
                v-if="typingActive"
                data-testid="qa-typing-cursor"
                class="ml-0.5 inline-block h-4 w-2 bg-[#1E40AF] animate-pulse"
                aria-hidden="true"
              ></span></span>
              <CitationMarkdown
                v-else
                :text="msg.text"
                :bad-refs="(props.interactive ?? true) ? badRefsOf(msg) : extractMarks(msg.text)"
                @citation-locate="(p) => emit('citation-locate', { n: p.n, msg_index: i })"
              />
              <!-- 007 T013：官方办理入口（FR-015）——按答案域映射 official-links。
                   审核反馈 2026-11-16：位置在非官方声明上方（设计图顺序：
                   正文 → 办理入口 → 声明小条） -->
              <div
                v-if="msg.domains.length > 0 && msg.latency_ms !== null && !(i === messages.length - 1 && errorMsg)"
                data-testid="qa-official-entry"
                class="mt-2 flex flex-wrap gap-2"
              >
                <a
                  v-for="d in msg.domains"
                  :key="d"
                  :href="DOMAIN_ORG[d]?.url ?? GOV_PORTAL.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs text-white hover:opacity-90"
                >
                  <span class="material-symbols-outlined text-[15px]" aria-hidden="true">touch_app</span>
                  {{ DOMAIN_ORG[d]?.name ?? GOV_PORTAL.name }} 在线办理入口
                </a>
                <a
                  :href="GOV_PORTAL.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="flex items-center gap-1 rounded bg-slate-100 px-3 py-1.5 text-xs text-[#1E40AF] hover:bg-slate-200"
                >
                  <span class="material-symbols-outlined text-[15px]" aria-hidden="true">open_in_new</span>
                  郑州市人民政府 · 郑好办政务入口
                </a>
              </div>
              <!-- 007 T012：每条回复内嵌非官方声明小条（FR-016；位于办理入口之后，
                   审核反馈 2026-11-16）；
                   text-slate-600：slate-500 on slate-100 仅 4.2:1，不达 AA（axe 实测） -->
              <div
                v-if="msg.text"
                data-testid="qa-msg-disclaimer"
                class="mt-2 flex items-start gap-1.5 rounded bg-slate-100 px-2.5 py-1.5 text-xs leading-relaxed text-slate-600"
              >
                <span class="material-symbols-outlined mt-0.5 shrink-0 text-[14px]" aria-hidden="true">
                  policy
                </span>
                <span>{{ SITE_DISCLAIMER }}</span>
              </div>
            </div>
            <!-- 007 T013：反馈栏（FR-014）——完成且非中断轮才渲染 -->
            <div
              v-if="!streaming && msg.text && msg.latency_ms !== null && !(i === messages.length - 1 && errorMsg)"
              data-testid="qa-feedback"
              class="flex items-center justify-between px-1 text-xs text-slate-500"
            >
              <div class="flex items-center gap-3">
                <button
                  data-testid="qa-feedback-copy"
                  type="button"
                  class="flex items-center gap-1 hover:text-[#1E40AF]"
                  @click="copyText(msg.text)"
                >
                  <span class="material-symbols-outlined text-[15px]" aria-hidden="true">content_copy</span>
                  复制回复
                </button>
                <button
                  data-testid="qa-feedback-helpful"
                  type="button"
                  class="flex items-center gap-1 hover:text-[#1E40AF]"
                  :class="msg.feedback?.helpful ? 'text-emerald-600' : ''"
                  @click="toggleFeedback(i, 'helpful')"
                >
                  <span class="material-symbols-outlined text-[15px]" aria-hidden="true">thumb_up</span>
                  有帮助
                </button>
                <button
                  data-testid="qa-feedback-inaccurate"
                  type="button"
                  class="flex items-center gap-1 hover:text-red-700"
                  :class="msg.feedback?.inaccurate ? 'text-red-600' : ''"
                  @click="toggleFeedback(i, 'inaccurate')"
                >
                  <span class="material-symbols-outlined text-[15px]" aria-hidden="true">thumb_down</span>
                  有出入
                </button>
              </div>
              <span class="font-mono">
                响应耗时 {{ fmtLatency(msg.latency_ms) }} · 检索片段 {{ msg.refs.length }} 条
              </span>
            </div>
          </div>
        </div>
      </template>
      <div
        v-if="messages.length === 0"
        data-testid="qa-conclusion"
        class="rounded-xl bg-slate-50 p-4 shadow-sm"
      >
        <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <div
                  class="flex h-12 w-12 items-center justify-center rounded-lg bg-[#1E40AF] text-white"
                  aria-hidden="true"
                >
                  <span class="material-symbols-outlined text-[40px]">smart_toy</span>
                </div>
                <div>
                  <h2 class="text-m font-bold text-slate-900">郑州民生政策智能研判助手</h2>
                  <p class="text-xs text-slate-500">郑州住房公积金管理中心 · 医保局 · 市公安局官方文件基准</p>
                </div>
              </div>
              <span
                class="flex items-center gap-1.5 rounded bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700"
              >
             <span class="h-1.5 w-1.5 rounded-full bg-[#007a55]"></span> 实时就绪
             <!-- ^ #007a55：Live-Ready Dot 入约（DESIGN.md Semantic Lifecycle Accents，
                  2026-11-20 用户裁决保留；eslint 白名单已同步） -->
              </span>
            </div>
          <div class="mb-4 mt-2 text-sm leading-relaxed text-slate-500">
            您好！我是郑州民生政策研判助手。已为您同步接入郑州现行红头规章知识库，坚持“结论先行、逐句溯源、废止拦截”。您可以在下方直接提出社保、医保、落户、公积金等政策疑问，或点击精选推荐开始研判。
          </div>
        </div>
    </div>

    <!-- 降级卡片（001 契约 §4） -->
    <div
      v-if="degrade"
      data-testid="qa-degrade"
      class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <p class="mb-2 text-sm font-semibold text-slate-700">{{ degrade.message }}</p>
      <div
        v-for="c in degrade.cards"
        :key="c.doc_no"
        class="flex items-center gap-2 border-t border-slate-100 py-2 text-sm"
      >
        <span class="h-1.5 w-1.5 rounded-border bg-emerald-500"></span>
        <span class="font-mono">{{ c.doc_no }}</span>
        <span class="flex-1">{{ c.title }}</span>
        <a :href="c.source_url" target="_blank" rel="noopener" class="text-sky-700">原文</a>
      </div>
    </div>

    <!-- 错误块 -->
    <div v-if="errorMsg" class="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
      {{ errorMsg }}
    </div>

    <!-- 007 T012：disclaimer 事件警示块（SSE 时效/无把握提示；无事件不渲染。
         站点常驻免责已改为每条回复内嵌小条（FR-016），原常驻容器移除） -->
    <div
      v-if="disclaimers.length > 0"
      data-testid="qa-disclaimer"
      class="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-amber-700"
    >
      <span class="material-symbols-outlined mt-0.5 shrink-0 text-[20px]">shield</span>
      <div class="space-y-1 text-sm leading-relaxed">
        <p v-for="(d, i) in disclaimers" :key="i">{{ d }}</p>
      </div>
    </div>

    <!-- 输入区（007 T014 对齐设计图：猜你想问 chips + 多行 textarea +
         字数计数 + 提问按钮；审核反馈 2026-11-16：粘性定位 sticky bottom-4，
         内层输入框区灰底分层——设计图 surface-container-low 形态；
         DESIGN.md §Buttons：Primary 实心无光效） -->
    <div
      data-testid="qa-input-box"
      class="sticky bottom-4 z-20 flex flex-col gap-2 rounded-xl bg-white p-4 shadow-md"
    >
      <!-- 猜你想问（FR-018：首页热搜三题；点击填入不提交） -->
      <div class="flex items-center gap-2 overflow-x-auto pb-1">
        <span class="flex shrink-0 items-center gap-0.5 font-mono text-xs text-slate-500">
          <span class="material-symbols-outlined text-[14px]" aria-hidden="true">auto_awesome</span>
          猜你想问:
        </span>
        <button
          v-for="q in quickQuestions"
          :key="q.id"
          data-testid="qa-quick-chip"
          type="button"
          class="shrink-0 rounded bg-slate-100 px-2.5 py-1 text-xs text-slate-600 transition-colors hover:bg-slate-200"
          :disabled="streaming"
          @click="fillInput(q.question)"
        >
          {{ q.question }}
        </button>
      </div>
      <!-- 多行输入（FR-019：Shift+Enter 换行、Enter 发送；内层灰底分层） -->
      <div data-testid="qa-input-inner" class="flex flex-col rounded-lg bg-slate-50 p-2.5">
        <div class="flex items-start gap-2">
          <textarea
            v-model="input"
            data-testid="qa-input"
            class="min-h-[3.5rem] w-full resize-none bg-transparent px-2 py-1 text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
            rows="3"
            :maxlength="MAX_CHARS"
            placeholder="例：租房提取公积金需要什么材料"
            :disabled="streaming"
            @keydown.enter.exact.prevent="send"
          ></textarea>
        </div>
        <div class="flex items-center justify-between pt-2">
          <!-- text-slate-500：slate-400 on white 仅 2.63:1，axe serious（LEARNINGS 004 EP 表头同款） -->
          <span data-testid="qa-char-count" class="font-mono text-xs text-slate-500">
            {{ input.length }} / {{ MAX_CHARS }} 字 · Shift+Enter 换行 · Enter 发送
          </span>
          <button
            data-testid="qa-send"
            type="button"
            class="flex items-center gap-1 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            :disabled="streaming"
            @click="send"
          >
            <span>提问</span>
            <span class="material-symbols-outlined text-[16px]">send</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="css" scoped>
.rounded-border {
  border-radius: 10px;
}
</style>
