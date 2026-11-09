/**
 * home-config：首页配置（005 T003，FR-005/006——配置项，非硬编码在逻辑深处）。
 *
 * 数据来源（已确认产物，不得改写）：
 * - categories/subcategories：spec Assumptions 词表（data-model.md 实体节）
 * - faq 12 条：PRD 附录 A 第 1-17 题子集（#1/2/3/4 + #8/9/10/12 + #14/15/16/17），
 *   问题文本 = 附录 A 原文逐字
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

export interface FaqItem {
  /** 附录 A 编号（展示与测试溯源用） */
  id: string;
  domain: Domain;
  /** 附录 A 原文问题（点击 → /qa?q= 自动提问，FR-003） */
  question: string;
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

  /** 12 条高频问题（附录 A 子集，三域各 4 条） */
  faq: [
    { id: "a1", domain: "公积金", question: "租房提取公积金需要什么材料、能提多少？" },
    { id: "a2", domain: "公积金", question: "离职后公积金怎么提取？" },
    { id: "a3", domain: "公积金", question: "郑州公积金贷款最高额度是多少？" },
    { id: "a4", domain: "公积金", question: "商转公现在还能办吗？需要什么条件？" },
    { id: "a8", domain: "医保", question: "门诊看病医保能报销吗，比例多少？" },
    { id: "a9", domain: "医保", question: "住院报销起付线和封顶线是多少？" },
    { id: "a10", domain: "医保", question: "异地就医怎么备案？" },
    { id: "a12", domain: "医保", question: "医保个人账户能给家人用吗（家庭共济）？" },
    { id: "a14", domain: "落户", question: "人才落户郑州需要什么条件？" },
    { id: "a15", domain: "落户", question: "买房能落户吗，有没有面积要求？" },
    { id: "a16", domain: "落户", question: "配偶/子女随迁怎么办理？" },
    { id: "a17", domain: "落户", question: "集体户是什么意思，怎么落？" },
  ] satisfies FaqItem[],

  /** 大搜索框占位文案（FR-001 示例问题占位） */
  searchPlaceholder: "问公积金/医保/落户，如：离职后公积金怎么提取",
} as const;
