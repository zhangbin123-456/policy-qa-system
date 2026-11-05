/**
 * query-classifier：领域判定（三域/域外/跨域）+ 追问特征词判定（FR-002/004）。
 *
 * 口径（clarify 2026-11-01）：
 * - 领域：三域关键词表子串命中；0 命中=域外，1 命中=该域，≥2 命中=跨域。
 * - 追问：问题含指代/承接特征词 且 当前会话有历史（hasHistory 由调用方传入）。
 */
export type Domain = "公积金" | "医保" | "落户";
export type ClassifiedDomain = Domain | "域外" | "跨域";

/** 三域关键词表（数据模型规则表；子串匹配，可维护增补） */
const DOMAIN_KEYWORDS: Record<Domain, string[]> = {
  公积金: [
    "公积金", "缴存", "缴存基数", "缴存比例", "提取", "公积金贷款",
    "贷款额度", "商转公", "灵活就业", "断缴", "补缴", "封存", "对冲",
    "组合贷", "异地转移", "月供", "还贷", "利率", "首付", "余额",
    "离职", "离职提取",
  ],
  医保: [
    "医保", "报销", "报销比例", "起付线", "封顶线", "门诊", "住院",
    "大病", "慢病", "生育保险", "生育津贴", "定点医院", "定点药店",
    "异地就医", "备案", "社保卡", "医保卡", "个人账户", "统筹",
    "缴费年限", "居民医保", "职工医保", "药品目录", "集采", "共济",
  ],
  落户: [
    "落户", "户口", "户籍", "迁入", "迁户", "人才引进", "学历落户",
    "积分落户", "购房落户", "投靠", "大学生落户", "大专", "本科",
    "硕士", "博士", "职称", "技能", "就业落户", "社保落户", "居住证",
    "集体户", "准迁证", "迁移证", "新生儿", "随迁",
  ],
};

/** 追问特征词表（clarify 2026-11-01 初始表，可维护增补） */
const FOLLOWUP_MARKERS = ["还有", "同样", "这个", "这种", "那", "呢", "也"];

export interface Classification {
  /** 汇总值：域外（0 命中）/ 单域 / 跨域（≥2 命中） */
  domain: ClassifiedDomain;
  /** 命中的域列表（跨域时多个；域外为空） */
  domains: Domain[];
  /** 特征词命中 && 会话有历史 */
  is_followup: boolean;
}

export function classify(
  question: string,
  opts: { hasHistory: boolean },
): Classification {
  const domains = (Object.keys(DOMAIN_KEYWORDS) as Domain[]).filter((d) =>
    DOMAIN_KEYWORDS[d].some((kw) => question.includes(kw)),
  );
  const domain: ClassifiedDomain =
    domains.length === 0 ? "域外" : domains.length === 1 ? domains[0] : "跨域";
  const hasMarker = FOLLOWUP_MARKERS.some((m) => question.includes(m));
  return { domain, domains, is_followup: hasMarker && opts.hasHistory };
}
