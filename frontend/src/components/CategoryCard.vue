<script setup lang="ts">
/**
 * CategoryCard：分类卡片（005 T005，FR-004/005）。
 * 配置驱动：分类标题 + 图标 + 子类词表入口。
 * 事件：卡片点击 → category（跳 /policies?category=）；子类点击 → subcategory
 * （跳 /policies?keyword=，.stop 不冒泡成卡片点击）。
 * 视觉：DESIGN.md Level 1 卡片（白面板 + 1px 边框）+ 8pt 网格；图标 D10。
 */
import type { CategoryConfig } from "../config/home-config";

const props = defineProps<{ category: CategoryConfig }>();
const emit = defineEmits<{
  category: [name: string];
  subcategory: [word: string];
}>();

/** 审查 2：键盘事件只响应卡片自身（子类按钮冒泡的 Enter/Space 不触发卡片跳转） */
function onCardKeydown(e: KeyboardEvent): void {
  if (e.target !== e.currentTarget) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault(); // div role=button 无原生按键行为，防 Space 滚动页面
    emit("category", props.category.name);
  }
}
</script>

<template>
  <div
    data-testid="category-card"
    role="button"
    tabindex="0"
    class="cursor-pointer rounded-lg border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
    @click="emit('category', category.name)"
    @keydown="onCardKeydown"
  >
    <div class="flex items-center gap-3">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#1E40AF]"
        aria-hidden="true"
      >
        <span class="material-symbols-outlined text-[26px]">{{ category.icon }}</span>
      </span>
      <h3 class="text-lg font-semibold text-slate-900">{{ category.name }}</h3>
    </div>

    <!-- 子类词表入口（点击跳政策库 keyword 预填；.stop 不冒泡） -->
    <ul class="mt-4 flex flex-wrap gap-2" aria-label="子类入口">
      <li v-for="sub in category.subcategories" :key="sub">
        <button
          type="button"
          data-testid="subcategory-entry"
          class="rounded bg-slate-100 px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-200 hover:text-[#1D4ED8]"
          @click.stop="emit('subcategory', sub)"
        >
          {{ sub }}
        </button>
      </li>
    </ul>
  </div>
</template>
