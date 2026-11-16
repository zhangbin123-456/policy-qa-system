/**
 * qa-topbar：问答页顶栏静态配置（007 T003，FR-002/004）。
 *
 * 导航文案跟随 HomePage 既有裁决口径（LEARNINGS 006：D9 文案「AI 政策问答」→
 * 「智能政策问答」，git log -S 裁决记录）；「AI 政策问答」不得回写。
 * 域切换：点击跳 /policies?category=<域>（004 契约既有参数；政策库筛选联动）。
 * 副标：PRD 口径「公积金 / 医保 / 落户政策问答」（gap-analysis 预审表 R33，
 * 设计图含「社保」「户籍」超 MVP 范围不采用）。
 */
export interface QaNavItem {
  /** 导航名（D9：仅中文） */
  label: string;
  /** 站内路径 */
  path: string;
}

export interface QaDomainItem {
  /** 域名（与后端域判定枚举一致） */
  label: string;
  /** 政策库 domain 参数值 */
  domain: string;
}

/** 导航三项（当前页高亮判定由 QaTopBar 按 route 计算） */
export const qaNavItems: readonly QaNavItem[] = [
  { label: "首页", path: "/" },
  { label: "智能政策问答", path: "/qa" },
  { label: "政策库", path: "/policies" },
];

/** 域切换三项（跳 /policies?category=） */
export const qaDomainItems: readonly QaDomainItem[] = [
  { label: "公积金", domain: "公积金" },
  { label: "医保", domain: "医保" },
  { label: "落户", domain: "落户" },
];

/** 品牌副标（PRD 口径，R33） */
export const QA_TAGLINE = "公积金 / 医保 / 落户政策问答";
