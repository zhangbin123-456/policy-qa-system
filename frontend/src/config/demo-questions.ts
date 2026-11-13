/**
 * demo-questions：首页 20 题 4 tab 网格静态配置（006 T003，FR-005）。
 *
 * 数据来源：
 * - 题目：data/eval-questions.tsv（题库原文逐字，不得改写），按 id 升序每域取前 N
 *   （公积金 8 / 医保 8 / 落户 4，research.md R1）
 * - verdictNote：data/eval-verdict-final.tsv 每题 note 提炼的展示文案
 *   （【系统研判】风格，research.md R2）；每条内容必须对应 verdict 记录，
 *   不得编造事实。
 *
 * 交互：点击题目 → /qa?q= 自动提问（沿用 FR-002 契约，FR-005）。
 */
export interface DemoQuestion {
  /** 题库 id（溯源：eval-questions.tsv） */
  id: number;
  domain: "公积金" | "医保" | "落户";
  /** 题库类型（eval-questions.tsv qtype 列；类别标签展示用） */
  qtype: "fact" | "num" | "cross";
  /** 题库原文问题（逐字） */
  question: string;
  /** 系统研判副说明（展示文案，来源见头注释） */
  verdictNote: string;
}

export const demoQuestions: readonly DemoQuestion[] = [
  // ---- 公积金（8） ----
  {
    id: 1,
    qtype: "fact",
    domain: "公积金",
    question: "租房提取公积金需要什么材料、能提多少？",
    verdictNote: "【系统研判】租房提取 80% 上限出自郑政〔2025〕14号（原文\"百分之八十\"），条款级引用校验通过。",
  },
  {
    id: 2,
    qtype: "fact",
    domain: "公积金",
    question: "离职后公积金怎么提取？",
    verdictNote: "【系统研判】账户封存满 6 个月且异地未缴存即可提取，现行文件确认。",
  },
  {
    id: 3,
    qtype: "num",
    domain: "公积金",
    question: "郑州公积金贷款最高额度是多少？",
    verdictNote: "【系统研判】最高额度 120 万现行依据为郑公积金〔2025〕53号，引用源已校正（用户裁决口径）。",
  },
  {
    id: 4,
    qtype: "fact",
    domain: "公积金",
    question: "商转公现在还能办吗？需要什么条件？",
    verdictNote: "【系统研判】商转公支持顺位抵押带押过户；额度细节以官方最新文件为准，不推测。",
  },
  {
    id: 5,
    qtype: "fact",
    domain: "公积金",
    question: "灵活就业人员怎么缴公积金？",
    verdictNote: "【系统研判】灵活就业人员可自主参缴；缴存基数上下限以现行文件为准，不引用无据数字。",
  },
  {
    id: 6,
    qtype: "num",
    domain: "公积金",
    question: "缴存比例是多少，可以自己选吗？",
    verdictNote: "【系统研判】缴存比例 5%-12% 出自郑公积金〔2025〕18号，已核验。",
  },
  {
    id: 7,
    qtype: "num",
    domain: "公积金",
    question: "多子女家庭贷款额度有上浮吗？",
    verdictNote: "【系统研判】多子女家庭贷款额度上浮 20%，与 45 号文件 1.2 倍语义等价（用户裁决）。",
  },
  {
    id: 19,
    qtype: "cross",
    domain: "公积金",
    question: "提取公积金影响贷款额度吗？",
    verdictNote: "【系统研判】提取不影响贷款额度，结论经标定确认。",
  },
  // ---- 医保（8） ----
  {
    id: 8,
    qtype: "num",
    domain: "医保",
    question: "门诊看病医保能报销吗，比例多少？",
    verdictNote: "【系统研判】门诊统筹起付线 40 元、报销比例 55%-65% 出自住院待遇指南，检索管线已纳入。",
  },
  {
    id: 9,
    qtype: "num",
    domain: "医保",
    question: "住院报销起付线和封顶线是多少？",
    verdictNote: "【系统研判】住院起付线按医院等级分级（住院待遇指南），封顶线以官方文件为准。",
  },
  {
    id: 10,
    qtype: "fact",
    domain: "医保",
    question: "异地就医怎么备案？",
    verdictNote: "【系统研判】异地就医备案有效期 6 个月，出自 2 号/22 号文件确认。",
  },
  {
    id: 11,
    qtype: "fact",
    domain: "医保",
    question: "灵活就业人员医保怎么参保缴费？",
    verdictNote: "【系统研判】灵活就业参保缴费 3 个月/400 元标准有官方文件依据。",
  },
  {
    id: 12,
    qtype: "fact",
    domain: "医保",
    question: "医保个人账户能给家人用吗（家庭共济）？",
    verdictNote: "【系统研判】个人账户共济范围（配偶/父母/子女）经标定确认，现行有效。",
  },
  {
    id: 13,
    qtype: "fact",
    domain: "医保",
    question: "门诊慢特病怎么申请？",
    verdictNote: "【系统研判】慢特病申报流程与材料按现行指南，回答方向经标定确认。",
  },
  {
    id: 37,
    qtype: "num",
    domain: "医保",
    question: "郑州职工医保住院报销比例分几档？",
    verdictNote: "【系统研判】职工医保住院三档分级比例+起付线有据（住院待遇指南补录生效）。",
  },
  {
    id: 38,
    qtype: "num",
    domain: "医保",
    question: "郑州城乡居民医保住院报销比例是多少？",
    verdictNote: "【系统研判】现行数据不全时系统拒答并引导官方渠道——宁拒答，不编造。",
  },
  // ---- 落户（4） ----
  {
    id: 14,
    qtype: "fact",
    domain: "落户",
    question: "人才落户郑州需要什么条件？",
    verdictNote: "【系统研判】郑公通〔2023〕253号补录生效：合法稳定就业或住所（含租赁）即可落户，配偶子女父母可随迁。",
  },
  {
    id: 15,
    qtype: "fact",
    domain: "落户",
    question: "买房能落户吗，有没有面积要求？",
    verdictNote: "【系统研判】购房落户方向正确，面积要求以现行文件为准。",
  },
  {
    id: 16,
    qtype: "fact",
    domain: "落户",
    question: "配偶/子女随迁怎么办理？",
    verdictNote: "【系统研判】随迁办理方向正确，亲属关系材料以现行口径为准。",
  },
  {
    id: 17,
    qtype: "fact",
    domain: "落户",
    question: "集体户是什么意思，怎么落？",
    verdictNote: "【系统研判】公共集体户承接无房落户，回答方向经标定确认。",
  },
];
