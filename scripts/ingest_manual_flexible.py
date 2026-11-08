"""手工补录：郑州市灵活就业人员住房公积金缴存使用管理办法（用户裁决 2026-11-08）。

页面无文号（data/raw/zzgjj/6610117），doc_no 用诚实占位符（宪法 III 不编造文号）；
source_url 用官方页面。补录后生成 embedding。
用法：cd rag && uv run python ../scripts/ingest_manual_flexible.py
"""
import io
import json
import os
import sys
import time

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC_DIR = os.path.join(ROOT, "data", "raw", "zzgjj", "6610117")
DOC_NO = "无文号-灵活就业缴存管理办法"


def main():
    meta = json.load(io.open(os.path.join(SRC_DIR, "meta.json"), encoding="utf-8"))
    content = io.open(os.path.join(SRC_DIR, "article.content.txt"),
                      encoding="utf-8").read()
    url = meta.get("source_url", "")
    for f in _default_env_files():
        load_env_file(f)
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    vec = embed_http((meta["title"] + content)[:1500])
    conn.execute("DELETE FROM policies WHERE doc_no = %s", (DOC_NO,))
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date,"
        " status, validity_note, source_url, content_md, embedding, domain,"
        " policy_level, attachment_kind, raw_meta)"
        " VALUES (%s, %s, '郑州住房公积金管理中心', %s, '未确认',"
        " '官网发布页面未载明文号', %s, %s, %s::vector, '公积金',"
        " '市', 'text', %s::jsonb)",
        (meta["title"], DOC_NO, meta["publish_date"], url, content,
         "[" + ",".join(str(float(x)) for x in vec) + "]",
         json.dumps({"channel": "zzgjj", "manual": True, "no_doc_no": True},
                    ensure_ascii=False)))
    print("ingested: %s (body=%d)" % (DOC_NO, len(content)))
    conn.close()


if __name__ == "__main__":
    main()
