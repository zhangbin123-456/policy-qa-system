<script setup lang="ts">
/**
 * MetricsBoard：首页 metrics 五指标看板（006 T006，FR-001）。
 *
 * 形态对齐 _1「RAG 评测指标与严密置信度看板」区（Bento Grid 5 卡：指标名 +
 * 技术名标签 + 大数值 + 进度条 + 达标线说明），token 以 DESIGN.md §Colors 散文为准
 * （Surface White 外层卡 / Slate-50 指标卡 / Primary #1E40AF 数值与进度条）。
 * D9 仅中文：设计图英文 label 中文化；D4 克制：绿点 pulse 动效改为静态。
 * 数值=config/metrics.ts 静态终值（FR-001：与 eval-report-final.md 一致）。
 */
import { computed } from "vue";
import type { MetricItem } from "../config/metrics";

const props = defineProps<{ items: readonly MetricItem[] }>();

/** 技术名标签映射（设计图 Hit@5/Precision/Faithfulness → D9 中文口径） */
const TECH_LABEL: Record<string, string> = {
  hit5: "Hit@5",
  cite_hit: "条款级",
  accuracy: "61/68",
  expiry_filter: "陷阱题拦截",
  faithfulness: "忠实度",
};

/** 进度条百分比：value 含 % 即百分数；否则小数（0.912 → 91.2） */
function barPct(value: string): string {
  const n = value.includes("%") ? Number.parseFloat(value) : Number.parseFloat(value) * 100;
  return `${Number.isFinite(n) ? n : 0}%`;
}

const pcts = computed(() => props.items.map((m) => barPct(m.value)));
</script>

<template>
  <section
    id="metrics"
    data-testid="metrics-board"
    class="w-full max-w-7xl mx-auto px-6 py-10"
    aria-labelledby="metrics-title"
  >
    <div class="rounded-xl bg-white p-6 shadow-sm">
      <!-- 头部行（设计图：label + h2 + 副标；右侧：更新日期 + 验证徽章） -->
      <div
        class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6"
      >
        <div>
          <div class="flex items-center gap-2 mb-1">
            <span class="h-2 w-2 rounded-full bg-[#1E40AF]" aria-hidden="true"></span>
            <span class="text-xs font-semibold text-[#1E40AF]">评测指标与可信度看板</span>
          </div>
          <h2 id="metrics-title" class="text-2xl font-bold text-slate-900">
            评测指标与可信度看板
          </h2>
          <p class="mt-1 text-sm text-slate-500">
            严苛遵循真实行政政策问答基准，拒绝模型大语言幻觉与「刻舟求剑」式过期文号引用。
          </p>
        </div>
        <div class="flex items-center gap-4">
          <div class="flex flex-col text-right">
            <span class="text-xs text-slate-500">评测基准更新</span>
            <span class="font-mono text-sm font-semibold text-slate-900">2026-11-11 标定定稿</span>
          </div>
          <div
            class="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#1E40AF]"
          >
            <span class="material-symbols-outlined text-[16px]">verified</span>
            <span>69 题自建评测集 · 五指标全达标</span>
          </div>
        </div>
      </div>

      <!-- 5 指标 Bento Grid（设计图 lg:grid-cols-5） -->
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
        <div
          v-for="(m, i) in items"
          :key="m.key"
          data-testid="metric-card"
          class="flex flex-col justify-between rounded-xl bg-slate-50 p-4"
        >
          <div>
            <div class="mb-1 flex items-center justify-between text-slate-500">
              <span class="text-xs font-semibold">{{ m.name }}</span>
              <span class="font-mono text-xs font-bold text-[#1E40AF]">
                {{ TECH_LABEL[m.key] ?? m.key }}
              </span>
            </div>
            <div
              data-testid="metric-value"
              class="text-[32px] font-bold tracking-tight text-[#1E40AF]"
            >
              {{ m.value }}
            </div>
          </div>
          <div class="pt-3">
            <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                data-testid="metric-bar-fill"
                class="h-full rounded-full bg-[#1E40AF]"
                :style="{ width: pcts[i] }"
              ></div>
            </div>
            <span class="mt-1.5 block font-mono text-xs text-slate-500">
              达标线 {{ m.target }} · {{ m.caliber }}<template v-if="m.note">（{{ m.note }}）</template>
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
