"""T007：filtered_search 断言（默认只回现行有效，向量+元数据同查询）

用法：cd rag && uv run python tests/test_filtered_search.py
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
TEST_DB = "test_001_search"

DIM = 1024


def vec(i: int, val: float) -> str:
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

    # 3 现行有效（A/B/C 各自独有坐标）+ 2 已废止（D 贴近 A、E 贴近 B）
    rows = [
        ("A-001", "现行有效", 0, 1.0, "2025-01-01"),
        ("B-001", "现行有效", 1, 1.0, "2025-01-01"),
        ("C-001", "现行有效", 2, 1.0, "2025-01-01"),
        ("D-001", "已废止", 0, 0.9, "2025-01-01"),
        ("E-001", "已废止", 1, 0.9, "2025-01-01"),
    ]
    for doc_no, status, i, val, pub in rows:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " repeal_date, source_url, embedding)"
            " VALUES (%s, %s, '测试机关', %s, %s, %s, 'https://e.com', %s::vector)",
            (f"样本{doc_no}", doc_no, pub, status,
             "2020-01-01" if status == "已废止" else None, vec(i, val)))

    # 查询向量 = 已废止 D 的方向：即便相似，也绝不可回 D
    results = filtered_search(conn, [float(x) for x in vec(0, 0.9).strip("[]").split(",")])
    assert len(results) > 0, "应有结果"
    assert all(r["status"] == "现行有效" for r in results), "结果必须全部现行有效"
    doc_nos = [r["doc_no"] for r in results]
    assert "D-001" not in doc_nos and "E-001" not in doc_nos, "已废止样本不得出现"
    assert doc_nos[0] == "A-001", f"相似度排序首位应为 A，实际 {doc_nos[0]}"
    print("[OK] 已废止零召回，相似度排序正确（首位 A）")

    # top_k 生效
    r2 = filtered_search(conn, [0.0] * DIM, top_k=2)
    assert len(r2) == 2, f"top_k=2 应回 2 条，实际 {len(r2)}"
    print("[OK] top_k=2 生效")

    # 含 NULL embedding 的行不报错且不返回
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status, source_url)"
        " VALUES ('无向量', 'F-001', '测试机关', '2025-01-01', '现行有效', 'https://e.com')")
    r3 = filtered_search(conn, [0.0] * DIM)
    assert all("F-001" != r["doc_no"] for r in r3)
    print("[OK] NULL 向量行被排除")

    # 已修订降权（评测标定 2026-11-10）：R 已修订相似度更高，仍应排在现行 C 之后
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
        " source_url, embedding)"
        " VALUES ('修订样本', 'R-001', '测试机关', '2025-01-01', '已修订',"
        " 'https://e.com', %s::vector)",
        (vec(2, 0.99),))
    r4 = filtered_search(
        conn, [float(x) for x in vec(2, 0.9).strip("[]").split(",")],
        include_historical=True, top_k=5)
    d4 = [r["doc_no"] for r in r4]
    assert "R-001" in d4, "include_historical 应召回已修订文件"
    assert d4.index("C-001") < d4.index("R-001"), "已修订文件应降权排在现行有效之后"
    print("[OK] 已修订文件降权（现行 C 先于已修订 R）")

    # 文号直提置顶（评测修复 2026-11-11）：问题含具体文号时该文件强制置顶
    r5 = filtered_search(
        conn, [float(x) for x in vec(2, 0.9).strip("[]").split(",")],
        top_k=5, hint_doc_nos=["A-001"])
    assert r5[0]["doc_no"] == "A-001", "hint 文号应置顶（即使相似度低）"
    print("[OK] 文号直提置顶（A 置顶于相似度更高的 C）")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
