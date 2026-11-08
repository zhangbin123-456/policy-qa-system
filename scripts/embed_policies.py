"""离线 embedding 批处理：policies.embedding IS NULL 的行 → title+content 向量。

002 样例同构（seed_qa_samples.py）：embed_http(title + content_md)；
长文截断 1500 字（embedding 输入上限保护）。批量限速 0.2s/次防免费档限频。
幂等：只处理 embedding IS NULL 的行。
用法：cd rag && uv run python ../scripts/embed_policies.py
"""
import os
import sys
import time

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

MAX_CHARS = 1500
SLEEP = 0.2


def main() -> int:
    for f in _default_env_files():
        load_env_file(f)
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname=os.environ.get("POSTGRES_DB", "postgres"), autocommit=True)
    rows = conn.execute(
        "SELECT id, title, content_md FROM policies WHERE embedding IS NULL"
    ).fetchall()
    ok = 0
    for pid, title, content in rows:
        text = (title or "") + (content or "")
        vec = embed_http(text[:MAX_CHARS])
        conn.execute(
            "UPDATE policies SET embedding = %s::vector WHERE id = %s",
            ("[" + ",".join(str(float(x)) for x in vec) + "]", pid))
        ok += 1
        if ok % 10 == 0:
            print("embedded %d/%d" % (ok, len(rows)))
        time.sleep(SLEEP)
    print("done: %d rows embedded" % ok)
    conn.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
