<script setup lang="ts">
/**
 * CitationSidebar：引用侧栏主体（T004，FR-002/003/004）。
 *
 * 自绘特色组件（宪法 D8）。契约 citation-sidebar-contract §1：props refs +
 * answer_text，内部先跑 citation-guard 校验 → 按 data-model 状态机渲染
 * （正常/部分异常警示/缺引用提示）。
 *
 * 分组：policy_doc_no 分组，组内 n 升序、组间首个 n 升序；组头=政策标题+文号
 * （data-model 分组与排序）。locate(n) 暴露给 QaPage（点击 [n] → 滚动定位 +
 * 1.8s ring 高亮，样本 ai/code.html 交互）。
 */
import { computed, onBeforeUnmount, ref } from "vue";
import CitationEntry from "./CitationEntry.vue";
import TemporalGuardCard from "./TemporalGuardCard.vue";
import { checkCitations, type CitationRef } from "../lib/citation-guard";
import type { TemporalGuardEntry } from "../lib/temporal-guard";

const props = defineProps<{
  refs: CitationRef[];
  answer_text: string;
  /** 007 T011：时效对比信息（temporal_guard 事件 expired）；空数组不渲染 */
  expired?: TemporalGuardEntry[];
}>();


const guard = computed(() => checkCitations({ refs: props.refs, answer_text: props.answer_text }));

// ---- 分组（data-model：组内 n 升序；组间按首个 n 升序；组头=标题+文号） ----
interface Group {
  doc_no: string;
  title: string;
  refs: CitationRef[];
}

const groups = computed<Group[]>(() => {
  const sorted = [...props.refs].sort((a, b) => a.n - b.n);
  const byKey = new Map<string, CitationRef[]>();
  for (const r of sorted) {
    const list = byKey.get(r.policy_doc_no);
    if (list) list.push(r);
    else byKey.set(r.policy_doc_no, [r]);
  }
  return [...byKey.entries()]
    .map(([doc_no, refs]) => ({ doc_no, title: refs[0].title, refs }))
    .sort((a, b) => a.refs[0].n - b.refs[0].n);
});

// ---- 定位与高亮（样本交互：scrollIntoView + 1.8s ring） ----
const HIGHLIGHT_MS = 1800;
// 审查 #1：跨域合并会产生重复 n——定位/高亮必须用唯一键（doc_no-n-idx），
// 点击 [n] 定位首个匹配条目（域 A 优先），绝不双亮（宪法 III 不可标错）
const highlighted = ref<string | null>(null);
const entryEls = new Map<string, HTMLElement>();
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

// ---- 移动端底部抽屉（T011；<768px 折叠，DESIGN.md §Layout 底部 action sheet） ----
const open = ref(false);

function setEntryEl(key: string, el: unknown): void {
  if (el instanceof HTMLElement) entryEls.set(key, el);
  else entryEls.delete(key);
}

function locate(n: number): void {
  const key = [...entryEls.keys()].find((k) => k.startsWith(n + "-"));
  if (!key) return;
  const el = entryEls.get(key);
  if (!el) return;
  open.value = true; // 审查 #11：移动端抽屉关闭态点击 [n] 也要展开（桌面无副作用）
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  highlighted.value = key;
  if (highlightTimer !== null) clearTimeout(highlightTimer);
  highlightTimer = setTimeout(() => {
    highlighted.value = null;
    highlightTimer = null;
  }, HIGHLIGHT_MS);
}

defineExpose({ locate });

onBeforeUnmount(() => {
  if (highlightTimer !== null) clearTimeout(highlightTimer);
});
</script>

<template>
  <!-- 移动抽屉开关（<768px；样本 ai/code.html mobileCitationToggle：menu_book + 计数） -->
  <button
    data-testid="citation-drawer-toggle"
    type="button"
    class="fixed bottom-4 right-4 z-40 flex items-center gap-1 rounded-lg bg-blue-800 px-3 py-2 text-sm font-medium text-white shadow-md md:hidden"
    @click="open = true"
  >
    <span class="material-symbols-outlined text-[16px]">menu_book</span>
    溯源证据 ({{ props.refs.length }})
  </button>

  <!-- 遮罩（移动展开时；z 与开关同层、DOM 在后 → 点击遮罩即收起） -->
  <div
    v-if="open"
    data-testid="citation-drawer-mask"
    class="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[8px] md:hidden"
    @click="open = false"
  />

  <!-- 单一面板（T011）：移动=底部抽屉（translate-y 显隐），桌面=静态右侧面板 -->
  <div
    data-testid="citation-sidebar"
    class="fixed inset-x-0 bottom-0 z-50 flex max-h-[60vh] flex-col gap-3 overflow-y-auto rounded-t-xl border-t border-slate-200 bg-white p-4 shadow-lg transition-transform md:static md:z-auto md:max-h-none md:overflow-visible md:rounded-none md:border-t-0 md:bg-transparent md:p-0 md:shadow-none"
    :class="open ? 'translate-y-0' : 'translate-y-full md:translate-y-0'"
  >
    <!-- 移动关闭条 -->
    <div class="flex items-center justify-between md:hidden">
      <span class="text-sm font-bold text-slate-800">引用溯源</span>
      <button
        data-testid="citation-drawer-close"
        type="button"
        class="rounded p-1 text-slate-500 hover:bg-slate-100"
        @click="open = false"
      >
        <span class="material-symbols-outlined text-[20px]">close</span>
      </button>
    </div>

    <!-- 警示条渲染位（FR-004：部分异常 / 缺引用提示；文案由 guard 固定） -->
    <div
      v-if="guard.warning"
      data-testid="citation-warning"
      class="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700"
    >
      <span class="material-symbols-outlined mt-0.5 shrink-0 text-[18px]">warning</span>
      <span>{{ guard.warning }}</span>
    </div>

    <!-- 空态：无答案无引用（占位，常驻容器语义） -->
    <div
      v-if="groups.length === 0 && !guard.warning"
      data-testid="citation-empty"
      class="rounded-xl bg-white p-4 text-slate-500 shadow-sm md:bg-transparent md:p-0 md:shadow-none"
    >
      <div class="bg-slate-50 flex flex-col items-center justify-center text-center rounded-xl border px-12 py-12 border-slate-200 flex-1">
          <div class="rounded-lg bg-[#1E40AF] text-white w-12 h-12 rounded-xl bg-primary-fixed flex items-center justify-center text-primary shadow-sm mb-1">
            <span class="material-symbols-outlined text-[26px]">manage_search</span>
          </div>
          <h2 class="text-m font-bold text-slate-900 py-4">等待提问触发溯源引擎</h2>
          <p class="text-xs gap-1.5 py-2">
            当您在左侧发起咨询后，本面板将自动展示 AI 所引用政策的红头文号、条款原文切片及现行生效期号。
          </p>
          <div class="text-sm inline-flex items-center gap-1.5 px-3 py-1 mt-1">
            <span class="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
            引擎待命中 · 随时响应召回
          </div>
        </div>
    </div>

    <!-- 分组条目（组头=政策标题+文号） -->
    <section
      v-for="g in groups"
      :key="g.doc_no"
      data-testid="citation-group"
      class="flex flex-col gap-2"
    >
      <header class="flex items-baseline gap-2 px-1">
        <h3 class="text-sm font-bold text-slate-900">{{ g.title }}</h3>
        <span class="font-mono text-xs text-slate-500">{{ g.doc_no }}</span>
      </header>
      <div
        v-for="(r, idx) in g.refs"
        :key="`${g.doc_no}-${r.n}-${idx}`"
        data-testid="citation-entry-wrap"
        :ref="(el) => setEntryEl(r.n + '-' + r.policy_doc_no + '-' + idx, el)"
        :class="highlighted === r.n + '-' + r.policy_doc_no + '-' + idx ? 'rounded-xl ring-2 ring-sky-600' : ''"
      >
        <!-- 007 T009：guard_ok=无警示才显示「核验无误」行（FR-008） -->
        <CitationEntry :entry="r" :guard_ok="!guard.warning" />
      </div>
    </section>

    <!-- 007 T011：已废止对比卡区（temporal_guard 事件驱动；位于引用分组之后） -->
    <section
      v-if="(props.expired ?? []).length > 0"
      data-testid="temporal-guard-section"
      class="flex flex-col gap-2"
      aria-label="时效陷阱拦截"
    >
      <TemporalGuardCard
        v-for="(e, i) in props.expired"
        :key="`${e.doc_no}-${i}`"
        :entry="e"
      />
    </section>
  </div>
</template>
