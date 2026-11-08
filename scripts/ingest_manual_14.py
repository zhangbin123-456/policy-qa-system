"""手工补录：郑政〔2025〕14号 清理结果公告（004 T013 quickstart §3 演示点名文件）。

页面 data/raw/public/9804643 有文号有日期，但标题无三域关键词被域过滤跳过
（跨域权威公告——429/277/21 三清单的发布载体，时效基线本身）。
域留空（cross-domain），列表"全部"可见；补录后生成 embedding。
用法：cd rag && uv run python ../scripts/ingest_manual_14.py
"""
import io
import json
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
SRC_DIR = os.path.join(ROOT, "data", "raw", "public", "9804643")
DOC_NO = "郑政〔2025〕14号"


def main():
    meta = json.load(io.open(os.path.join(SRC_DIR, "meta.json"), encoding="utf-8"))
    content = io.open(os.path.join(SRC_DIR, "article.content.txt"),
                      encoding="utf-8").read()
    url = meta.get("source_url", "")
    atts = meta.get("attachments", [])
    raw_meta = json.dumps(
        {"attachments": [{"name": a.get("file", ""), "kind": "pdf",
                          "url": a.get("url", "")[:200]} for a in atts],
         "parse_warning": False},
        ensure_ascii=False)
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
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::vector, %s, %s, %s, %s)",
        (meta["title"], DOC_NO, meta["issuing_org"], meta["publish_date"],
         "现行有效", "时效清理基线公告（三清单发布载体）", url, content,
         "[" + ",".join(str(float(x)) for x in vec) + "]", "", "市", "pdf",
         raw_meta))
    print("inserted: %s (domain='' cross-domain, kind=pdf, att=%d)" %
          (DOC_NO, len(atts)))


if __name__ == "__main__":
    main()
