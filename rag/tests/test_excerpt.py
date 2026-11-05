"""T006-rag：extract_excerpts 条款片段提取断言（citations 事件的 clause/excerpt 数据源）

用法：cd rag && uv run python tests/test_excerpt.py
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.excerpt import extract_excerpts  # noqa: E402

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

    print(f"RESULT: {_ok} ok / {_fail} fail")
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
