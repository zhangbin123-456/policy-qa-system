<script setup lang="ts">
/**
 * PolicyToc：阅读页正文条款大纲（006 T012，FR-007）。
 *
 * 形态对齐 _3「正文条款大纲」：侧边锚点列表，层级缩进（章 > 节 > 条），
 * 点击 emit locate(id)（PolicyReader 侧 scrollIntoView 到正文块锚点，
 * 交互参照 CitationSidebar.locate 模式）。
 * 数据源=extractToc（PolicyMarkdown.ts，与正文块 id 同源）；空大纲不渲染。
 */
import type { TocItem } from "./PolicyMarkdown";

defineProps<{ items: readonly TocItem[] }>();
const emit = defineEmits<{ locate: [id: string] }>();

/** 层级缩进与字重（章加粗、条缩进最深） */
function levelClass(level: number): string {
  if (level === 1) return "pl-2 font-semibold";
  if (level === 2) return "pl-5";
  return "pl-9 font-mono text-[12px]";
}
</script>

<template>
  <nav
    v-if="items.length > 0"
    data-testid="toc-panel"
    aria-label="正文条款大纲"
    class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
  >
    <h2 class="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
      <span class="material-symbols-outlined text-[18px] text-[#1E40AF]" aria-hidden="true">
        toc
      </span>
      正文条款大纲
    </h2>
    <ul class="space-y-1">
      <li v-for="item in items" :key="item.id">
        <button
          type="button"
          data-testid="toc-entry"
          :data-toc-id="item.id"
          class="w-full rounded px-2 py-1 text-left text-sm text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#1E40AF]"
          :class="levelClass(item.level)"
          @click="emit('locate', item.id)"
        >
          {{ item.label }}
        </button>
      </li>
    </ul>
  </nav>
</template>
