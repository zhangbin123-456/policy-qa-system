"""T006-rag：extract_excerpts 条款片段提取断言（citations 事件的 clause/excerpt 数据源）

用法：cd rag && uv run python tests/test_excerpt.py
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.excerpt import clip_sentence, extract_excerpts  # noqa: E402

CONTENT = """第一章 总则
第一条 为加强住房公积金管理，制定本办法。
第五条 租房提取公积金的，应当提供租赁合同和身份证，提取额度不超过月租金的百分之八十。
第八条 购房提取的，应当提供购房合同。
"""

_fail = 0
_ok = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail, _ok
    if cond:
        _ok += 1
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


def main() -> int:
    # 1) 相关条款排最前：租房问题 → 第五条（含 租房提取 关键词）
    out = extract_excerpts(CONTENT, "租房提取公积金需要什么材料", top_n=2)
    check("返回条款片段", len(out) >= 1, f"len={len(out)}")
    check("相关条款排最前", out[0]["clause"] == "第五条",
          f"top={out[0].get('clause')}")
    check("片段含原文", "租赁合同" in out[0]["text"], out[0]["text"][:40])

    # 2) top_n 截断
    out = extract_excerpts(CONTENT, "公积金", top_n=2)
    check("top_n 截断", len(out) == 2, f"len={len(out)}")

    # 3) 空正文/None → 空列表
    check("空正文返回空", extract_excerpts("", "问题") == [])
    check("None 返回空", extract_excerpts(None, "问题") == [])

    # 4) 无条款结构正文（段落）→ 按段落兜底
    out = extract_excerpts("郑州市公积金政策内容较长的一段说明文字。" * 30,
                           "公积金政策", top_n=1)
    check("无条款结构走段落兜底", len(out) >= 1 and out[0]["clause"] is None,
          f"len={len(out)} clause={out[0]['clause'] if out else None}")

    # 5) 句子粒度（线上 1800 截断 bug 回归）：关键句位于 chunk 中部（>200 字符处）
    #    必须完整入选——旧实现整 chunk 一条（数百字符）后被 serve 层 [:200] 截掉
    LONG = (
        "参保职工在医保定点医疗机构看病就医，可按规定报销医疗费用。具体待遇保障内容如下："
        "随用人单位参加职工医保的在职职工个人缴纳的基本医疗保险费计入个人账户，"
        "单位缴纳的基本医疗保险费全部计入统筹基金。个人账户资金可用于支付参保人近亲属。"
        "参保职工在定点医疗机构门诊时发生的普通门诊费用，按规定纳入统筹基金支付范围。"
        "在一个自然年度内，在职职工普通门诊统筹年度支付限额1800元，"
        "退休人员年度支付限额2300元。"
        "参保人员罹患需长期或终身在门诊治疗且医疗费用较高的疾病，在定点医疗机构发生的"
        "门诊政策范围内医疗费用，医保按比例报销。")
    out = extract_excerpts(LONG, "在职职工普通门诊统筹年度最高支付限额是多少？",
                           top_n=3)
    hit = next((e for e in out if "1800" in e["text"]), None)
    check("关键句入选（含 1800）", hit is not None, f"out={out}")
    check("关键句为完整单句（非整 chunk）",
          hit is not None and hit["text"].endswith("。") and len(hit["text"]) <= 60,
          f"len={len(hit['text']) if hit else None}")

    # 6) clip_sentence：截断按句界回退（宁可少取一句，不截半句）
    sent3 = ("第一句内容比较长超过上限。第二句内容比较长超过上限。"
             "第三句内容比较长超过上限。")
    check("clip 超限回退句界", clip_sentence(sent3, 14) == "第一句内容比较长超过上限。",
          repr(clip_sentence(sent3, 14)))
    check("clip 未超限原样", clip_sentence("短句。", 14) == "短句。")
    check("clip 无句号硬截",
          clip_sentence("超长句" * 10, 14) == ("超长句" * 10)[:14],
          repr(clip_sentence("超长句" * 10, 14)))


    print(f"RESULT: {_ok} ok / {_fail} fail")
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
