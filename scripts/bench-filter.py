"""性能基准（m11）：过滤附加开销 <50ms（plan 要求），供面试引用。

用法：cd rag && uv run python ../scripts/bench-filter.py
"""
import os
import sys
import time

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.retrieve.filtered_search import filtered_search  # noqa: E402
from seed_dev_samples import seed_dev_samples  # noqa: E402

DIM = 1024
N = 20


def main():
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    seed_dev_samples(conn)
    q = [0.0] * DIM
    q[2] = 0.9
    wl = set()
    # 预热
    filtered_search(conn, q, top_k=30, whitelist_doc_nos=wl)
    t0 = time.perf_counter()
    for _ in range(N):
        filtered_search(conn, q, top_k=30, whitelist_doc_nos=wl)
    avg_ms = (time.perf_counter() - t0) / N * 1000
    print(f"过滤检索平均耗时: {avg_ms:.2f} ms（{N} 次，含超龄降权路径）")
    print("达标(<50ms):", "是" if avg_ms < 50 else "否")
    conn.close()


if __name__ == "__main__":
    main()
