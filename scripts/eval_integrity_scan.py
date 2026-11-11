"""库内政策 content_md 完整性普查（只读 DB）

用法：cd rag && uv run python ../scripts/eval_integrity_scan.py
输出：data/integrity-scan.md（UTF-8，中文不进控制台）
判定：<500 字符为可疑截断；<200 为严重截断
"""
import io
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "data", "integrity-scan.md")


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
    rows = conn.execute(
        "SELECT domain, doc_no, title, status, length(coalesce(content_md,'')) "
        "FROM policies ORDER BY length(coalesce(content_md,'')) ASC"
    ).fetchall()
    conn.close()
    lines = ["# 库内政策完整性普查\n",
             "> 按 content_md 长度升序；<500 可疑截断，<200 严重截断\n\n",
             "| 域 | 文号 | 标题 | 状态 | 字符数 | 判定 |\n|---|---|---|---|---|---|\n"]
    suspects = []
    for d, doc, title, st, ln in rows:
        if ln < 200:
            j = "严重截断"
        elif ln < 500:
            j = "可疑截断"
        elif ln < 1000:
            j = "偏短"
        else:
            j = ""
        if j:
            suspects.append(doc)
        lines.append("| %s | %s | %s | %s | %d | %s |\n" % (
            d or "", doc or "", (title or "")[:40], st or "", ln, j))
    lines.append("\n## 需重采名单\n\n")
    if suspects:
        for s in suspects:
            lines.append("- %s\n" % s)
    else:
        lines.append("（无）\n")
    with io.open(OUT, "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("integrity scan done: %d rows, %d suspects" % (len(rows), len(suspects)))


if __name__ == "__main__":
    main()
