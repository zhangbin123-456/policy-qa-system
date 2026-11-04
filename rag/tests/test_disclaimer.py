"""T013：未确认召回与 needs_disclaimer 标记（FR-005，契约 §3 形状）

用法：cd rag && uv run python tests/test_disclaimer.py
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
TEST_DB = "test_001_disclaimer"
DIM = 1024


def vec(i: int) -> str:
    v = ["0"] * DIM
    v[i] = "1"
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

    for doc_no, status, i in [("A-001", "现行有效", 0), ("U-001", "未确认", 1)]:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, embedding) VALUES (%s, %s, '测试机关', '2024-01-01', %s,"
            " 'https://e.com', %s::vector)",
            (f"样本{doc_no}", doc_no, status, vec(i)))

    q = [float(x) for x in vec(0).strip("[]").split(",")]

    # 默认：不含未确认
    r_default = filtered_search(conn, q, top_k=10)
    assert [x["doc_no"] for x in r_default] == ["A-001"], "默认不得含未确认"
    print("[OK] 默认检索不含未确认")

    # 兜底召回：未确认带 needs_disclaimer=True，现行有效不带
    r_all = filtered_search(conn, q, top_k=10, include_unconfirmed=True)
    by_no = {x["doc_no"]: x for x in r_all}
    assert "U-001" in by_no, "include_unconfirmed 应召回未确认"
    assert by_no["U-001"]["needs_disclaimer"] is True, "未确认必须 needs_disclaimer=True"
    assert by_no["A-001"]["needs_disclaimer"] is False, "现行有效不得误标"
    print("[OK] include_unconfirmed：未确认召回且 needs_disclaimer=True（契约 §3）")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
