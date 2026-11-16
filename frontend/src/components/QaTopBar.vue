<script setup lang="ts">
/**
 * QaTopBar：问答页固定顶栏（007 T004，FR-001/002/004）。
 *
 * 形态对齐 design-reference ai/code.html 顶栏 + HomePage 既有裁决口径
 * （LEARNINGS 006：导航文案「智能政策问答」为用户裁决产物，不采用设计图
 * 「AI 政策问答」）：
 * - 声明条：复用 DisclaimerBar variant="page" + right 插槽
 *   （更新日期=site-footer.baselineDate 日期部分、已收录=total prop 真实计数）
 * - 品牌区：gavel 方块 + 名称 + 「非官方 · 毕业与求职项目」徽章 + PRD 副标
 * - 导航三项：当前页高亮（aria-current）
 * - 域切换：跳 /policies?category=（004 契约既有参数，政策库筛选联动）
 * - 头像：纯 person 图标（无登录语义，预审表 R10）
 * 无明暗切换（宪法 D6 仅亮色）、无 GitHub（对齐 footer 开源不可点决议，R9）。
 */
import DisclaimerBar from "./DisclaimerBar.vue";
import { qaNavItems, qaDomainItems, QA_TAGLINE } from "../config/qa-topbar";
import { siteFooter } from "../config/site-footer";
import { linkNavigate } from "../router";

withDefaults(
  defineProps<{
    /** 当前路径（高亮判定；由 QaPage 传 window.location.pathname） */
    currentPath?: string;
    /** 已收录真实计数（/policies 接口 total；0=未加载，隐藏计数点） */
    total?: number;
  }>(),
  { currentPath: "", total: 0 },
);

/** baselineDate「数据校验基准日：2026-11-11」→ 日期部分 */
const updatedAt = siteFooter.baselineDate.split("：")[1] ?? siteFooter.baselineDate;
</script>

<template>
  <header
    data-testid="qa-topbar"
    class="fixed top-0 z-50 w-full border-b border-slate-200 bg-white/95 backdrop-blur-md"
  >
    <!-- 声明条（page 变体：slate-100 底；宪法 IV 非官方声明） -->
    <DisclaimerBar variant="page">
      <template #right>
        <p class="flex items-center gap-4 font-mono text-xs text-slate-600">
          <span class="inline-flex items-center gap-1">
            <span class="h-1.5 w-1.5 rounded-full bg-[#006398]" aria-hidden="true"></span>
            更新日期：{{ updatedAt }}
          </span>
          <span
            v-if="total > 0"
            data-testid="qa-topbar-total"
            class="inline-flex items-center gap-1"
          >
            <span class="h-1.5 w-1.5 rounded-full bg-[#1E40AF]" aria-hidden="true"></span>
            已收录：{{ total }} 份
          </span>
        </p>
      </template>
    </DisclaimerBar>

    <!-- 品牌区 + 导航 + 域切换 + 头像 -->
    <div class="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
      <div class="flex items-center gap-3">
        <span
          class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#1E40AF] text-white shadow-sm"
          aria-hidden="true"
        >
          <span class="material-symbols-outlined text-[24px]">gavel</span>
        </span>
        <div class="flex flex-col">
          <span class="flex items-center gap-2">
            <span class="text-base font-semibold tracking-tight text-[#1E40AF]">
              郑州政策问答
            </span>
            <span class="rounded bg-blue-50 px-1.5 py-1 font-mono text-[11px] text-slate-600">
              非官方 · 毕业与求职项目
            </span>
          </span>
          <span class="hidden text-xs text-slate-500 sm:inline">{{ QA_TAGLINE }}</span>
        </div>
      </div>

      <div class="flex items-center gap-4">
        <nav class="hidden items-center gap-6 text-sm lg:flex" aria-label="站内导航">
          <template v-for="item in qaNavItems" :key="item.path">
            <span
              v-if="currentPath === item.path"
              data-testid="qa-topbar-nav"
              class="font-semibold text-[#1E40AF]"
              aria-current="page"
            >{{ item.label }}</span>
            <a
              v-else
              data-testid="qa-topbar-nav"
              :href="item.path"
              class="text-slate-600 transition-colors hover:text-slate-900"
              @click="linkNavigate($event, item.path)"
            >{{ item.label }}</a>
          </template>
        </nav>

        <!-- 域切换（设计图 pill 组；跳政策库对应域筛选） -->
        <div class="hidden items-center rounded-xl bg-slate-100 p-1 md:flex">
          <a
            v-for="d in qaDomainItems"
            :key="d.domain"
            data-testid="qa-topbar-domain"
            :href="`/policies?category=${encodeURIComponent(d.domain)}`"
            class="rounded px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-white hover:text-slate-900"
            @click="linkNavigate($event, `/policies?category=${encodeURIComponent(d.domain)}`)"
          >{{ d.label }}</a>
        </div>

        <!-- 头像：纯图标（R10） -->
        <span
          data-testid="qa-topbar-avatar"
          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1E40AF]"
          aria-hidden="true"
        >
          <span class="material-symbols-outlined text-[18px] text-white">person</span>
        </span>
      </div>
    </div>
  </header>
</template>
