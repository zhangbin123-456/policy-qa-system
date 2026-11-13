<script setup lang="ts">
/**
 * CategoryCard：分类卡片（005 T005，FR-004/005；006 用户验收反馈改造）。
 * 配置驱动：图标 + 域徽章（N 份规范性文件）+ 简介 + 核心经办分类词表 +
 * 快速提问条。形态对齐 _1 三域卡片。
 * 事件：卡片/标题点击 → category（跳 /policies?category=）；子类点击 →
 * subcategory（跳 /policies?keyword=，005 契约，.stop 不冒泡）；快速提问 →
 * question（跳 /qa?q= 自动提问，FR-002 口径）。
 * 视觉：DESIGN.md Level 1 卡片（白面板 + 1px 边框）+ 8pt 网格；图标 D10。
 */
import type { CategoryConfig } from "../config/home-config";

defineProps<{ category: CategoryConfig }>();
const emit = defineEmits<{
  category: [name: string];
  subcategory: [word: string];
  question: [text: string];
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
    class="relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md"
    @click="emit('category', category.name)"
  >
    <!-- 设计图背景装饰大图标（opacity-5，D4 克制不抢层级） -->
    <span
      class="pointer-events-none absolute -bottom-6 -right-6 opacity-5"
      aria-hidden="true"
    >
      <span class="material-symbols-outlined text-[160px] text-[#1E40AF]">
        {{ category.icon }}
      </span>
    </span>

    <div>
      <!-- 头部：图标块 + 域文件数徽章 -->
      <div class="mb-4 flex items-center justify-between">
        <span
          class="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-[#1E40AF] shadow-sm"
          aria-hidden="true"
        >
          <span class="material-symbols-outlined text-[26px]">{{ category.icon }}</span>
        </span>
        <span
          class="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600"
        >
          <span class="h-2 w-2 rounded-full bg-[#1E40AF]" aria-hidden="true"></span>
          {{ category.fileCount }} 份规范性文件
        </span>
      </div>

      <!-- 标题（真实 button：键盘可达，.stop 防双重 emit） -->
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

      <!-- 简介（设计图文案） -->
      <p class="mb-4 mt-2 text-sm leading-relaxed text-slate-500">
        {{ category.description }}
      </p>

      <!-- 核心经办分类（设计图 label + 词表 chip；行为保持 005 契约跳政策库） -->
      <div class="mb-4">
        <span class="mb-2 block text-xs text-slate-500">核心经办分类</span>
        <ul class="flex flex-wrap gap-1.5" aria-label="子类入口">
          <li v-for="sub in category.subcategories" :key="sub">
            <button
              type="button"
              data-testid="subcategory-entry"
              class="rounded bg-slate-100 px-2 py-1 text-sm text-slate-700 transition-colors hover:bg-slate-200 hover:text-[#1D4ED8]"
              @click.stop="emit('subcategory', sub)"
            >
              {{ sub }}
            </button>
          </li>
        </ul>
      </div>
    </div>

    <!-- 快速提问条（设计图底部条：问题 + 箭头按钮 → /qa 提问） -->
    <div
      class="-mx-6 -mb-6 flex items-center justify-between rounded-b-xl bg-slate-50 px-6 py-3"
    >
      <span class="text-sm font-medium text-slate-600">
        快速提问：{{ category.quickQuestion }}
      </span>
      <button
        type="button"
        data-testid="quick-ask-btn"
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-[#1E40AF] shadow-sm transition-colors hover:bg-[#1E40AF] hover:text-white"
        aria-label="快速提问"
        @click.stop="emit('question', category.quickQuestion)"
      >
        <span class="material-symbols-outlined text-[18px]">arrow_forward</span>
      </button>
    </div>
  </div>
</template>
