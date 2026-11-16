<script setup lang="ts">
/**
 * TemporalGuardCard：已废止对比卡（007 T010，FR-010/011）。
 *
 * 形态对齐 ai/code.html Citation Card 2（时效陷阱拦截）并按预审表裁决降级：
 * - 红色状态徽章「已废止旧规」/「已被替代」（status 语义；PolicyStatusBadge
 *   红系 token 一致性，宪法 D5）
 * - 标题删除线（line-through）
 * - 文号 + 「废止基准：YYYY-MM-DD」行（repeal_date 为 null 时只显示文号）
 * - 「现行替代：文号《标题》」行（supersedes 非空才渲染，文号级对比，R30）
 * - 拦截说明条（research R10 真实表述，对应后端 buildUserContent 时效标注行为）
 * 无数值对比（宪法 V：金额/额度不得推算）；全中文（D9）；文号等宽（D7）。
 * 自绘特色组件（宪法 D8）。
 */
import type { TemporalGuardEntry } from "../lib/temporal-guard";

defineProps<{ entry: TemporalGuardEntry }>();
</script>

<template>
  <div
    data-testid="temporal-guard-card"
    class="rounded-xl border border-red-200 bg-white p-4 shadow-sm"
  >
    <!-- 头部：拦截标签 + 状态徽章 -->
    <div class="flex items-start justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <span
          class="rounded bg-red-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-red-700"
        >
          时效陷阱拦截
        </span>
      </div>
      <span
        class="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 font-mono text-xs font-bold text-red-700"
      >
        <span class="h-1.5 w-1.5 rounded-full bg-[#BA1A1A]" aria-hidden="true"></span>
        {{ entry.status === "已修订" ? "已被替代" : "已废止旧规" }}
      </span>
    </div>

    <!-- 标题（删除线）+ 文号/废止基准 -->
    <h3
      data-testid="temporal-title"
      class="mt-2 text-sm font-bold leading-snug text-slate-900 line-through decoration-red-500"
    >
      《{{ entry.title }}》
    </h3>
    <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-slate-500">
      <span>文号：{{ entry.doc_no }}</span>
      <span
        v-if="entry.repeal_date"
        data-testid="temporal-repeal"
        class="font-semibold text-red-700"
      >
        · 废止基准：{{ entry.repeal_date }} 失效
      </span>
    </div>

    <!-- 现行替代（supersedes 非空才渲染） -->
    <div
      v-if="entry.supersedes"
      data-testid="temporal-supersedes"
      class="mt-2 rounded bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700"
    >
      现行替代：{{ entry.supersedes.doc_no }}《{{ entry.supersedes.title }}》
    </div>

    <!-- 拦截说明（真实表述：对应后端生成上下文的时效标注行为） -->
    <div
      class="mt-2 flex items-start gap-1.5 rounded bg-red-50/60 px-2.5 py-1.5 text-xs leading-relaxed text-slate-600"
    >
      <span class="material-symbols-outlined mt-0.5 shrink-0 text-[15px] text-red-700" aria-hidden="true">
        warning
      </span>
      <p>本轮检索命中已失效文件，已触发时效规则拦截，不将其作为现行政策依据。</p>
    </div>
  </div>
</template>
