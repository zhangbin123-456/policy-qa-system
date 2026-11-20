<script setup lang="ts">
/**
 * QaPage：问答页（FR-002/007/009 呈现）。
 *
 * 007 T007 装配（US1 骨架对齐 ai/code.html）：
 * - 顶栏：QaTopBar（fixed；声明条+品牌区+导航+域切换+头像；已收录计数）
 * - 操作副栏：QaSubHeader（会话徽章/多轮记忆真实轮数/清空重置会话）
 * - 主区：max-w-7xl + 左 7 列对话 / 右 5 列引用（原 6xl/8-4 升级）
 * - 孤岛出口：顶栏导航「首页」取代原「返回首页」链接（四轮 #12 出口语义保留，
 *   避免双导航）
 * - 对话流：ChatStream（三层容器 + 打字机 + 状态块渲染）
 * - 引用侧栏：CitationSidebar（003 T006 接入；citations 事件驱动自动渲染，
 *   degrade 场景不渲染——001 契约 §4 卡片自带条目）
 * - 契约 §1a：?q= 入口参数自动填入并提交
 */
import { onMounted, ref } from "vue";
import ChatStream from "../components/ChatStream.vue";
import CitationSidebar from "../components/CitationSidebar.vue";
import QaTopBar from "../components/QaTopBar.vue";
import QaSubHeader from "../components/QaSubHeader.vue";
import type { CitationRef } from "../lib/citation-guard";
import { isValidQuestion } from "../lib/question";
import { getSearchParam } from "../lib/url-param";
import { siteFooter } from "../config/site-footer";

/** 核验基准日期（FR-022：真实数据源=全站数据校验基准日） */
const verifyDate = siteFooter.baselineDate.split("：")[1] ?? siteFooter.baselineDate;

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
// 007 T011：时效对比信息（temporal_guard 事件；对比卡数据源）
const guardExpired = ref<{ doc_no: string; title: string; status: string; repeal_date: string | null; supersedes: { doc_no: string; title: string } | null }[]>([]);

// ---- 007 T007：顶栏已收录计数 + 副栏轮数 + reset 接线 ----
const chatRef = ref<InstanceType<typeof ChatStream> | null>(null);
const subTurns = ref(0);
/** 已收录真实计数（/policies/meta total；2026-11-20 裁决统一）+ 更新日期（meta.last_updated）；
 *  加载失败：计数 0 隐藏状态点、日期"暂无数据"——顶栏不阻塞页面 */
const totalCount = ref(0);
const lastUpdated = ref("");
onMounted(async () => {
  try {
    const res = await fetch("/policies/meta");
    if (!res.ok) return;
    const data = (await res.json()) as { total?: number; last_updated?: string | null };
    totalCount.value = typeof data.total === "number" ? data.total : 0;
    lastUpdated.value = data.last_updated ?? "";
  } catch {
    totalCount.value = 0; // 计数加载失败：隐藏状态点（T004 同口径）
  }
});

/** 清空重置会话（FR-005）：对话流 reset + 侧栏/快照/钉住/轮数/对比卡全清 */
function onReset(): void {
  chatRef.value?.reset();
  refs.value = [];
  answerText.value = "";
  turns.clear();
  pinnedTurn.value = null;
  citationsSeen.value = false;
  subTurns.value = 0;
  guardExpired.value = [];
}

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
  <div class="qa-page bg-slate-50">
    <!-- 007 顶栏（fixed；含声明条/品牌区/导航/域切换/头像） -->
    <QaTopBar current-path="/qa" :total="totalCount" :updated-at="lastUpdated" />

    <!-- 2026-11-20 header 统一：pt-32 适配窄断点声明条换行后的两行顶栏高度 -->
    <main class="mx-auto w-full max-w-7xl px-6 pb-16 pt-32">
      <!-- 007 操作副栏（会话徽章/轮数/清空按钮） -->
      <QaSubHeader :turn-count="subTurns" @reset="onReset" />

      <div data-testid="qa-chat-grid" class="grid grid-cols-1 gap-6 py-6 lg:grid-cols-12">
        <!-- 主区：对话流（_3 主区布局；007 7/5 分栏） -->
        <div class="lg:col-span-7">
          <ChatStream
            ref="chatRef"
            :initial-question="initialQuestion"
            :interactive="!degraded"
            @turn-count="(n) => (subTurns = n)"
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
            @temporal-guard="(e) => (guardExpired = e)"
          />
        </div>

        <!-- 右侧 rail：引用侧栏（_3 右侧 metadata rail 位置；degrade 不渲染） -->
        <aside v-if="!degraded" class="lg:col-span-5">
          <div
            data-testid="qa-citation-rail"
            class="sticky top-8 rounded-xl bg-white p-4 shadow-sm"
          >
            <!-- 007 T009：引用中心头部（FR-006）——fact_check + 标题 + 核验基准徽章 -->
            <div class="mb-3 flex items-center justify-between">
              <div class="flex items-center gap-2">
                <div
                  class="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-50 text-blue-800"
                  aria-hidden="true"
                >
                  <span class="material-symbols-outlined text-[24px]">fact_check</span>
                </div>
                <div>
                  <h2 class="text-m font-bold text-slate-900">引用溯源与时效审核中心</h2>
                  <p class="text-xs text-slate-500">条款级溯源 · 时效状态核验</p>
                </div>
              </div>
              <span
                class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-600"
              >
                核验基准：{{ verifyDate }}
              </span>
            </div>
            <CitationSidebar ref="sidebarRef" :refs="refs" :answer_text="citationsSeen || refs.length > 0 ? answerText : ''" :expired="guardExpired" />
          </div>
        </aside>
      </div>
    </main>
  </div>
</template>

<style lang="css" scoped>

</style>
