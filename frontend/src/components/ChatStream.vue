<script setup lang="ts">
/**
 * ChatStream：自研流式对话组件（宪法 D8 特色组件自绘）。
 *
 * 三层容器（DESIGN.md §StreamingQAStream，常驻可见）：
 * - 结论先行块：bold card + 机构蓝左侧线（border-l-4 border-l-blue-700）
 * - 分点合成区：citations 引用清单（003 前占位展示）
 * - 底部免责声明层：Slate-500 muted + 固定站点免责（DESIGN.md 原文）
 *
 * 打字机渲染：delta 按码点逐字显示（Array.from 防半字乱码），
 * 流结束后剩余字符继续走打字机（不做一次性 flush）。
 * 事件消费：契约 §2 全事件序列（start/delta/citations/disclaimer/done/degrade/error）。
 */
import { ref, onBeforeUnmount, onMounted } from "vue";

/** 契约 §1a：?q= 入口参数——挂载后自动填入并提交（等价手输提交） */
const props = defineProps<{ initialQuestion?: string }>();

interface CitationRef {
  n: number;
  policy_doc_no: string;
  /** 002 契约 v1.4（003 集成修复）：政策标题，003 条目卡片展示用 */
  title: string;
  clause: string | null;
  excerpt: string | null;
  validity_status: string;
  source_url: string;
}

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
}

const TICK_MS = 15;
const MAX_CHARS = 200;
/** DESIGN.md Bottom Layer 免责固定文案（逐字） */
const SITE_DISCLAIMER =
  "本回答基于郑州市现行公开规范性文件生成，仅供参考，具体经办请以各行政服务窗口核验为准。";

const input = ref("");
const messages = ref<Msg[]>([]);
const refs = ref<CitationRef[]>([]);
const disclaimers = ref<string[]>([]);
const degrade = ref<{ message: string; cards: PolicyValidityCard[] } | null>(null);
const errorMsg = ref<string | null>(null);
const streaming = ref(false);
const sessionId = ref<string | null>(null); // 组件级=页面刷新即清（FR-004）

// ---- 打字机（码点队列，防半字乱码） ----
const typingShown = ref("");
const typingActive = ref(false); // 打字机进行中（流结束后剩余 pending 仍逐字渲染）
const pending: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function syncLastText(): void {
  const last = messages.value[messages.value.length - 1];
  if (last && last.role === "assistant") last.text = typingShown.value;
}

/** 审查 M-4：新发送前把上一条剩余 pending 一次性并入（答案完整不丢） */
function finalizeTyping(): void {
  typingShown.value += pending.join("");
  pending.length = 0;
  syncLastText();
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
      }
    } else {
      timer = null;
      typingActive.value = false;
      syncLastText();
    }
  }, TICK_MS);
}

function pushDelta(text: string): void {
  pending.push(...Array.from(text));
  typingActive.value = true;
  if (pending.length > 0 && timer === null) scheduleTick();
}

onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer);
});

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
      pushDelta(String(ev.text ?? ""));
      break;
    case "citations":
      refs.value = (ev.refs as CitationRef[]) ?? [];
      break;
    case "disclaimer":
      disclaimers.value.push(String(ev.text ?? ""));
      break;
    case "degrade":
      degrade.value = {
        message: String(ev.message ?? ""),
        cards: (ev.cards as PolicyValidityCard[]) ?? [],
      };
      break;
    case "error":
      errorMsg.value = String(ev.message ?? "");
      break;
    case "done":
    default:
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
  streaming.value = true;
  typingShown.value = "";
  pending.length = 0;
  messages.value.push({ role: "user", text: q });
  messages.value.push({ role: "assistant", text: "" });
  input.value = "";

  try {
    const res = await fetch("/qa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: q, session_id: sessionId.value }),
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
  }
}
</script>

<template>
  <div class="chat-stream flex flex-col gap-4">
    <!-- 消息区：用户气泡 + 结论先行块（常驻容器，DESIGN.md Top Layer）
         多轮消息全部渲染（M-4 回归：追问后历史答案不丢） -->
    <div class="flex flex-col gap-2">
      <template v-for="(msg, i) in messages" :key="i">
        <div
          v-if="msg.role === 'user'"
          class="self-end max-w-[85%] rounded-xl bg-blue-50 px-4 py-2 text-sm text-slate-800 shadow-sm"
        >
          {{ msg.text }}
        </div>
        <div
          v-else
          data-testid="qa-conclusion"
          class="rounded-r-lg border-l-4 border-l-blue-700 bg-white p-4 font-semibold text-slate-900 shadow-sm"
        >
          {{ i === messages.length - 1 && (streaming || typingActive) ? typingShown : msg.text }}
        </div>
      </template>
      <div
        v-if="messages.length === 0"
        data-testid="qa-conclusion"
        class="rounded-r-lg border-l-4 border-l-blue-700 bg-white p-4 font-semibold text-slate-900 shadow-sm"
      >
        <span class="font-normal text-slate-400">输入问题开始查询（如：租房提取公积金需要什么材料）</span>
      </div>
    </div>

    <!-- 分点合成区：引用清单（003 前占位；常驻容器，DESIGN.md Middle Layer） -->
    <div
      data-testid="qa-breakdown"
      class="space-y-1 rounded-xl bg-white p-4 text-sm shadow-sm"
    >
      <p v-if="refs.length === 0" class="text-slate-400">引用来源将在回答完成后显示</p>
      <template v-else>
        <p class="mb-2 font-semibold text-slate-700">引用来源</p>
        <p v-for="r in refs" :key="r.n" class="text-slate-600">
          <span class="font-mono text-sky-700">[{{ r.n }}]</span>
          <span class="font-mono">{{ r.policy_doc_no }}</span>
          <span v-if="r.clause">{{ r.clause }}</span>
          <span class="text-emerald-700">（{{ r.validity_status }}）</span>
        </p>
      </template>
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
        <span class="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
        <span class="font-mono">{{ c.doc_no }}</span>
        <span class="flex-1">{{ c.title }}</span>
        <a :href="c.source_url" target="_blank" rel="noopener" class="text-sky-700">原文</a>
      </div>
    </div>

    <!-- 错误块 -->
    <div v-if="errorMsg" class="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">
      {{ errorMsg }}
    </div>

    <!-- 底部免责声明层（DESIGN.md Bottom Layer：Slate-500 muted；常驻容器） -->
    <div
      data-testid="qa-disclaimer"
      class="flex items-start gap-3 rounded-xl bg-slate-50 p-4 text-slate-500"
    >
      <span class="material-symbols-outlined mt-0.5 shrink-0 text-[20px]">shield</span>
      <div class="space-y-1 text-sm leading-relaxed">
        <p v-for="(d, i) in disclaimers" :key="i" class="text-amber-700">{{ d }}</p>
        <p>{{ SITE_DISCLAIMER }}</p>
      </div>
    </div>

    <!-- 输入区（DESIGN.md §Buttons：Primary 实心无光效；_3 样本：search_spark + arrow_forward） -->
    <div class="flex items-center gap-2 rounded-xl bg-white p-1.5 shadow-sm">
      <span class="material-symbols-outlined ml-2 text-[20px] text-slate-400">search_spark</span>
      <input
        v-model="input"
        data-testid="qa-input"
        class="flex-1 bg-transparent px-2 py-1 text-sm text-slate-900 outline-none placeholder:text-slate-400"
        type="text"
        :maxlength="MAX_CHARS"
        placeholder="例：租房提取公积金需要什么材料"
        :disabled="streaming"
        @keyup.enter="send"
      />
      <button
        data-testid="qa-send"
        type="button"
        class="flex items-center gap-1 rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        :disabled="streaming"
        @click="send"
      >
        <span>发送</span>
        <span class="material-symbols-outlined text-[16px]">arrow_forward</span>
      </button>
    </div>
  </div>
</template>
