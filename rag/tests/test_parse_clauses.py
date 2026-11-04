"""T005：条款级切分断言（parse_clauses）

覆盖：条 = 一个 chunk / 条内（一）（二）不拆 / 表格整表保留 /
章标题作为元数据 / 无条款结构按长度兜底
用法：cd rag && uv run python tests/test_parse_clauses.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.parse_clauses import parse_clauses  # noqa: E402

SAMPLE = """郑州市住房公积金提取管理办法

第一章 总则

第一条 为加强住房公积金管理，制定本办法。

第二条 职工有下列情形之一的，可以提取住房公积金：
（一）购买、建造、翻建、大修自住住房的；
（二）偿还购房贷款本息的。

第二章 提取额度

第三条 提取额度不得超过实际支出。

| 情形 | 额度 |
|---|---|
| 租房 | 每月不超过1500元 |
| 购房 | 不超过房价款 |
"""


def main():
    chunks = parse_clauses(SAMPLE)
    assert len(chunks) == 4, f"应 4 个 chunk（前言+3 条），实际 {len(chunks)}"
    print("[OK] chunk 数 = 4（前言 + 3 条）")

    assert chunks[0]["clause_no"] is None and "管理办法" in chunks[0]["text"]
    print("[OK] 前言 chunk（无条款号）")

    # 条款号与原文一一对应
    got = [c["clause_no"] for c in chunks if c["clause_no"]]
    assert got == ["第一条", "第二条", "第三条"], f"条款号序列错误: {got}"
    print("[OK] 条款号序列：第一条/第二条/第三条")

    # 章标题作为元数据
    assert chunks[1]["chapter"] == "第一章 总则"
    assert chunks[3]["chapter"] == "第二章 提取额度"
    print("[OK] 章标题元数据")

    # 条内（一）（二）不拆
    assert "（一）" in chunks[2]["text"] and "（二）" in chunks[2]["text"]
    print("[OK] 条内（一）（二）不拆")

    # 表格整表保留
    assert "| 租房 |" in chunks[3]["text"] and "| 购房 |" in chunks[3]["text"]
    print("[OK] 表格整表保留在第三条内")

    # 无条款结构：按长度兜底（512-800 字区间）
    para = "这是说明内容段落。" * 20
    plain = "本指南无条款结构。\n\n" + "\n\n".join([para] * 10)
    chunks2 = parse_clauses(plain)
    assert all(c["clause_no"] is None for c in chunks2)
    assert all(len(c["text"]) <= 800 for c in chunks2)
    assert len(chunks2) >= 3, f"长文本应切成多段，实际 {len(chunks2)}"
    print(f"[OK] 无条款结构兜底切分：{len(chunks2)} 段，每段 ≤800 字")

    print("ALL PASS")


if __name__ == "__main__":
    main()
