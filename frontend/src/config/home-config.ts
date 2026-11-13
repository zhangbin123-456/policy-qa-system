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
  /** 006 用户验收反馈：三域简介（设计图 _1 卡片文案逐字） */
  description: string;
  /** 006 用户验收反馈：域文件数（2026-11-13 DB 实测；数据漂移时同步，
   *  与 config/metrics.ts 同款同步义务） */
  fileCount: number;
  /** 006 用户验收反馈：快速提问（题库真实问题，点击 → /qa?q=） */
  quickQuestion: string;
}

export const homeConfig = {
  categories: [
    {
      name: "公积金",
      icon: "account_balance",
      subcategories: ["提取", "贷款", "缴存"],
      description:
        "涵盖郑州住房公积金提取、缴存基数核算、个人住房组合贷与商转公认定细则。",
      fileCount: 35,
      quickQuestion: "租房提取公积金需要什么材料、能提多少？",
    },
    {
      name: "医保",
      icon: "health_and_safety",
      subcategories: ["报销", "参保", "异地"],
      description:
        "覆盖郑州职工与城乡居民基本医保、大病医疗互助、门诊统筹及跨省异地直接结算。",
      fileCount: 88,
      quickQuestion: "门诊看病医保能报销吗，比例多少？",
    },
    {
      name: "落户",
      icon: "badge",
      // 2026-11-08 用户裁决：随迁 → 居住证（全库无随迁文件，任意口径 0 命中；
      // 居住证 3 命中，与人才/购房并列均有真实数据支撑）
      subcategories: ["人才", "购房", "居住证"],
      description:
        "深入解析郑州市户籍制度改革新政，覆盖人才引进入户、租购房落户及直系亲属投靠。",
      fileCount: 8,
      quickQuestion: "人才落户郑州需要什么条件？",
    },
  ] satisfies CategoryConfig[],

  /** 大搜索框占位文案（FR-001 示例问题占位） */
  searchPlaceholder: "问公积金/医保/落户，如：离职后公积金怎么提取",
} as const;
