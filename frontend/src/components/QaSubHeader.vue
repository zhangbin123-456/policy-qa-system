<script setup lang="ts">
/**
 * QaSubHeader：问答页操作副栏（007 T005，FR-003/005）。
 *
 * 形态对齐 design-reference ai/code.html Operational Sub-Header Bar：
 * - 「免登录游客会话」徽章（仅中文，宪法 D9；预审表 R3 不保留英文 SESSION 标签）
 * - 「多轮记忆 N 轮」徽章（真实会话轮数；0 轮整个徽章不渲染——spec Assumptions）
 * - 「清空重置会话」按钮（中文 confirm → emit reset，由 QaPage 接线清空
 *   对话/会话上下文/引用侧栏）
 * 设计图「基准文号库覆盖率 98.4%」「切换热点业务场景」不做（预审表 R5/R6）。
 */
defineProps<{ turnCount?: number }>();

const emit = defineEmits<{ reset: [] }>();

const CONFIRM_TEXT = "确认清空当前对话上下文并重置多轮记忆吗？";

function onResetClick(): void {
  if (window.confirm(CONFIRM_TEXT)) {
    emit("reset");
  }
}
</script>

<template>
  <section
    data-testid="qa-subheader"
    class="border-b border-slate-100 bg-slate-50 px-6 py-2"
  >
    <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <!-- 免登录游客会话（真实语义：页面级会话，刷新即清） -->
        <span class="inline-flex items-center gap-1.5 rounded bg-white px-2.5 py-1 text-xs">
          <span class="h-2 w-2 rounded-full bg-[#5BB8FE]" aria-hidden="true"></span>
          <span class="text-slate-700">免登录游客会话</span>
        </span>
        <!-- 多轮记忆（真实轮数；0 轮不渲染） -->
        <span
          v-if="(turnCount ?? 0) > 0"
          data-testid="qa-subheader-turns"
          class="inline-flex items-center gap-1 rounded bg-slate-100 px-2.5 py-1 text-xs"
        >
          <span class="material-symbols-outlined text-[15px] text-[#1E40AF]" aria-hidden="true">
            layers
          </span>
          <span class="text-slate-600">多轮记忆：</span>
          <span class="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-[#1E40AF]">
            {{ turnCount }} 轮上下文激活中
          </span>
        </span>
      </div>
      <button
        data-testid="qa-subheader-reset"
        type="button"
        class="flex items-center gap-1 rounded bg-white px-3 py-1.5 text-xs text-slate-600 shadow-sm transition-colors hover:bg-slate-100 hover:text-red-700"
        @click="onResetClick"
      >
        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">restart_alt</span>
        清空重置会话
      </button>
    </div>
  </section>
</template>
