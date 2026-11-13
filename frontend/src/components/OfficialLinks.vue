<script setup lang="ts">
/**
 * OfficialLinks：首页官方直达通道（006 T007，FR-002）。
 *
 * 形态对齐 _1「郑州市各行政服务机构官方直达通道」区：左 2/3 卡（h3 + 说明 +
 * 入口网格：机构名 / open_in_new / 域名小字 / 用途说明）+ 热线行；右 1/3 卡=
 * 合规说明（非官方声明口径，宪法 IV）。数据=config/official-links.ts。
 */
import type { OfficialLink } from "../config/official-links";

defineProps<{ items: readonly OfficialLink[] }>();

/** 公开便民热线（设计图 _1 同款；公开信息） */
const HOTLINES = "郑州市政务服务便民热线：0371-12345 · 住房公积金服务热线：0371-12329";
</script>

<template>
  <section
    class="mx-auto w-full max-w-7xl px-6 pb-10"
    aria-label="官方直达通道"
  >
    <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <!-- 左卡（2/3）：入口网格 -->
      <div
        class="flex flex-col justify-between rounded-xl bg-white p-6 shadow-sm lg:col-span-2"
      >
        <div>
          <div class="mb-2 flex items-center gap-2">
            <span class="material-symbols-outlined text-[20px] text-[#1E40AF]" aria-hidden="true">
              account_balance
            </span>
            <h3 class="text-base font-semibold text-slate-900">
              郑州市各行政服务机构官方直达通道
            </h3>
          </div>
          <p class="mb-4 text-sm text-slate-500">
            如需正式申请立项、核查个人缴费明细或提交行政复议，请通过以下郑州市人民政府官方政务办事端口：
          </p>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <a
              v-for="item in items"
              :key="item.name"
              data-testid="official-link"
              class="group flex flex-col justify-between rounded-lg bg-slate-50 p-3 transition-colors hover:bg-slate-100"
              :href="item.url"
              rel="noreferrer"
              target="_blank"
            >
              <div class="mb-1 flex items-center justify-between">
                <span class="text-sm font-semibold text-slate-900 group-hover:text-[#1E40AF]">
                  {{ item.name }}
                </span>
                <span
                  class="material-symbols-outlined text-[16px] text-slate-400 group-hover:text-[#1E40AF] transition-colors"
                  aria-hidden="true"
                >open_in_new</span>
              </div>
              <span class="text-xs text-slate-500">{{ item.description }}</span>
              <span class="mt-1 font-mono text-xs text-slate-500">{{ item.url.replace("https://", "") }}</span>
            </a>
          </div>
        </div>
        <div class="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3 text-sm text-slate-500">
          <span class="material-symbols-outlined text-[16px]" aria-hidden="true">support_agent</span>
          <span>{{ HOTLINES }}</span>
        </div>
      </div>

      <!-- 右卡（1/3）：系统设计定位与法律说明（设计图 _1 同款结构；
           诚实口径："高校研究团队"不照抄——本项目为个人开发者构建） -->
      <div
        data-testid="official-compliance"
        class="flex flex-col justify-between rounded-xl bg-slate-50 p-6 shadow-sm"
      >
        <div>
          <div class="mb-2 flex items-center gap-2">
            <span class="material-symbols-outlined text-[20px] text-[#1E40AF]" aria-hidden="true">
              verified_user
            </span>
            <h3 class="text-base font-semibold text-slate-900">系统设计定位与法律说明</h3>
          </div>
          <p class="mb-2 text-sm leading-relaxed text-slate-600">
            本系统由个人开发者构建，旨在探索基于大语言模型与知识图谱的本地政务法规
            语义精确检索与时效性防伪治理。
          </p>
          <!-- 重要提醒块（设计图 _1 同款：白底 p-3 rounded-lg 与灰底卡区分，
               「重要提醒：」加粗） -->
          <div
            data-testid="legal-notice"
            class="rounded-lg bg-white p-3 text-sm leading-relaxed text-slate-600"
          >
            <span class="font-semibold text-slate-900">重要提醒：</span>
            本系统输出仅供学术交流与便民知识参考，不具备行政公文法律效力。
            各类业务经办条件均以窗口具体核验证明为准。
          </div>
        </div>
        <p class="mt-4 font-mono text-xs text-slate-500">数据校验基准日：2026-11-11</p>
      </div>
    </div>
  </section>
</template>
