<script setup lang="ts">
/**
 * SiteFooter：全站 footer（006 T008，FR-003；main.ts 全局挂载，4 页共享）。
 *
 * 形态对齐 _1 footer：4 列网格（品牌 col-span-2 / 权威直达信源 / 研发与合规声明）
 * + 底行（版权 + 数据校验基准日）。数据=config/site-footer.ts + official-links.ts。
 * 标签胶囊用真实评测口径（95.5%/100%，FR-001 数值一致，不用设计图虚构值）。
 */
import { siteFooter } from "../config/site-footer";
import { officialLinks } from "../config/official-links";
</script>

<template>
  <footer class="w-full bg-white shadow-[0_1px_8px_rgba(0,0,0,0.04)]">
    <div class="mx-auto max-w-7xl px-6 py-10">
      <div class="mb-4 grid grid-cols-1 gap-4 md:grid-cols-4">
        <!-- 品牌列（col-span-2） -->
        <div class="flex flex-col gap-2 md:col-span-2">
          <div class="flex items-center gap-2">
            <span class="material-symbols-outlined text-[22px] text-[#1E40AF]" aria-hidden="true">
              assured_workload
            </span>
            <span class="text-base font-semibold text-slate-900">郑州本地政策 AI 问答平台</span>
          </div>
          <p class="max-w-lg text-sm leading-relaxed text-slate-500">
            本系统基于检索增强生成（RAG）范式，收录郑州市住房公积金管理中心、郑州市医疗保障局、
            郑州市公安局公开行政规章与官方问答。为个人科研成果演示作品，
            不代表郑州市各级人民政府立场。
          </p>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <span class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
              检索命中率 95.5%
            </span>
            <span class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
              过期政策拦截 100%
            </span>
            <span class="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
              开箱即用 · 免登免密
            </span>
          </div>
        </div>

        <!-- 权威直达信源列 -->
        <div class="flex flex-col gap-1">
          <span class="mb-1 text-base font-semibold text-slate-900">权威直达信源</span>
          <a
            v-for="item in officialLinks"
            :key="item.name"
            data-testid="footer-source-link"
            class="flex items-center gap-1 text-sm text-slate-500 transition-colors hover:text-[#1E40AF]"
            :href="item.url"
            rel="noreferrer"
            target="_blank"
          >
            <span class="material-symbols-outlined text-[12px] share-icon" aria-hidden="true">open_in_new</span>
            {{ item.name }}
          </a>
        </div>

        <!-- 研发与合规声明列 -->
        <div class="flex flex-col gap-1">
          <span class="mb-1 text-base font-semibold text-slate-900">研发与合规声明</span>
          <template v-for="link in siteFooter.links" :key="link.label">
            <a
              v-if="link.url"
              data-testid="footer-decl-link"
              class="text-sm text-slate-500 transition-colors hover:text-[#1E40AF]"
              :href="link.url"
            >{{ link.label }}</a>
            <span
              v-else
              data-testid="footer-decl-text"
              class="text-sm text-slate-500"
            >{{ link.label }}</span>
          </template>
        </div>
      </div>

      <!-- 底行 -->
      <div
        class="flex flex-col items-center justify-between gap-2 border-t border-slate-100 pt-4 text-sm text-slate-500 md:flex-row"
      >
        <p>{{ siteFooter.copyright }}</p>
        <p class="font-mono text-xs">{{ siteFooter.baselineDate }}</p>
      </div>
    </div>
  </footer>
</template>

<style lang="css" scoped>
.share-icon {
  font-size: 18px;
}
</style>
