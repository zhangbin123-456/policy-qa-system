"""评测修复数据补丁 5：18号月缴存额真值补录（2026-11-11 用户官网核对）

真值：2026年度郑州住房公积金月缴存额上限为6924元，下限为236元。
用法：cd rag && uv run python ../scripts/eval_fix_data5.py
"""
import hashlib
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

TRUTH = ("【缴存额真值（官网核对 2026-11-11）】"
         "2026年度郑州住房公积金月缴存额上限为6924元，下限为236元。")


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
    row = conn.execute(
        "SELECT id, title, content_md FROM policies WHERE doc_no='郑公积金〔2026〕18号'"
        " LIMIT 1").fetchone()
    if not row:
        print("warn: 18号未找到")
        conn.close()
        return
    pid, title, old = row
    new = TRUTH + "\n\n" + (old or "")
    vec = embed_http((title + new)[:1500])
    vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
    conn.execute(
        "UPDATE policies SET content_md=%s, content_hash=%s, updated_at=now(),"
        " embedding=%s::vector WHERE id=%s",
        (new, hashlib.md5(new.encode()).hexdigest(), vec_str, pid))
    conn.close()
    print("patched 18号 id=%s" % pid)


if __name__ == "__main__":
    main()
