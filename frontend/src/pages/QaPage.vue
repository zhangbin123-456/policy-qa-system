<script setup lang="ts">
/**
 * QaPage：问答页（FR-002/007/009 呈现）。
 *
 * 布局参考 stitch-export/ai/code.html（主区对话流 + 右侧 rail）。
 * - 对话流：ChatStream（三层容器 + 打字机 + 状态块渲染）
 * - 引用侧栏：CitationSidebar（003 T006 接入；citations 事件驱动自动渲染，
 *   degrade 场景不渲染——001 契约 §4 卡片自带条目）
 * - 契约 §1a：?q= 入口参数自动填入并提交
 */
import { ref } from "vue";
import ChatStream from "../components/ChatStream.vue";
import CitationSidebar from "../components/CitationSidebar.vue";
import type { CitationRef } from "../lib/citation-guard";
import { isValidQuestion } from "../lib/question";
import { getSearchParam } from "../lib/url-param";
import { linkNavigate } from "../router";

/** 契约 §1a：?q= 解析（MVP 无 router，直接读 location.search）。
 *  审查 1/11 修复：挂载时读取一次快照并清除 query——history 路由下刷新/
 *  前进后退会重挂载，若 ?q= 残留会重复发起付费 LLM 请求；纯符号视为无参数
 *  （与首页拦截同口径，契约防御性处理） */
const rawQ = getSearchParam("q") ?? "";
const initialQuestion = isValidQuestion(rawQ.trim()) ? rawQ.trim() : "";
if (rawQ) {
  // 清 q 参数防重入（保留其他 query——审查二轮 #4：ChatStream 惰性读取的
  // 演示注入开关 inject_citation 也在 query 里，整串清空会吞掉它）
  const params = new URLSearchParams(window.location.search);
  params.delete("q");
  const rest = params.toString();
  window.history.replaceState({}, "", window.location.pathname + (rest ? "?" + rest : ""));
}

// ---- 003 组装（契约 citation-sidebar-contract §3） ----
const refs = ref<CitationRef[]>([]);
const answerText = ref("");
const degraded = ref(false);
const sidebarRef = ref<InstanceType<typeof CitationSidebar> | null>(null);

/** 审查 #3：每轮最终引用快照（msg_index → 该轮 refs+答案）——点击历史轮 [n] 时切侧栏 */
const turns = new Map<number, { refs: CitationRef[]; answer_text: string }>();
// 审查 #3：钉住——用户查看历史轮快照时，新一轮数据不覆盖侧栏（直到发新问）
const pinnedTurn = ref<number | null>(null);
// 审查 #4：本轮是否收到 citations 事件（拒答/无结果流不判缺引用警示）
const citationsSeen = ref(false);

/** 答案 [n] 点击 → 侧栏定位 + 高亮（FR-002；契约 §2）
 *  历史轮点击：先把侧栏切到该轮引用快照再定位（审查 #3，防误定位最新轮） */
async function onLocate({ n, msg_index }: { n: number; msg_index: number }): Promise<void> {
  const turn = turns.get(msg_index);
  if (turn) {
    refs.value = turn.refs;
    answerText.value = turn.answer_text;
    pinnedTurn.value = msg_index; // 审查 #3：钉住该轮，新一轮事件不覆盖
    await sidebarRef.value?.$nextTick?.();
  }
  sidebarRef.value?.locate(n);
}
</script>

<template>
  <div class="qa-page mx-auto max-w-6xl px-4 py-8">
    <header class="mb-6">
      <!-- 四轮 #12：孤岛页最小出口（2026-11-09 用户裁决；形态与 PolicyReader 返回链接同源）
           审计 #3 附带：移入 header landmark（axe region 修复，2026-11-12） -->
      <a
        data-testid="qa-home-link"
        class="mb-2 inline-flex items-center gap-1 text-[13px] text-slate-500 hover:text-slate-800"
        href="/"
        @click="linkNavigate($event, '/')"
      >
        <span class="material-symbols-outlined text-[16px]">arrow_back</span>
        返回首页
      </a>
      <h1 class="text-2xl font-bold text-slate-900">郑州政策问答</h1>
      <p class="mt-1 text-sm text-slate-500">
        公积金 / 医保 / 落户政策，答案带官方原文溯源与时效状态
      </p>
    </header>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-12 chat-area">
      <!-- 主区：对话流（_3 主区布局） -->
      <main class="lg:col-span-8">
        <ChatStream
          :initial-question="initialQuestion"
          :interactive="!degraded"
          @citations="(r) => {
            citationsSeen = r.length > 0;
            if (r.length === 0) { pinnedTurn = null; refs = []; answerText = ''; }
            else if (pinnedTurn === null) { refs = r; answerText = ''; }
          }"
          @answer-finalized="(p) => {
            citationsSeen = p.has_citations; // 审查 #4：注入清空与 send 清空区分
            turns.set(p.msg_index, { refs: p.refs, answer_text: p.answer_text });
            if (p.aborted) return;
            if (pinnedTurn === null) { refs = p.refs; answerText = p.answer_text; }
          }"
          @citation-locate="onLocate"
          @degrade-state="(d) => (degraded = d)"
        />
      </main>

      <!-- 右侧 rail：引用侧栏（_3 右侧 metadata rail 位置；degrade 不渲染） -->
      <aside v-if="!degraded" class="lg:col-span-4">
        <div
          data-testid="qa-citation-rail"
          class="sticky top-8 rounded-xl bg-white p-4 shadow-sm"
        >
          <div class="mb-3 flex items-center gap-2">
            <span class="material-symbols-outlined text-[20px] text-blue-800">format_quote</span>
            <h2 class="text-sm font-bold text-slate-800">引用侧栏</h2>
          </div>
          <CitationSidebar ref="sidebarRef" :refs="refs" :answer_text="citationsSeen || refs.length > 0 ? answerText : ''" />
        </div>
      </aside>
    </div>
  </div>
</template>

<style lang="css" scoped>
.chat-area {
  min-height: calc(100vh - 442px);
}
</style>
