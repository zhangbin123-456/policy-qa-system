<script setup lang="ts">
/**
 * CategoryCard：分类卡片（005 T005，FR-004/005）。
 * 配置驱动：分类标题 + 图标 + 子类词表入口。
 * 事件：卡片点击 → category（跳 /policies?category=）；子类点击 → subcategory
 * （跳 /policies?keyword=，.stop 不冒泡成卡片点击）。
 * 视觉：DESIGN.md Level 1 卡片（白面板 + 1px 边框）+ 8pt 网格；图标 D10。
 */
import type { CategoryConfig } from "../config/home-config";

defineProps<{ category: CategoryConfig }>();
const emit = defineEmits<{
  category: [name: string];
  subcategory: [word: string];
}>();

/**
 * 审查二轮 #7：卡片根不再 role=button（嵌套真实 button 是 axe
 * nested-interactive serious 违规，且屏幕阅读器把整卡宣报为单按钮）；
 * 卡片级点击保留鼠标交互（cursor-pointer），键盘可达性由子类真实按钮承担。
 */
</script>

<template>
  <div
    data-testid="category-card"
    class="cursor-pointer rounded-md border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
    @click="emit('category', category.name)"
  >
    <div class="flex items-center gap-3">
      <span
        class="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#1E40AF]"
        aria-hidden="true"
      >
        <span class="material-symbols-outlined text-[26px]">{{ category.icon }}</span>
      </span>
      <!-- 审查三轮 #3：标题为真实 button——FR-004 卡片级跳转的键盘可达路径
           （键盘/读屏可触发 category 跳转）；.stop 防与卡片根 @click 双重 emit -->
      <h3 class="text-xl font-semibold text-slate-900">
        <button
          type="button"
          data-testid="category-title-btn"
          class="text-left text-xl font-semibold text-slate-900 hover:text-[#1D4ED8] focus:outline-none"
          @click.stop="emit('category', category.name)"
        >
          {{ category.name }}
        </button>
      </h3>
    </div>

    <!-- 子类词表入口（点击跳政策库 keyword 预填；.stop 不冒泡） -->
    <ul class="mt-4 flex flex-wrap gap-2" aria-label="子类入口">
      <li v-for="sub in category.subcategories" :key="sub">
        <button
          type="button"
          data-testid="subcategory-entry"
          class="rounded bg-slate-100 px-3 py-1 text-sm text-slate-700 transition-colors hover:bg-slate-200 hover:text-[#1D4ED8]"
          @click.stop="emit('subcategory', sub)"
        >
          {{ sub }}
        </button>
      </li>
    </ul>
  </div>
</template>
