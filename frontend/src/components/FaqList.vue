<script setup lang="ts">
/**
 * FaqList：高频问题列表（005 T005，FR-003/006）。
 * 配置驱动：渲染 homeConfig.faq（附录 A 子集 12 条）。
 * 事件：点击 → question（跳 /qa?q= 自动提问）。
 * 视觉：DESIGN.md §Buttons Prompt Presets（幽灵卡：浅边框 + 尾箭头）。
 */
import type { FaqItem } from "../config/home-config";

defineProps<{ items: readonly FaqItem[] }>();
const emit = defineEmits<{ question: [text: string] }>();
</script>

<template>
  <ul class="grid grid-cols-1 gap-3 md:grid-cols-2">
    <li v-for="item in items" :key="item.id">
      <button
        type="button"
        data-testid="faq-item"
        class="group flex w-full items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-4 py-3 text-left text-sm text-slate-700 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-[#1D4ED8]"
        @click="emit('question', item.question)"
      >
        <span class="min-w-0">{{ item.question }}</span>
        <span
          class="material-symbols-outlined shrink-0 text-[18px] text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-[#1E40AF]"
          aria-hidden="true"
        >arrow_forward</span>
      </button>
    </li>
  </ul>
</template>
