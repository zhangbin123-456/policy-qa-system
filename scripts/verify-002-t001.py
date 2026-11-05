"""T001 验证：001 交付物可用（filtered_search 真库冒烟）。

用法（worktree 根目录）：uv 环境 python scripts/verify-002-t001.py
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from rag.retrieve.filtered_search import filtered_search  # noqa: E402

HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
DB = os.environ.get("POSTGRES_DB", "postgres")

DIM = 1024
NEED_FIELDS = {"id", "doc_no", "title", "status", "score",
               "replacement", "official_guidance", "needs_disclaimer"}


def main() -> int:
    conn = psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=DB)
    try:
        v = [0.0] * DIM
        ok = True

        r1 = filtered_search(conn, v, top_k=30)
        st1 = {x["status"] for x in r1}
        print(f"[{'OK' if st1 == {'现行有效'} else 'FAIL'}] default statuses={sorted(st1)} count={len(r1)}")
        ok &= st1 == {"现行有效"}

        r2 = filtered_search(conn, v, top_k=30, include_historical=True)
        st2 = {x["status"] for x in r2}
        print(f"[{'OK' if st2 == {'已废止','已修订','现行有效'} else 'FAIL'}] historical statuses={sorted(st2)} count={len(r2)}")
        ok &= st2 == {"已废止", "已修订", "现行有效"}

        if r1:
            missing = NEED_FIELDS - set(r1[0].keys())
            print(f"[{'OK' if not missing else 'FAIL'}] field shape missing={sorted(missing) or 'none'}")
            ok &= not missing
        else:
            print("[FAIL] no rows returned")
            ok = False

        print("RESULT:", "PASS" if ok else "FAIL")
        return 0 if ok else 1
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
