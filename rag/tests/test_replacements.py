"""T010：filtered_search 替代依据组装断言（FR-004）

- 已修订召回 → replacement 来自 DB 修订链
- 已废止召回 → replacement 来自映射表；无映射 → official_guidance 标记
- 默认（include_historical=False）行为回归不变
用法：cd rag && uv run python tests/test_replacements.py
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
TEST_DB = "test_001_replacements"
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

    rows = [
        ("Z-001", "现行目标文", "现行有效", 0, None, None),
        ("B-001", "修订样本文", "已修订", 1, None, None),
        ("C1-001", "废止有替代文", "已废止", 2, "2025-01-01", "依据清理公告判定"),
        ("C2-001", "废止无替代文", "已废止", 3, "2025-01-01", "依据清理公告判定"),
    ]
    for doc_no, title, status, i, repeal, note in rows:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " repeal_date, validity_note, source_url, embedding)"
            " VALUES (%s, %s, '测试机关', '2025-01-01', %s, %s, %s, 'https://e.com', %s::vector)",
            (title, doc_no, status, repeal, note, vec(i)))
    # DB 修订链：B → Z
    conn.execute(
        "UPDATE policies SET supersedes_id ="
        " (SELECT id FROM policies WHERE doc_no='Z-001') WHERE doc_no='B-001'")

    maps = [{"doc_no": "C1-001", "supersedes_doc_no": "Z-001", "note": "样例"}]
    q = [float(x) for x in vec(0).strip("[]").split(",")]

    # 历史召回：四种形态各就各位
    results = filtered_search(conn, q, top_k=10, include_historical=True,
                              supersede_maps=maps)
    by_no = {r["doc_no"]: r for r in results}
    assert set(by_no) == {"Z-001", "B-001", "C1-001", "C2-001"}, f"历史召回应 4 条: {sorted(by_no)}"

    b = by_no["B-001"]
    assert b["replacement"] == {"doc_no": "Z-001", "title": "现行目标文"}, f"B 替代错误: {b}"
    print("[OK] 已修订 → replacement 来自 DB 修订链")

    c1 = by_no["C1-001"]
    assert c1["replacement"] == {"doc_no": "Z-001", "title": "现行目标文"}, f"C1 替代错误: {c1}"
    assert not c1.get("official_guidance")
    print("[OK] 已废止有替代 → replacement 来自映射表")

    c2 = by_no["C2-001"]
    assert c2["replacement"] is None and c2.get("official_guidance") is True, f"C2 应引导标记: {c2}"
    print("[OK] 已废止无替代 → official_guidance 引导标记")

    z = by_no["Z-001"]
    assert z["replacement"] is None and not z.get("official_guidance")
    print("[OK] 现行有效 → 无替代字段噪音")

    # 默认行为回归：不含任何废止/修订
    r2 = filtered_search(conn, q, top_k=10)
    assert [x["doc_no"] for x in r2] == ["Z-001"], f"默认应只回现行: {[x['doc_no'] for x in r2]}"
    print("[OK] 默认检索回归不变（零废止零修订）")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
