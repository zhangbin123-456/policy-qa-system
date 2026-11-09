<script setup lang="ts">
import { computed } from "vue";

/**
 * ValidityBadge：四状态时效角标（契约 §5 文案 + DESIGN.md §PolicyStatusBadge 形态）
 * 自绘特色组件（宪法 D8）：6px 状态点 + 结构化文案；方角 4px 档位（§Shapes，不胶囊）。
 * 语义色：§Colors Semantic Lifecycle Accents；未确认 = 中性变体（契约 §5 设计缺口约定）。
 * 样式载体：Tailwind 工具类（frontend/src/style.css 扫描 src 生成；设计债 D6——
 * 当前仅亮色类，v1.1 补暗色时以 DESIGN.md 暗色变体替换本文件类名）。
 */
const props = defineProps<{ status: string }>();

const STYLES: Record<string, { badge: string; dot: string }> = {
  现行有效: {
    badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "#059669", // Valid
  },
  已修订: {
    badge: "bg-amber-50 text-amber-700 border-amber-200",
    dot: "#D97706", // Revised
  },
  已废止: {
    badge: "bg-red-50 text-red-700 border-red-200",
    dot: "#DC2626", // Expired
  },
  未确认: {
    badge: "bg-slate-50 text-slate-600 border-slate-200",
    dot: "#64748B", // 中性变体（DESIGN.md Neutral & Mode Tokens「Neutral Badge Variant」，2026-11-09 入约）
  },
};

const LABELS: Record<string, string> = {
  现行有效: "现行有效",
  已修订: "已修订",
  已废止: "已废止",
  未确认: "时效待确认",
};

const style = computed(() => STYLES[props.status] ?? STYLES["未确认"]);
const label = computed(() => LABELS[props.status] ?? "时效待确认");
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 font-medium"
    :class="style.badge"
    data-testid="validity-badge"
  >
    <span
      data-testid="validity-dot"
      class="inline-block h-1.5 w-1.5 rounded-full"
      :style="{ backgroundColor: style.dot }"
    />
    <span>{{ label }}</span>
  </span>
</template>
