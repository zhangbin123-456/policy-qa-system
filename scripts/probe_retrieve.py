# -*- coding: utf-8 -*-
"""probe_retrieve.py - 检索得分探针（演练诊断用，临时脚本）"""
import json
import sys
import urllib.request

RAG = "http://localhost:8100/retrieve"

PROBES = [
    ("那离职后呢？", "公积金"),
    ("2021 年郑州公积金租房提取每月最高多少？", "公积金"),
    ("2025年度缴存基数现在还有效吗？", "公积金"),
    ("租房提取公积金需要什么材料、能提多少？ 那离职后呢？", "公积金"),
    ("租房提取公积金需要什么材料、能提多少？ 那离职后呢", "公积金"),
]


def probe(question: str, domain: str) -> None:
    body = json.dumps({
        "question": question,
        "top_k": 5,
        "include_historical": False,
        "include_unconfirmed": True,
        "domain": domain,
    }).encode("utf-8")
    req = urllib.request.Request(RAG, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    hits = data.get("hits", [])
    print(f"\n== {question} ({domain}) top={len(hits)}")
    for h in hits[:5]:
        print(f"  {h.get('score')}  {h.get('doc_no')}  {h.get('title', '')[:28]}  status={h.get('status')}")


def main() -> None:
    for q, d in PROBES:
        try:
            probe(q, d)
        except Exception as e:
            print(f"ERROR: {q}: {e}")


if __name__ == "__main__":
    sys.exit(main())
