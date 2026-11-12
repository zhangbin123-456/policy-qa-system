<script setup lang="ts">
/**
 * 非官方声明顶栏（FR-008 全站共享；四轮 #20：消除 HomePage/PolicyLibrary/
 * PolicyReader 三份声明条拷贝——文案单一来源）。
 * 两种形态保持各页原始视觉不变：
 *   variant="page"（默认）：政策库/阅读页——slate-100 底、py-1.5、max-w-7xl
 *   variant="home"：首页——slate-50 底 + 底边线、带 info 图标、max-w-6xl
 * 右侧插槽供各页放状态点（数据更新日期 / 收录数 / 时效口径）。
 */
withDefaults(defineProps<{
  variant?: "home" | "page";
}>(), {
  variant: "page",
});

const TEXT =
  "非官方声明：本平台系学术与求职研发项目，数据供参考检索，具体经办以郑州市行政机构正式发布为准。";
</script>

<template>
  <div
    v-if="variant === 'home'"
    class="border-b border-slate-100 bg-slate-50 px-6 py-1"
  >
    <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
      <p class="flex items-center gap-1 text-xs text-slate-600">
        <span class="material-symbols-outlined text-[16px] text-[#006398]" aria-hidden="true">info</span>
        <span class="font-medium">{{ TEXT }}</span>
      </p>
      <slot name="right" />
    </div>
  </div>
  <!-- page 变体用 header landmark（审计 #3 附带：axe region 违规修复，2026-11-12；
       视觉零变化，仅语义标签） -->
  <header v-else class="bg-slate-100 px-6 py-1.5 text-[12px] text-slate-600">
    <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
      <p class="font-medium">{{ TEXT }}</p>
      <slot name="right" />
    </div>
  </header>
</template>
