<script setup lang="ts">
/**
 * HomePage：分类导航首页（005 T004，FR-001/007 呈现，AC-F4-01 六要素）。
 *
 * 六要素：① 固定"非官方产品"声明条（含数据日期+收录数状态点）
 * ② 大搜索框（占位文案 = home-config）③ 三分类卡片（CategoryCard）
 * ④ 高频问题区（006 T009：20 题 QuestionGrid）⑤ 政策库入口（nav + hero 快捷卡）
 * ⑥ 数据更新日期（GET /policies/meta，失败/null → "暂无数据"）。
 * 006 T010 对齐 _1：hero 热搜快捷按钮组 / 三域卡片标题副标 /
 * metrics 看板 + 官方直达接入（设计图区块顺序）。
 *
 * 跳转（页面级组件直接 navigate，无父层接 emit）：
 * 搜索/FAQ → /qa?q=；卡片 → /policies?category=；子类 → /policies?keyword=。
 * 视觉：DESIGN.md（Slate 画布 / 白面板 / 1px 边框 / 8pt 网格 / Primary #1E40AF）
 * + _1 样本形态（固定 header 声明条 + hero 搜索区 + 三卡片矩阵）；
 * D9 仅中文；D10 Material Symbols。
 */
import { onMounted, ref } from "vue";
import CategoryCard from "../components/CategoryCard.vue";
import DisclaimerBar from "../components/DisclaimerBar.vue";
import MetricsBoard from "../components/MetricsBoard.vue";
import OfficialLinks from "../components/OfficialLinks.vue";
import QuestionGrid from "../components/QuestionGrid.vue";
import { homeConfig } from "../config/home-config";
import { demoQuestions } from "../config/demo-questions";
import { metrics } from "../config/metrics";
import { officialLinks } from "../config/official-links";
import { fetchTimed } from "../lib/fetch-timeout";
import { isValidQuestion } from "../lib/question";
import { navigate, linkNavigate } from "../router";

/** 006 T010：hero 热搜快捷按钮组（用户验收反馈：仅 3 条，三域各 1） */
const hotQuestions = demoQuestions.filter((q) => [2, 8, 14].includes(q.id));

const lastUpdated = ref("");
/** 四轮 #14：收录数用现行口径（meta.current_total；2026-11-09 用户裁决，
 *  与政策库默认「现行政策条目」一致） */
const currentTotal = ref(0);
const searchText = ref("");
const searchHint = ref("");

onMounted(async () => {
  try {
    // 韧性：8s 超时（与 004 列表/详情同口径；四轮 #21 统一 helper）
    const res = await fetchTimed("/policies/meta");
    if (!res.ok) return; // 失败 → 保持空串，渲染"暂无数据"
    const body = (await res.json()) as { last_updated: string | null; total: number; current_total: number };
    lastUpdated.value = body.last_updated ?? "";
    currentTotal.value = body.current_total ?? 0;
  } catch {
    // 网络错误同样走"暂无数据"
  }
});

/** 搜索提交（FR-002）：空/纯符号 → 提示"请输入政策问题"且不跳转；
 *  四轮 S3：>200 字（程序化赋值绕过 maxlength）→ 提示且不跳转（与 QA 页同口径） */
function onSearchSubmit(): void {
  const q = searchText.value.trim();
  if (!isValidQuestion(q)) {
    searchHint.value = "请输入政策问题";
    return;
  }
  if (q.length > 200) {
    searchHint.value = "问题过长，请精简后重试";
    return;
  }
  searchHint.value = "";
  goQa(q);
}

function goQa(question: string): void {
  navigate("/qa?q=" + encodeURIComponent(question));
}

function goCategory(name: string): void {
  navigate("/policies?category=" + encodeURIComponent(name));
}

function goSubcategory(word: string): void {
  // 2026-11-08 用户裁决：子类跳转带 validity=all——公积金新文件多为「未确认」，
  // 现行口径下贷款/缴存空结果；未确认文件带时效角标可辨（宪法 II）
  navigate("/policies?keyword=" + encodeURIComponent(word) + "&validity=all");
}
</script>

<template>
  <div data-testid="home-page" class="min-h-screen bg-slate-50">
    <!-- ① 固定声明条 + logo/nav（滚动仍可见，宪法 IV） -->
    <header
      data-testid="disclaimer-banner"
      class="fixed top-0 z-50 w-full border-b border-slate-200 bg-white/95 backdrop-blur-md"
    >
      <DisclaimerBar variant="home">
        <template #right>
          <p class="flex items-center gap-4 font-mono text-xs text-slate-600">
            <span class="inline-flex items-center gap-1">
              <span class="h-1.5 w-1.5 rounded-full bg-[#006398]" aria-hidden="true"></span>
              <span data-testid="last-updated">
                更新日期：{{ lastUpdated || "暂无数据" }}
              </span>
            </span>
            <span class="inline-flex items-center gap-1">
              <span class="h-1.5 w-1.5 rounded-full bg-[#1E40AF]" aria-hidden="true"></span>
              <span v-if="currentTotal > 0">已收录：{{ currentTotal }} 份现行政策条目</span>
              <span v-else>已收录：暂无</span>
            </span>
          </p>
        </template>
      </DisclaimerBar>
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <div class="flex items-center gap-3">
          <span class="flex h-10 w-10 items-center justify-center rounded-md bg-[#1E40AF] text-white shadow-sm" aria-hidden="true">
            <span class="material-symbols-outlined text-[24px]">gavel</span>
          </span>
          <div class="flex flex-col">
            <span class="flex items-center gap-2">
              <span class="text-base font-semibold tracking-tight text-[#1E40AF]">郑州政策问答</span>
              <span class="rounded bg-blue-50 px-1 py-1 font-mono text-[11px] text-slate-600">非官方 · 学术研究项目</span>
            </span>
            <span class="hidden text-xs text-slate-500 sm:inline">公积金 · 医保 · 落户政策，官方原文溯源与时效核验</span>
          </div>
        </div>
        <nav class="flex items-center gap-6 text-sm" aria-label="站内导航">
          <span class="font-semibold text-[#1E40AF]" aria-current="page">首页</span>
          <a
            href="/qa"
            class="text-slate-600 transition-colors hover:text-slate-900"
            @click="linkNavigate($event, '/qa')"
          >智能政策问答</a>
          <a
            data-testid="library-entry"
            href="/policies"
            class="text-slate-600 transition-colors hover:text-slate-900"
            @click="linkNavigate($event, '/policies')"
          >政策库</a>
        </nav>
      </div>
    </header>

    <main class="mx-auto max-w-7xl px-6 pb-16 pt-44" style="padding-bottom: 0;">
      <!-- hero：标题 + 副标 + 热搜快捷按钮 + 大搜索框（对齐 _1） -->
      <section class="flex flex-col items-center text-center">
        <h1 class="text-[36px] font-bold tracking-tight text-slate-900">
          郑州本地政策智能问答
        </h1>
        <p class="mt-2 max-w-2xl text-base text-slate-600">
          公积金 / 医保 / 落户 · 官方条款精确溯源 · 时效状态严密审核
        </p>

        <!-- ② 大搜索框（T007 交互：提交跳 /qa?q=，空/纯符号提示） -->
        <form
          class="mt-6 flex w-full max-w-3xl items-center gap-2 rounded-md border border-slate-200 bg-white p-2 shadow-sm"
          @submit.prevent="onSearchSubmit"
        >
          <span class="material-symbols-outlined pl-2 text-[24px] text-[#1E40AF]" aria-hidden="true">search</span>
          <input
            v-model="searchText"
            data-testid="home-search-input"
            type="text"
            maxlength="200"
            class="w-full bg-transparent py-2 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none"
            :placeholder="homeConfig.searchPlaceholder"
            aria-label="搜索政策问题"
          />
          <button
            type="submit"
            data-testid="home-search-btn"
            class="shrink-0 rounded-md bg-[#1E40AF] px-6 py-2 text-base font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            智能研判
          </button>
        </form>
        <p data-testid="search-hint" class="mt-2 h-5 text-sm text-[#ba1a1a]" role="alert">{{ searchHint }}</p>

        <!-- 热搜快捷按钮（_1：搜索框下方，fire label + 底色 pill） -->
        <div class="mt-1 flex max-w-3xl flex-wrap items-center justify-center gap-1.5 text-sm text-slate-500">
          <span class="mr-1 flex items-center gap-1 font-medium">
            <span class="material-symbols-outlined text-[16px] text-[#DC2626]" aria-hidden="true">local_fire_department</span>
            市民高频热搜：
          </span>
          <button
            v-for="q in hotQuestions"
            :key="q.id"
            type="button"
            data-testid="hero-hot-question"
            class="rounded-full bg-slate-200 px-3 py-1 font-mono text-xs text-slate-800 shadow-sm transition-colors hover:bg-slate-300"
            @click="goQa(q.question)"
          >
            {{ q.question }}
          </button>
        </div>
      </section>

      <!-- ③ 三分类卡片（_1 标题「三大政务核心领域知识库」+ 副标） -->
      <section class="mt-12" aria-labelledby="categories-title">
        <h2 id="categories-title" class="text-2xl font-bold text-slate-900">三大政务核心领域知识库</h2>
        <p class="mt-1 text-sm text-slate-500">
          精准索引郑州市住房公积金管理中心、郑州市医疗保障局、市公安局等现行行政规章，
          每份文件均带正式发文字号与废止校验。
        </p>
        <div class="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <CategoryCard
            v-for="cat in homeConfig.categories"
            :key="cat.name"
            :category="cat"
            @category="goCategory"
            @subcategory="goSubcategory"
            @question="goQa"
          />
        </div>
      </section>

      <!-- ④ 20 题网格（QuestionGrid 自带设计图 h2「面试演示与系统必答高频问题集锦」） -->
      <section class="mt-12" aria-labelledby="question-grid-title">
        <QuestionGrid :items="demoQuestions" @question="goQa" />
      </section>
    </main>

    <!-- ⑤ metrics 看板 + 官方直达（设计图顺序：20 题之后；组件自带 max-w-7xl 容器） -->
    <MetricsBoard :items="metrics" />
    <OfficialLinks :items="officialLinks" />
  </div>
</template>
