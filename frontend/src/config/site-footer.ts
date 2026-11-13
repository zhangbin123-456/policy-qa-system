/**
 * site-footer：全站 footer 静态配置（006 T005，FR-003）。
 *
 * 形态对齐设计图 _1 footer（版权行 + 数据校验基准日 + 三链接组）。
 * 链接目标（FR-008 决议口径，2026-11-13）：
 * - 评测数据集与 Benchmark → 站内锚点 #metrics（首页 metrics 看板区）
 * - 知识产权及免责条款 → 站内锚点 #disclaimer（页面顶部声明条）
 * - 系统开源代码库 → 项目无远程仓库，url 空串 = 渲染为不可点文本
 * 基准日=评测集标定完成日（data/eval-report-final.md 定稿日期 2026-11-11）。
 */
export interface FooterLink {
  /** 条目名（D9：仅中文） */
  label: string;
  /** 链接目标；空串=不可点文本 */
  url: string;
}

export interface SiteFooterConfig {
  copyright: string;
  baselineDate: string;
  links: readonly FooterLink[];
}

export const siteFooter: SiteFooterConfig = {
  copyright: "© 2026 郑州政策问答实验项目 · 保留所有权利 · 基于开放政策数据构建",
  baselineDate: "数据校验基准日：2026-11-11",
  links: [
    { label: "评测数据集与 Benchmark", url: "#metrics" },
    { label: "知识产权及免责条款", url: "#disclaimer" },
    { label: "系统开源代码库", url: "" },
  ],
};
