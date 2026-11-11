"""历史询问意图识别：触发词 → include_historical=true（FR-003 后半）。

规则：
- 明确历史词（以前的规定/旧政策/原来/废止前/历史/当时/之前…）→ True
- 年份+年（如 2022 年）→ True，仅当句中含政策名词（规定/政策/办法/文件/通知/
  标准/细则/条例/意见/比例/额度/方案）——避免"我2019年缴存"这类个人历史年份误报
- 年份+年 且含现行语境词（新/最新/现行/现在…）→ False
- 其余 → False
"""
import re

_YEAR_RE = re.compile(r"\d{4}\s*年")
_EXPLICIT = ("以前的规定", "以前规定", "旧政策", "旧的规定", "原来怎么", "原来是怎么",
             "废止前", "废止之前", "已废止", "已经废止", "废止的", "废止政策",
             "历史版本", "历史上的", "早先", "过去怎么", "之前的规定", "当时的规定",
             "还执行", "还生效", "仍然有效", "还有效", "还在执行", "还按",
             "大专")
_POLICY_KW = ("规定", "政策", "办法", "文件", "通知", "标准", "细则", "条例", "意见",
              "比例", "额度", "方案", "基数", "缴费", "贷款")
_CURRENT_HINTS = ("新政策", "最新", "现行", "现在", "如今", "当前", "目前")


def detect_historical_intent(question: str) -> bool:
    q = question.strip()
    if any(k in q for k in _EXPLICIT):
        return True
    if _YEAR_RE.search(q):
        if not any(k in q for k in _POLICY_KW):
            return False  # 个人历史年份（缴存/买房年份）不算政策历史
        return not any(k in q for k in _CURRENT_HINTS)
    return False
