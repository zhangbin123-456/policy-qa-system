"""T014：超龄降权断言（FR-006：>5 年且不在清单 → 降权 + needs_disclaimer）

用法：cd rag && uv run python tests/test_stale_penalty.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.filtered_search import filtered_search  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MIGRATIONS = [
    os.path.join(ROOT, "rag", "migrations", "001_policies.sql"),
    os.path.join(ROOT, "rag", "migrations", "002_embedding.sql"),
]
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_stale"
DIM = 1024


def vec(i: int, val: float = 1.0) -> str:
    v = ["0"] * DIM
    v[i] = str(val)
    return "[" + ",".join(v) + "]"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main():
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    for m in MIGRATIONS:
        conn.execute(open(m, encoding="utf-8").read())

    # 同方向（第 2 维）不同强度：A 近期(2024, 0.85)；B 超龄在清单(2010, 0.8)；
    # C 超龄不在清单(2010, 0.9)——未降权时 C 第一，降权后 C 最后
    rows = [
        ("A-001", "2024-01-01", 0.85),
        ("B-001", "2010-01-01", 0.8),
        ("C-001", "2010-01-01", 0.9),
    ]
    for doc_no, pub, val in rows:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, embedding) VALUES (%s, %s, '测试机关', %s, '现行有效',"
            " 'https://e.com', %s::vector)",
            (f"样本{doc_no}", doc_no, pub, vec(2, val)))

    whitelist = {"A-001", "B-001"}
    q = [float(x) for x in vec(2).strip("[]").split(",")]  # 查询向量最贴近 C

    r = filtered_search(conn, q, top_k=10, whitelist_doc_nos=whitelist)
    order = [x["doc_no"] for x in r]
    assert order[-1] == "C-001", f"超龄且不在清单的 C 应排最后: {order}"
    by_no = {x["doc_no"]: x for x in r}
    assert by_no["C-001"]["needs_disclaimer"] is True, "C 应 needs_disclaimer=True"
    assert by_no["B-001"]["needs_disclaimer"] is False, "B（在清单）不受影响"
    assert by_no["A-001"]["needs_disclaimer"] is False, "A（5 年内）不受影响"
    print("[OK] 超龄降权：C 排最后且标记；B/A 不受影响")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
