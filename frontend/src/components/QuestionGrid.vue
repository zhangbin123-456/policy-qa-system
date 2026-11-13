<script setup lang="ts">
/**
 * QuestionGrid：首页 20 题 4 tab 网格（006 T009，FR-005）。
 *
 * 形态对齐 _1「面试演示与系统必答高频问题集锦」区：tab 行（全部/三域，计数=
 * 实际数量）+ 题目网格（问题 + 【系统研判】副说明）。点击 emit question
 * （沿用 FR-002：/qa?q= 自动提问）。替代 FaqList（12 条无分组，已删除）。
 * 数据=config/demo-questions.ts（题库原文 + verdict note 提炼）。
 */
import { computed, ref } from "vue";
import type { DemoQuestion } from "../config/demo-questions";

const props = defineProps<{ items: readonly DemoQuestion[] }>();
const emit = defineEmits<{ question: [text: string] }>();

type TabKey = "全部" | "公积金" | "医保" | "落户";

const active = ref<TabKey>("全部");

const tabs = computed<Array<{ key: TabKey; count: number }>>(() => [
  { key: "全部", count: props.items.length },
  ...(["公积金", "医保", "落户"] as const).map((d) => ({
    key: d as TabKey,
    count: props.items.filter((q) => q.domain === d).length,
  })),
]);

const visible = computed(() =>
  active.value === "全部"
    ? props.items
    : props.items.filter((q) => q.domain === active.value),
);

/** qtype 中文标签（题库类型 → 展示名；设计图「公积金 · 提取」同款「域 · 类型」） */
const TYPE_LABEL: Record<string, string> = {
  fact: "事实查询",
  num: "数据核验",
  cross: "跨文件对比",
};

function typeLabel(q: DemoQuestion): string {
  return TYPE_LABEL[q.qtype] ?? "事实查询";
}
</script>

<template>
  <section aria-labelledby="question-grid-title">
    <h2 id="question-grid-title" class="text-2xl font-bold text-slate-900">
      面试演示与系统必答高频问题集锦
    </h2>
    <p class="mt-1 text-sm text-slate-500">
      包含 20 条典型基准研判用例，涵盖复杂约束提取、比例计算及已废止政策对抗陷阱拦截。
      点击任意问题立即验证系统研判能力。
    </p>

    <!-- tab 行 -->
    <div class="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="高频问题分类">
      <button
        v-for="t in tabs"
        :key="t.key"
        type="button"
        data-testid="question-tab"
        role="tab"
        :aria-selected="active === t.key"
        class="rounded-md px-3 py-1.5 font-mono text-xs font-semibold transition-colors"
        :class="
          active === t.key
            ? 'bg-[#1E40AF] text-white'
            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
        "
        @click="active = t.key"
      >
        {{ t.key }} ({{ t.count }})
      </button>
    </div>

    <!-- 题目网格（设计图 q-card：类别标签 + 编号 + 问题 + 副说明，p-4 大内距） -->
    <div class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      <button
        v-for="q in visible"
        :key="q.id"
        type="button"
        data-testid="question-item"
        class="group flex flex-col justify-between rounded-xl bg-white p-4 text-left shadow-sm transition-all hover:shadow-md"
        @click="emit('question', q.question)"
      >
        <span>
          <span class="mb-2 flex items-center justify-between">
            <span
              data-testid="question-type-label"
              class="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-semibold text-[#1E40AF]"
            >
              {{ q.domain }} · {{ typeLabel(q) }}
            </span>
            <span class="font-mono text-xs text-slate-500">Q-{{ String(q.id).padStart(2, "0") }}</span>
          </span>
          <span class="block text-sm font-medium leading-snug text-slate-800 group-hover:text-[#1E40AF]">
            {{ q.question }}
          </span>
          <span class="mt-1.5 block text-xs leading-relaxed text-slate-500">
            {{ q.verdictNote }}
          </span>
        </span>
      </button>
    </div>
  </section>
</template>
