/**
 * official-links：首页官方直达通道静态配置（006 T004，FR-002）。
 *
 * 域名来源：policies.source_url 按发文机关分布实证（2026-11-13，DB 快照）+ curl
 * 可达性实测（zzgjj / chs / public / www 均 200）：
 * - 郑州住房公积金管理中心 → zzgjj.zhengzhou.gov.cn（DB 30 条全在该域名）
 * - 郑州市医疗保障局 → chs.zhengzhou.gov.cn（DB 15 条在该政务公开频道）
 * - 郑州市公安局 → 无独立网站，文件经市政府公共频道发布 → public.zhengzhou.gov.cn
 * - 郑州市人民政府（郑好办）→ www.zhengzhou.gov.cn
 * 链接均为官网域名首页（稳定性优先，不做深链——spec Edge Cases）。
 */
export interface OfficialLink {
  /** 机构名（D9：仅中文） */
  name: string;
  /** 用途说明 */
  description: string;
  /** 官网首页 URL（https，新标签打开） */
  url: string;
}

export const officialLinks: readonly OfficialLink[] = [
  {
    name: "郑州住房公积金管理中心",
    description: "公积金提取 / 贷款 / 缴存业务与政策文件",
    url: "https://zzgjj.zhengzhou.gov.cn",
  },
  {
    name: "郑州市医疗保障局",
    description: "医保参保 / 报销 / 家庭共济政策公开",
    url: "https://chs.zhengzhou.gov.cn",
  },
  {
    name: "郑州市公安局",
    description: "落户 / 户籍政策（文件经市政府公共频道发布）",
    url: "https://public.zhengzhou.gov.cn",
  },
  {
    name: "郑州市人民政府",
    description: "市政府门户 · 郑好办政务入口",
    url: "https://www.zhengzhou.gov.cn",
  },
];
