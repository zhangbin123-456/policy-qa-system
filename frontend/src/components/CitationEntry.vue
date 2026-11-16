<script setup lang="ts">
/**
 * CitationEntry：单引用条目卡片（T003，FR-001/005/006）。
 *
 * 结构对照 DESIGN.md §CitationDrawer + 样本 ai/code.html citation-card：
 * 序号徽章 + 文号（D7 等宽）→ 标题 → 条款定位条 → excerpt 高亮
 * （light yellow/amber，§CitationDrawer「exact clause highlighted in light
 * yellow/amber」）→ 官方链接/链接不可用态。
 * 007 T008 升级（FR-007/008/009）：头部「政策原件条款」标签徽章、
 * 「权威法规原文节录」标签、「官方规章数据库核验无误」行
 * （guard_ok=true 才显示——citation-guard 无警示时由 CitationSidebar 传 true；
 *  有警示 MUST NOT 显示）、链接文案「查阅官方印发红头文件」。
 * 时效角标复用 ValidityBadge（001 契约 §5 文案与语义）。
 */
import { computed, ref, watch } from "vue";
import ValidityBadge from "./ValidityBadge.vue";
import type { CitationRef } from "../lib/citation-guard";

const props = defineProps<{
  entry: CitationRef;
  /** 007 T008：引用校验无异常（guard 无警示）才渲染核验行 */
  guard_ok?: boolean;
}>();

// ---- excerpt 折叠：阈值前后各约 100 字（spec Edge Cases；可展开） ----
const COLLAPSE_FRONT = 100;
const COLLAPSE_BACK = 100;
const COLLAPSE_THRESHOLD = 240;

const expanded = ref(false);
// 审查 #10：条目变化（跨轮同 key 复用实例）时重置展开态，不跨轮泄漏
watch(
  () => props.entry,
  () => {
    expanded.value = false;
  },
);
const excerptText = computed(() => props.entry.excerpt ?? "");
const collapsible = computed(() => excerptText.value.length > COLLAPSE_THRESHOLD);
const displayText = computed(() => {
  if (!collapsible.value || expanded.value) return excerptText.value;
  return (
    excerptText.value.slice(0, COLLAPSE_FRONT) +
    "……" +
    excerptText.value.slice(-COLLAPSE_BACK)
  );
});
</script>

<template>
  <div
    data-testid="citation-entry"
    class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
  >
    <!-- 头部：序号徽章 + 文号（等宽） + 「政策原件条款」标签 + 时效角标 -->
    <div class="flex items-start justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <span
          data-testid="citation-entry-n"
          class="inline-flex h-5 w-5 items-center justify-center rounded bg-blue-800 font-mono text-xs font-bold text-white"
        >
          {{ entry.n }}
        </span>
        <span
          data-testid="citation-clause-badge"
          class="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-blue-800"
        >
          政策原件条款
        </span>
        <span class="font-mono text-xs text-slate-500">{{ entry.policy_doc_no }}</span>
      </div>
      <ValidityBadge :status="entry.validity_status" />
    </div>

    <!-- 标题 -->
    <h3 class="mt-2 text-sm font-bold leading-snug text-slate-900">
      《{{ entry.title }}》
    </h3>

    <!-- 元信息行（002 契约 v1.5：发文机关 · 施行日期，D7 等宽，审计 #5 列报裁决） -->
    <div
      v-if="entry.issuing_org || entry.publish_date"
      data-testid="citation-meta"
      class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500"
    >
      <span v-if="entry.issuing_org" class="font-mono">{{ entry.issuing_org }}</span>
      <span v-if="entry.issuing_org && entry.publish_date" aria-hidden="true">·</span>
      <span v-if="entry.publish_date" class="font-mono">{{ entry.publish_date }} 施行</span>
    </div>

    <!-- 条款定位条（D7：条款号等宽） -->
    <div
      v-if="entry.clause"
      data-testid="citation-clause"
      class="mt-2 flex items-center gap-1.5 rounded bg-slate-50 px-2.5 py-1.5 text-xs text-sky-700"
    >
      <span class="material-symbols-outlined text-[16px]">bookmark</span>
      <span class="font-mono font-medium">{{ entry.clause }}</span>
    </div>

    <!-- 原文节录（命中高亮：amber 浅黄，§CitationDrawer；007 加「权威法规原文节录」标签） -->
    <div v-if="excerptText" class="mt-2 rounded border border-amber-200 bg-amber-50 px-3 py-2">
      <p
        data-testid="citation-excerpt-label"
        class="mb-1 text-xs font-semibold text-blue-800"
      >
        权威法规原文节录：
      </p>
      <p
        data-testid="citation-excerpt"
        class="font-mono text-[13px] leading-relaxed text-slate-700"
      >
        {{ displayText }}
      </p>
      <button
        v-if="collapsible"
        data-testid="citation-excerpt-expand"
        type="button"
        class="mt-1 text-xs font-medium text-sky-700 hover:text-sky-900"
        @click="expanded = !expanded"
      >
        {{ expanded ? "收起" : "展开全文" }}
      </button>
    </div>

    <!-- 官方链接 / 链接不可用（FR-005：降级保原文可见，本框不依赖链接） -->
    <div class="mt-2 flex items-center justify-between">
      <!-- 007 T008：引用校验无异常才显示（FR-008） -->
      <span
        v-if="props.guard_ok"
        data-testid="citation-verified"
        class="inline-flex items-center gap-1 text-xs text-slate-500"
      >
        <span class="material-symbols-outlined text-[15px] text-[#00563A]" aria-hidden="true">
          verified
        </span>
        官方规章数据库核验无误
      </span>
      <span v-else aria-hidden="true"></span>
      <a
        v-if="entry.source_url"
        data-testid="citation-entry-link"
        :href="entry.source_url"
        target="_blank"
        rel="noopener"
        class="inline-flex items-center gap-1 text-sm font-medium text-sky-700 hover:text-sky-900"
      >
        查阅官方印发红头文件
        <span class="material-symbols-outlined text-[14px]">open_in_new</span>
      </a>
      <span
        v-else
        data-testid="citation-entry-link-unavailable"
        class="inline-flex items-center gap-1 text-sm text-slate-400"
      >
        <span class="material-symbols-outlined text-[14px]">link_off</span>
        链接不可用
      </span>
    </div>
  </div>
</template>
