<script setup lang="ts">
/**
 * PolicyReader：政策阅读页（004 T007，FR-006/009）。
 *
 * 契约：contracts/policy-library-api.md §2；视觉：DESIGN.md §Typography
 * （headline-md 标题 / label-badge 元信息）+ §Elevation & Depth（Level 1：
 * 1px 边框面板）+ §PolicyStatusBadge + _2（open_in_new 原文链接形态）。
 * D8：元信息卡自绘 + ValidityBadge 复用（D5）；图标 Material Symbols（D10）。
 * 路由：history /policies/<doc_no>（005 路由改造）。
 */
import { computed, onMounted, ref } from "vue";
import ValidityBadge from "../components/ValidityBadge.vue";
import PolicyMarkdown from "../components/PolicyMarkdown";
import { linkNavigate } from "../router";

type Detail = {
  doc_no: string;
  title: string;
  issuing_org: string;
  publish_date: string;
  effective_date: string | null;
  repeal_date: string | null;
  validity_status: string;
  policy_level: string;
  content: string;
  attachment_kind: string;
  supersedes: { doc_no: string; title: string } | null;
  source_url: string;
  parse_warning: boolean;
};

/** pathname 末段 → 文号（URL 解码；畸形 % 序列原样回退；005 路由改造：hash → history）
 *  审查二轮 #5：末段 trimEnd 尾斜杠（/policies/<doc_no>/ 手输/旧链接不当 404） */
const docNo = computed(() => {
  const m = /^\/policies\/(.+)$/.exec(window.location.pathname);
  if (!m) return "";
  const seg = m[1].replace(/\/+$/, "");
  if (!seg) return "";
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
});

const detail = ref<Detail | null>(null);
const notFound = ref(false);
const error = ref("");

onMounted(async () => {
  try {
    // 韧性：8s 超时（与列表页同口径）
    const res = await fetch(`/policies/${encodeURIComponent(docNo.value)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) {
      notFound.value = true;
      return;
    }
    if (!res.ok) {
      error.value = "加载失败，请稍后重试";
      return;
    }
    detail.value = (await res.json()) as Detail;
  } catch {
    error.value = "加载失败，请稍后重试";
  }
});

const META_ROWS = computed(() => {
  if (!detail.value) return [];
  const d = detail.value;
  return [
    { label: "发文机关", value: d.issuing_org },
    { label: "发文字号", value: d.doc_no, mono: true, testid: "reader-docno" },
    { label: "发布日期", value: d.publish_date, mono: true, testid: "reader-date" },
    { label: "施行日期", value: d.effective_date ?? "—", mono: !!d.effective_date },
    { label: "废止日期", value: d.repeal_date ?? "—", mono: !!d.repeal_date },
    { label: "政策层级", value: d.policy_level },
  ];
});
</script>

<template>
  <div class="min-h-screen bg-slate-50">
    <!-- 非官方声明顶栏（FR-008 全站，与列表页同源） -->
    <div class="bg-slate-100 px-6 py-1.5 text-[12px] text-slate-600">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p class="font-medium">
          非官方声明：本平台系学术与求职研发项目，数据供参考检索，具体经办以郑州市行政机构正式发布为准。
        </p>
      </div>
    </div>
    <main class="mx-auto max-w-4xl px-6 py-6">
      <a
        data-testid="back-link"
        class="mb-3 inline-flex items-center gap-1 text-[13px] text-slate-500 hover:text-slate-800"
        href="/policies"
        @click="linkNavigate($event, '/policies')"
      >
        <span class="material-symbols-outlined text-[16px]">arrow_back</span>
        返回政策库
      </a>

      <!-- 404：政策文件不存在 -->
      <section
        v-if="notFound"
        class="rounded-lg border border-slate-200 bg-white p-10 text-center"
      >
        <p class="text-[16px] font-semibold text-slate-900">政策文件不存在</p>
        <p class="mt-1 text-[13px] text-slate-500">该文号未收录，请返回政策库浏览其他文件</p>
      </section>

      <section
        v-else-if="error"
        class="rounded-lg border border-slate-200 bg-white p-10 text-center text-[13px] text-slate-500"
      >
        {{ error }}
      </section>

      <template v-else-if="detail">
        <!-- T008 降级：部分解析失败提示（FR-007） -->
        <div
          v-if="detail.parse_warning"
          class="mb-3 rounded border border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-800"
        >
          部分内容解析异常，以官方原文为准
        </div>

        <!-- 元信息卡（Level 1：白底 1px 边框） -->
        <section
          data-testid="reader-meta"
          class="mb-4 rounded-lg border border-slate-200 bg-white p-5"
        >
          <div class="mb-2 flex items-start justify-between gap-3">
            <h1 class="text-[20px] font-semibold leading-7 text-slate-900">
              {{ detail.title }}
            </h1>
            <ValidityBadge :status="detail.validity_status" />
          </div>
          <dl class="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            <div
              v-for="row in META_ROWS"
              :key="row.label"
              class="flex items-baseline gap-2"
            >
              <dt class="w-16 shrink-0 text-[12px] text-slate-500">{{ row.label }}</dt>
              <dd
                class="text-[13px] text-slate-800"
                :class="row.label === '政策层级'
                  ? 'inline-block rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-4 text-slate-600'
                  : { 'font-mono': row.mono }"
                :data-testid="row.testid"
              >
                {{ row.value }}
              </dd>
            </div>
          </dl>
          <!-- 已修订：现行版本信息（001 FR-009） -->
          <div
            v-if="detail.supersedes"
            class="mt-3 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800"
          >
            现行版本：
            <a
              class="font-mono font-semibold underline"
              :href="'/policies/' + encodeURIComponent(detail.supersedes.doc_no)"
              @click="linkNavigate($event, '/policies/' + encodeURIComponent(detail.supersedes.doc_no))"
            >
              {{ detail.supersedes.doc_no }}
            </a>
            <span class="ml-1">{{ detail.supersedes.title }}</span>
          </div>
        </section>

        <!-- 全文 / 图片附件降级（FR-007：无解析文本硬展示） -->
        <section
          v-if="detail.attachment_kind === 'image'"
          class="rounded-lg border border-slate-200 bg-white p-8 text-center"
        >
          <span class="material-symbols-outlined mb-2 text-[28px] text-slate-400">image</span>
          <p class="text-[14px] text-slate-700">原文为图片格式</p>
          <p class="mt-1 text-[12px] text-slate-500">
            该政策原文以图片附件发布，无法解析为文本，请通过下方链接查看官方原文
          </p>
        </section>
        <section v-else class="rounded-lg border border-slate-200 bg-white p-5">
          <PolicyMarkdown :text="detail.content" />
        </section>

        <!-- 官方原文（_2 open_in_new 形态） -->
        <div class="mt-4 flex justify-end">
          <a
            data-testid="source-link"
            class="inline-flex items-center gap-1.5 rounded border border-[#1E40AF] px-4 py-2 text-[13px] font-medium text-[#1E40AF] hover:bg-[#1E40AF] hover:text-white"
            :href="detail.source_url"
            target="_blank"
            rel="noreferrer"
          >
            查看官方原文
            <span class="material-symbols-outlined text-[16px]">open_in_new</span>
          </a>
        </div>
      </template>
    </main>
  </div>
</template>
