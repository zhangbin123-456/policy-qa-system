"""数字断言比对：stage2 答案中的数字片段 vs 引用文件原文（只读 DB）

用法：cd rag && uv run python ../scripts/eval_assert_check.py
输出：data/eval-assert-report.md（UTF-8，中文不进控制台）
"""
import io
import json
import os
import re
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
PARTIAL = os.path.join(ROOT, "data", "eval-stage2-partial.jsonl")
OUT = os.path.join(ROOT, "data", "eval-assert-report.md")

NUM_RE = re.compile(r"\d+(?:\.\d+)?\s*(?:万元|％|%|年|个月|月|日|倍|周岁|岁|个|档|元)")


def main():
    for f in _default_env_files():
        load_env_file(f)
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname=os.environ.get("POSTGRES_DB", "postgres"),
        autocommit=True,
    )
    recs = []
    with open(PARTIAL, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                recs.append(json.loads(line))
    lines = ["# 数字断言比对报告\n",
             "> 每题：答案中的数字片段 → 是否出现在该题引用文件原文（content_md）\n",
             "> YES=原文出现；-=原文未出现。陷阱题/兜底题无答案的跳过。\n\n"]
    for rec in sorted(recs, key=lambda r: r["id"]):
        if rec.get("disclaimer"):
            continue
        nums = []
        for m in NUM_RE.finditer(rec.get("answer", "")):
            s = m.group(0)
            if s not in nums:
                nums.append(s)
        docs = {}
        for h in rec.get("hits", [])[:5]:
            row = conn.execute(
                "SELECT content_md FROM policies WHERE doc_no=%s AND title LIKE %s LIMIT 1",
                (h["doc_no"], h["title"][:20] + "%")).fetchone()
            if row and row[0]:
                docs[h["doc_no"]] = row[0]
        if not nums:
            continue
        lines.append("## %d. %s\n\n" % (rec["id"], rec["question"]))
        header = "| 数字片段 | " + " | ".join(d or "-" for d in docs) + " |\n"
        lines.append(header)
        lines.append("|---" * (len(docs) + 1) + "|\n")
        for s in nums:
            cells = ["YES" if s in txt else "-" for txt in docs.values()]
            lines.append("| %s | %s |\n" % (s, " | ".join(cells)))
        lines.append("\n")
    conn.close()
    with io.open(OUT, "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("assert report done: %d records" % len(recs))


if __name__ == "__main__":
    main()
