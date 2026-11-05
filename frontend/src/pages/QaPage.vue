<script setup lang="ts">
/**
 * QaPage：问答页（FR-002/007/009 呈现）。
 *
 * 布局参考 stitch-export/_3（主区对话流 + 右侧 rail）。
 * - 对话流：ChatStream（三层容器 + 打字机 + 状态块渲染）
 * - 引用侧栏：占位（侧栏组件归 003）
 * - 契约 §1a：?q= 入口参数自动填入并提交
 */
import { computed } from "vue";
import ChatStream from "../components/ChatStream.vue";

/** 契约 §1a：?q= 解析（MVP 无 router，直接读 location.search） */
const initialQuestion = computed(() => {
  const m = /[?&]q=([^&]+)/.exec(window.location.search);
  if (!m) return "";
  try {
    return decodeURIComponent(m[1]); // 审查 M-9：畸形 % 序列防渲染崩
  } catch {
    return "";
  }
});
</script>

<template>
  <div class="qa-page mx-auto max-w-6xl px-4 py-8">
    <header class="mb-6">
      <h1 class="text-2xl font-bold text-slate-900">郑州政策问答</h1>
      <p class="mt-1 text-sm text-slate-500">
        公积金 / 医保 / 落户政策，答案带官方原文溯源与时效状态
      </p>
    </header>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <!-- 主区：对话流（_3 主区布局） -->
      <main class="lg:col-span-8">
        <ChatStream :initial-question="initialQuestion" />
      </main>

      <!-- 右侧 rail：引用侧栏占位（003 交付；_3 右侧 metadata rail 位置） -->
      <aside class="lg:col-span-4">
        <div
          data-testid="qa-citation-rail"
          class="sticky top-8 rounded-xl bg-white p-4 shadow-sm"
        >
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[20px] text-blue-800">format_quote</span>
            <h2 class="text-sm font-bold text-slate-800">引用侧栏</h2>
          </div>
          <p class="mt-2 text-sm text-slate-400">
            点击答案中的 [n] 标记查看政策原文条款（003 交付）
          </p>
        </div>
      </aside>
    </div>
  </div>
</template>
