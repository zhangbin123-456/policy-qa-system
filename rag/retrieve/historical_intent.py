"""历史询问意图识别：触发词 → include_historical=true（FR-003 后半）。

规则：
- 明确历史词（以前的规定/旧政策/原来/废止前/历史…）→ True
- 年份+年（如 2022 年）→ True，除非句中带"新/最新/现行/现在"等现行语境词
- 其余 → False
"""
import re

_YEAR_RE = re.compile(r"\d{4}\s*年")
_EXPLICIT = ("以前的规定", "以前规定", "旧政策", "旧的规定", "原来怎么", "原来是怎么",
             "废止前", "废止之前", "已废止", "已经废止", "废止的", "废止政策",
             "历史版本", "历史上的", "早先", "过去怎么")
_CURRENT_HINTS = ("新政策", "最新", "现行", "现在", "如今", "当前", "目前")


def detect_historical_intent(question: str) -> bool:
    q = question.strip()
    if any(k in q for k in _EXPLICIT):
        return True
    if _YEAR_RE.search(q):
        return not any(k in q for k in _CURRENT_HINTS)
    return False
