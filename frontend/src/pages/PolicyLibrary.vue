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
import QaTopBar from "../components/QaTopBar.vue";
import ValidityBadge from "../components/ValidityBadge.vue";
import { fetchTimed } from "../lib/fetch-timeout";
import { linkNavigate, LIB_BACK_QUERY_KEY } from "../router";
import { getSearchParam } from "../lib/url-param";

type ListItem = {
  doc_no: string;
  title: string;
  issuing_org: string;
  publish_date: string;
  validity_status: string;
  policy_level: string;
  /** 006 契约 v1.3：溯源操作列「原件」外链 */
  source_url: string;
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

/** 006 契约 v1.2：发文机关筛选（4 大机构 + 其他兜底；与后端 ORG_MAP 同源语义，
 *  双向注释引用——backend/src/services/policy-query.ts） */
const ORGS = [
  { value: "all", label: "全部机关" },
  { value: "gov", label: "市人民政府 / 办" },
  { value: "gjj", label: "住房公积金管理中心" },
  { value: "ybj", label: "医疗保障局" },
  { value: "ga", label: "公安局" },
  { value: "other", label: "其他" },
] as const;

/** 005 契约：/policies?category=公积金 → 预选分类（时效仍默认现行有效） */
function initialCategory(): (typeof CATEGORIES)[number] {
  const v = getSearchParam("category");
  if (v === null || v === "") return "all";
  return CATEGORIES.includes(v as (typeof CATEGORIES)[number]) ? (v as (typeof CATEGORIES)[number]) : "all";
}

/** 005 T009：/policies?keyword=提取 → 预填搜索框（004 契约 §3 既有参数，URL 读取由 005 补）。
 *  四轮 #4：先 trim 再截断；Array.from 按码点切分——slice 不会切裂代理对
 *  （否则 encodeURIComponent 抛 URIError → 加载失败循环） */
function initialKeyword(): string {
  const v = getSearchParam("keyword");
  if (v === null || v === "") return "";
  return Array.from(v.trim()).slice(0, 100).join(""); // 与接口钳制同口径
}

/** 005 T009：/policies?validity=all → 预选时效（子类跳转裁决口径；非法值回落 current） */
function initialValidity(): (typeof VALIDITIES)[number]["value"] {
  const v = getSearchParam("validity");
  if (v === null) return "current";
  return VALIDITIES.some((x) => x.value === v) ? (v as (typeof VALIDITIES)[number]["value"]) : "current";
}

/** 审查三轮 #2：?page=N 恢复（筛选回写 URL 后 F5 恢复页码）。
 *  四轮 #5：全数字严格校验——?page=2abc 不得部分解析成 2（地址栏失同步）；
 *  非法回落 1 并由挂载时 syncUrl 回写干净 URL（四轮 #13） */
function initialPage(): number {
  const v = getSearchParam("page");
  if (v === null || v === "") return 1;
  return /^\d+$/.test(v) ? parseInt(v, 10) : 1;
}

/** 006 契约 v1.2：/policies?org=gjj → 预选机关（非法值回落 all） */
function initialOrg(): (typeof ORGS)[number]["value"] {
  const v = getSearchParam("org");
  if (v === null || v === "") return "all";
  return ORGS.some((x) => x.value === v) ? (v as (typeof ORGS)[number]["value"]) : "all";
}

const category = ref<(typeof CATEGORIES)[number]>(initialCategory());
const validity = ref<(typeof VALIDITIES)[number]["value"]>(initialValidity());
const org = ref<(typeof ORGS)[number]["value"]>(initialOrg());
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

/** 2026-11-20 裁决：三页统一 header——已收录=全库全部文件数（meta.total，与筛选无关）、
 *  更新日期=meta.last_updated（替代原「列表 total + 时效口径动态后缀」） */
const metaTotal = ref(0);
const lastUpdated = ref("");

async function fetchMeta(): Promise<void> {
  try {
    const res = await fetchTimed("/policies/meta");
    if (!res.ok) return;
    const body = (await res.json()) as { last_updated: string | null; total: number };
    lastUpdated.value = body.last_updated ?? "";
    metaTotal.value = body.total ?? 0;
  } catch {
    // 失败：计数隐藏（0）、日期显示"暂无数据"（与首页/问答页同口径）
  }
}

function buildListUrl(cat: string, val: string, p: number): string {
  let url = `/policies?category=${encodeURIComponent(cat)}` +
    `&validity=${encodeURIComponent(val)}&page=${p}&page_size=20`;
  if (keyword.value.trim()) {
    url += `&keyword=${encodeURIComponent(keyword.value.trim())}`;
  }
  if (org.value !== "all") {
    url += `&org=${encodeURIComponent(org.value)}`;
  }
  return url;
}

async function fetchList(): Promise<void> {
  const seq = ++fetchSeq;
  try {
    // 韧性：8s 超时（与 002 检索 8s 同口径；四轮 #21 统一 helper）
    const res = await fetchTimed(
      buildListUrl(category.value, validity.value, page.value),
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
    // 四轮 #6：显式钳制——越界时收敛到最后一页并回写 URL（不依赖 EP 副作用；
    // total=0 时 lastPage=1，?page=999 不再永久卡越界；后端越界契约已返回末页数据）
    const lastPage = Math.max(1, Math.ceil(data.total / 20));
    if (data.out_of_range || page.value > lastPage) {
      page.value = lastPage;
      syncUrl();
    }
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
  // 四轮 #13：挂载时回写规范化 URL——非法 category/validity/page 参数从地址栏
  // 清除（地址栏噪音）；合法参数与 syncUrl 输出一致，等价 no-op
  syncUrl();
  void fetchList();
  void fetchCounts();
  void fetchMeta();
});

/** 审查三轮 #2：筛选/分页变化 replaceState 同步 URL（F5 按 URL 恢复，状态不静默丢失）。
 *  2026-11-09 用户裁决（四轮 #17/#18）：保持 replaceState——筛选不堆历史、URL 干净；
 *  浏览器后退仅恢复页面级导航（不逐级撤销筛选），本注释不再承诺可撤销 */
function syncUrl(): void {
  const q = new URLSearchParams();
  if (category.value !== "all") q.set("category", category.value);
  // keyword 先于 validity：与 HomePage 子类跳转的生产者顺序一致——
  // 合法 URL 挂载归一化后字节不变（四轮 e2e 回归）
  if (keyword.value.trim()) q.set("keyword", keyword.value.trim());
  if (validity.value !== "current") q.set("validity", validity.value);
  // 006 v1.2：org 紧随 validity（追加顺序=本生产者；合法 URL 字节不变——LEARNINGS 005）
  if (org.value !== "all") q.set("org", org.value);
  if (page.value > 1) q.set("page", String(page.value));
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

function selectOrg(o: (typeof ORGS)[number]["value"]): void {
  if (org.value === o) return;
  org.value = o;
  page.value = 1;
  syncUrl();
  void fetchList();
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

/** 四轮 #8：行点击前记录当前库页 query（阅读页「返回政策库」恢复筛选用） */
function saveLibQuery(e: MouseEvent, url: string): void {
  window.sessionStorage.setItem(LIB_BACK_QUERY_KEY, window.location.search);
  linkNavigate(e, url);
}
</script>

<style>
/* L3 a11y（axe color-contrast）：EP 表头默认灰 #909399 对白底仅 3.07:1，
   覆盖为 slate-600 #475569（7.6:1 ≥ 4.5）——DESIGN.md Neutral & Mode Tokens
   「Muted Table-Header」（2026-11-09 入约，token lint 门契约内） */
.el-table th.el-table__cell {
  color: #475569;
}
</style>

<template>
  <div class="min-h-screen bg-slate-50">
    <!-- 全站共享固定顶栏（2026-11-20 裁决：三页统一 QaTopBar；
         已收录=meta.total 全库文件数，与筛选状态无关） -->
    <QaTopBar
      current-path="/policies"
      :total="metaTotal"
      :updated-at="lastUpdated"
    />
    <main class="mx-auto max-w-7xl px-6 py-6 pt-32">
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

        <!-- 006 v1.2：发文机关筛选（4 大机构 + 其他兜底；与后端 ORG_MAP 同源语义） -->
        <div class="mb-2 mt-4 flex items-center gap-1.5 text-[13px] text-slate-500">
          发文机关
        </div>
        <div data-testid="org-chips" class="flex flex-wrap items-center gap-2">
          <button
            v-for="o in ORGS"
            :key="o.value"
            type="button"
            data-testid="org-chip"
            class="rounded border px-3 py-1 text-[13px] font-medium transition-colors"
            :class="org === o.value
              ? 'border-[#1E40AF] bg-[#1E40AF] text-white'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'"
            @click="selectOrg(o.value)"
          >
            {{ o.label }}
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
                @click="saveLibQuery($event, '/policies/' + encodeURIComponent(row.doc_no))"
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
          <el-table-column label="施行日期" width="130">
            <template #default="{ row }">
              <span class="font-mono text-[12px] text-slate-600">{{ row.publish_date }}</span>
            </template>
          </el-table-column>
          <el-table-column label="溯源与操作" width="170" align="right">
            <template #default="{ row }">
              <div class="flex items-center justify-end gap-1.5 whitespace-nowrap">
                <a
                  data-testid="row-read-btn"
                  class="rounded bg-[#1E40AF] px-2.5 py-1 text-[12px] font-medium text-white shadow-sm transition-colors hover:bg-[#1D4ED8]"
                  :href="'/policies/' + encodeURIComponent(row.doc_no)"
                  @click="saveLibQuery($event, '/policies/' + encodeURIComponent(row.doc_no))"
                >条款研读</a>
                <a
                  data-testid="row-source-btn"
                  class="flex items-center gap-0.5 rounded bg-slate-100 px-2 py-1 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-200"
                  :href="row.source_url"
                  target="_blank"
                  rel="noreferrer"
                  title="打开官方政务外链原件"
                >
                  <span class="material-symbols-outlined text-[12px]">open_in_new</span>
                  原件
                </a>
              </div>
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
