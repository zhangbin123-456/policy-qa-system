/**
 * home-config：首页配置（005 T003，FR-005/006——配置项，非硬编码在逻辑深处）。
 *
 * 数据来源（已确认产物，不得改写）：
 * - categories/subcategories：spec Assumptions 词表（data-model.md 实体节）
 * - faq 12 条已于 006 T009 迁移至 config/demo-questions.ts（20 题 4 tab 网格，
 *   用户 2026-11-12 裁决对齐设计图）
 * - searchPlaceholder：data-model.md 示例文案
 * - 卡片 icon：跟随参考样本 _1（D10 单一图标体系 Material Symbols）
 */
export type Domain = "公积金" | "医保" | "落户";

export interface CategoryConfig {
  /** 三域名（固定三值） */
  name: Domain;
  /** Material Symbols 图标名（样本 _1：account_balance / health_and_safety / badge） */
  icon: string;
  /** 子类词表（跳转政策库 keyword 预填，FR-005） */
  subcategories: readonly string[];
}

export const homeConfig = {
  categories: [
    {
      name: "公积金",
      icon: "account_balance",
      subcategories: ["提取", "贷款", "缴存"],
    },
    {
      name: "医保",
      icon: "health_and_safety",
      subcategories: ["报销", "参保", "异地"],
    },
    {
      name: "落户",
      icon: "badge",
      // 2026-11-08 用户裁决：随迁 → 居住证（全库无随迁文件，任意口径 0 命中；
      // 居住证 3 命中，与人才/购房并列均有真实数据支撑）
      subcategories: ["人才", "购房", "居住证"],
    },
  ] satisfies CategoryConfig[],

  /** 大搜索框占位文案（FR-001 示例问题占位） */
  searchPlaceholder: "问公积金/医保/落户，如：离职后公积金怎么提取",
} as const;
