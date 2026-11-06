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
import { checkCitations, type CitationRef } from "../lib/citation-guard";

const props = defineProps<{ refs: CitationRef[]; answer_text: string }>();
defineEmits<{ "citation-click": [payload: { n: number }] }>();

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
const highlighted = ref<number | null>(null);
const entryEls = new Map<number, HTMLElement>();
let highlightTimer: ReturnType<typeof setTimeout> | null = null;

function setEntryEl(n: number, el: unknown): void {
  if (el instanceof HTMLElement) entryEls.set(n, el);
  else entryEls.delete(n);
}

function locate(n: number): void {
  const el = entryEls.get(n);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  highlighted.value = n;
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
  <div data-testid="citation-sidebar" class="flex flex-col gap-3">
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
      class="rounded-xl bg-white p-4 text-sm text-slate-400 shadow-sm"
    >
      引用来源将在回答完成后显示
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
        v-for="r in g.refs"
        :key="r.n"
        data-testid="citation-entry-wrap"
        :ref="(el) => setEntryEl(r.n, el)"
        :class="highlighted === r.n ? 'rounded-xl ring-2 ring-sky-600' : ''"
      >
        <CitationEntry :entry="r" />
      </div>
    </section>
  </div>
</template>
