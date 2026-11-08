<script setup lang="ts">
/**
 * PolicyLibrary：政策库页（004 T004，FR-001/002/008 + AC-F5-01）。
 *
 * 视觉：DESIGN.md §CategoryFilterMatrix（三域矩阵+状态开关）+ §PolicyStatusBadge
 * + stitch-export/_2（filter chips 带计数 / 多维筛选面板 / 表格列 / 声明顶栏）。
 * D8 混合：表格用 Element Plus 基底（本地导入，不注册全局插件），筛选器自绘；
 * 时效角标复用 001 ValidityBadge（D5 全站一致）。
 * 契约：contracts/policy-library-api.md §1；005 契约：?category= 预选分类。
 */
import { onMounted, ref } from "vue";
import { ElInput, ElPagination, ElTable, ElTableColumn } from "element-plus";
import ValidityBadge from "../components/ValidityBadge.vue";
import { linkNavigate } from "../router";
import { getSearchParam } from "../lib/url-param";

type ListItem = {
  doc_no: string;
  title: string;
  issuing_org: string;
  publish_date: string;
  validity_status: string;
  policy_level: string;
};

const CATEGORIES = ["all", "公积金", "医保", "落户"] as const;
const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  all: "全部",
  公积金: "公积金",
  医保: "医保",
  落户: "落户",
};
const VALIDITIES = [
  { value: "current", label: "现行有效" },
  { value: "repealed", label: "已废止" },
  { value: "all", label: "全部时效" },
] as const;

/** 005 契约：/policies?category=公积金 → 预选分类（时效仍默认现行有效） */
function initialCategory(): (typeof CATEGORIES)[number] {
  const v = getSearchParam("category");
  if (v === null || v === "") return "all";
  return CATEGORIES.includes(v as (typeof CATEGORIES)[number]) ? (v as (typeof CATEGORIES)[number]) : "all";
}

/** 005 T009：/policies?keyword=提取 → 预填搜索框（004 契约 §3 既有参数，URL 读取由 005 补） */
function initialKeyword(): string {
  const v = getSearchParam("keyword");
  return (v ?? "").slice(0, 100); // 与接口钳制同口径
}

/** 005 T009：/policies?validity=all → 预选时效（子类跳转裁决口径；非法值回落 current） */
function initialValidity(): (typeof VALIDITIES)[number]["value"] {
  const v = getSearchParam("validity");
  if (v === null) return "current";
  return VALIDITIES.some((x) => x.value === v) ? (v as (typeof VALIDITIES)[number]["value"]) : "current";
}

/** 审查三轮 #2：?page=N 恢复（筛选回写 URL 后 F5 恢复页码；非法回落 1） */
function initialPage(): number {
  const v = getSearchParam("page");
  if (v === null || v === "") return 1;
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

const category = ref<(typeof CATEGORIES)[number]>(initialCategory());
const validity = ref<(typeof VALIDITIES)[number]["value"]>(initialValidity());
const page = ref(initialPage());
const keyword = ref(initialKeyword());
const items = ref<ListItem[]>([]);
const total = ref(0);
const outOfRange = ref(false);
const counts = ref<Record<(typeof CATEGORIES)[number], number>>({
  all: 0, 公积金: 0, 医保: 0, 落户: 0,
});
const error = ref("");
/** 竞态守卫：后发请求先回时丢弃过期响应（审查：筛选连点错序覆盖） */
let fetchSeq = 0;

function buildListUrl(cat: string, val: string, p: number): string {
  let url = `/policies?category=${encodeURIComponent(cat)}` +
    `&validity=${encodeURIComponent(val)}&page=${p}&page_size=20`;
  if (keyword.value.trim()) {
    url += `&keyword=${encodeURIComponent(keyword.value.trim())}`;
  }
  return url;
}

async function fetchList(): Promise<void> {
  const seq = ++fetchSeq;
  try {
    // 韧性：8s 超时（与 002 检索 8s 同口径）
    const res = await fetch(
      buildListUrl(category.value, validity.value, page.value),
      { signal: AbortSignal.timeout(8000) },
    );
    const data = (await res.json()) as {
      items: ListItem[]; total: number; out_of_range: boolean;
    };
    if (seq !== fetchSeq) return; // 过期响应丢弃
    if (!res.ok) {
      error.value = "加载失败，请稍后重试";
      return;
    }
    items.value = data.items;
    total.value = data.total;
    outOfRange.value = data.out_of_range;
    error.value = "";
  } catch {
    if (seq !== fetchSeq) return;
    error.value = "加载失败，请稍后重试";
  }
}

/** chips 计数（_2 参考形态）：各分类在现行时效口径下的总数 */
async function fetchCounts(): Promise<void> {
  const vals = await Promise.all(CATEGORIES.map(async (c) => {
    const res = await fetch(`/policies?category=${encodeURIComponent(c)}` +
      `&validity=${encodeURIComponent(validity.value)}&page_size=1`);
    if (!res.ok) return 0;
    return ((await res.json()) as { total: number }).total;
  }));
  CATEGORIES.forEach((c, i) => {
    counts.value[c] = vals[i];
  });
}

onMounted(() => {
  void fetchList();
  void fetchCounts();
});

/** 审查三轮 #2：筛选/分页变化 replaceState 同步 URL（F5/前进后退按 URL 恢复，
 *  状态不静默丢失；key 重挂载机制下 popstate 重跑 setup 即恢复） */
function syncUrl(): void {
  const q = new URLSearchParams();
  if (category.value !== "all") q.set("category", category.value);
  if (validity.value !== "current") q.set("validity", validity.value);
  if (page.value > 1) q.set("page", String(page.value));
  if (keyword.value.trim()) q.set("keyword", keyword.value.trim());
  const qs = q.toString();
  window.history.replaceState({}, "", "/policies" + (qs ? "?" + qs : ""));
}

function selectCategory(c: (typeof CATEGORIES)[number]): void {
  if (category.value === c) return;
  category.value = c;
  page.value = 1;
  syncUrl();
  void fetchList();
}

function selectValidity(v: (typeof VALIDITIES)[number]["value"]): void {
  if (validity.value === v) return;
  validity.value = v;
  page.value = 1;
  syncUrl();
  void fetchList();
  void fetchCounts();
}

function doSearch(): void {
  page.value = 1;
  syncUrl();
  void fetchList();
}

function changePage(): void {
  syncUrl();
  void fetchList();
}
</script>

<style>
/* L3 a11y（axe color-contrast）：EP 表头默认灰 #909399 对白底仅 3.07:1，
   覆盖为 slate-600 #475569（7.6:1 ≥ 4.5），与设计系统中性色一致 */
.el-table th.el-table__cell {
  color: #475569;
}
</style>

<template>
  <div class="min-h-screen bg-slate-50">
    <!-- 非官方声明顶栏（FR-008；文案与 _2 参考同源） -->
    <div class="bg-slate-100 px-6 py-1.5 text-[12px] text-slate-600">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p class="font-medium">
          非官方声明：本平台系学术与求职研发项目，数据供参考检索，具体经办以郑州市行政机构正式发布为准。
        </p>
        <!-- 审查 7：标签随时效口径动态（all/repealed 下「现行」失真） -->
        <span class="font-mono text-[11px]">
          已收录：{{ total }} 份{{
            validity === "current" ? "现行政策条目" : validity === "repealed" ? "废止政策条目" : "政策条目（含未确认）"
          }}
        </span>
      </div>
    </div>

    <main class="mx-auto max-w-7xl px-6 py-6">
      <h1 class="mb-4 text-[20px] font-semibold leading-7 text-slate-900">
        政策知识库
      </h1>

      <!-- 多维筛选面板（自绘，D8）：分类 chips 带计数 + 时效状态开关。
           用户裁决 2026-11-08：移动端适配暂缓，仅兼容 ≥768px，面板恒显 -->
      <section
        data-testid="filter-panel"
        class="mb-4 rounded-lg border border-slate-200 bg-white p-4"
      >
        <div class="mb-2 flex items-center gap-1.5 text-[13px] text-slate-500">
          <span class="material-symbols-outlined text-[18px] text-[#1E40AF]">filter_list</span>
          分类筛选
        </div>
        <div data-testid="filter-chips" class="flex flex-wrap items-center gap-2">
          <button
            v-for="c in CATEGORIES"
            :key="c"
            type="button"
            data-testid="category-chip"
            class="rounded border px-3 py-1 text-[13px] font-medium transition-colors"
            :class="category === c
              ? 'border-[#1E40AF] bg-[#1E40AF] text-white'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'"
            @click="selectCategory(c)"
          >
            {{ CATEGORY_LABELS[c] }} ({{ counts[c] }})
          </button>
        </div>

        <div class="mb-2 mt-4 flex items-center gap-1.5 text-[13px] text-slate-500">
          时效状态
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="v in VALIDITIES"
            :key="v.value"
            type="button"
            data-testid="validity-chip"
            class="flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2.5 py-0.5 text-[13px] font-medium transition-colors"
            :class="validity === v.value
              ? 'border-[#1E40AF] bg-[#1E40AF] text-white'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'"
            @click="selectValidity(v.value)"
          >
            <span
              v-if="v.value === 'current'"
              class="inline-block h-1.5 w-1.5 rounded-full bg-[#059669]"
            />
            <span
              v-else-if="v.value === 'repealed'"
              class="inline-block h-1.5 w-1.5 rounded-full bg-[#DC2626]"
            />
            {{ v.label }}
          </button>
        </div>

        <!-- 列表内搜索（T010，FR-005；EP 输入组件基底，D8） -->
        <div class="mt-4 flex max-w-md items-center gap-2">
          <el-input
            v-model="keyword"
            data-testid="search-input"
            placeholder="搜索政策标题或发文字号"
            clearable
            @keyup.enter="doSearch"
          />
          <button
            type="button"
            data-testid="search-btn"
            class="shrink-0 whitespace-nowrap rounded border border-[#1E40AF] px-2.5 py-0.5 text-[13px] font-medium text-[#1E40AF] hover:bg-[#1E40AF] hover:text-white"
            @click="doSearch"
          >
            搜索
          </button>
        </div>
      </section>

      <!-- 列表（EP 表格基底，D8）：FR-001 五要素；overflow-x-auto 包裹
           （T012：窄屏容器内横向滚动，页面无横向滚动） -->
      <section class="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div class="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
          <span class="text-[14px] font-semibold text-slate-900">政策条例清单目录</span>
          <span class="font-mono text-[11px] text-slate-500">共匹配 {{ total }} 条</span>
        </div>
        <div data-testid="table-wrap" class="overflow-x-auto">
        <el-table :data="items" style="width: 100%">
          <el-table-column label="时效状态" width="130">
            <template #default="{ row }">
              <ValidityBadge :status="row.validity_status" />
            </template>
          </el-table-column>
          <el-table-column label="政策标题" min-width="280">
            <template #default="{ row }">
              <a
                data-testid="row-title-link"
                class="font-medium text-slate-900 hover:text-[#1D4ED8]"
                :href="'/policies/' + encodeURIComponent(row.doc_no)"
                @click="linkNavigate($event, '/policies/' + encodeURIComponent(row.doc_no))"
              >
                {{ row.title }}
              </a>
              <span
                data-testid="level-badge"
                class="ml-1.5 inline-block rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 align-middle font-mono text-[11px] font-semibold leading-4 text-slate-600"
              >
                {{ row.policy_level }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="发文字号" width="200">
            <template #default="{ row }">
              <span data-testid="row-docno" class="font-mono text-[12px] text-slate-600">
                {{ row.doc_no }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="发文机关" width="200">
            <template #default="{ row }">
              <span class="text-[13px] text-slate-700">{{ row.issuing_org }}</span>
            </template>
          </el-table-column>
          <el-table-column label="发布日期" width="120">
            <template #default="{ row }">
              <span class="font-mono text-[12px] text-slate-600">{{ row.publish_date }}</span>
            </template>
          </el-table-column>
          <template #empty>
            <div class="py-8 text-center text-[13px] text-slate-500">
              {{ error || (keyword.trim() ? "未找到匹配的政策文件" : "该条件下暂无政策文件") }}
            </div>
          </template>
        </el-table>
        </div>

        <!-- 分页（T009，FR-004；EP 分页基底，D8）+ 越界提示 -->
        <div class="flex flex-col items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 md:flex-row">
          <span v-if="outOfRange" class="text-[12px] text-amber-700">
            页码超出范围，已回到最后一页
          </span>
          <span v-else class="text-[12px] text-slate-500">每页显示 20 条</span>
          <el-pagination
            v-model:current-page="page"
            :page-size="20"
            :total="total"
            layout="prev, pager, next"
            background
            @current-change="changePage"
          />
        </div>
      </section>
    </main>
  </div>
</template>
