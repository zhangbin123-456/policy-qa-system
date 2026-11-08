"""T009：修订链落库断言（人工映射 ≥2 条 + DB 约束 + 现行版本查询）

用法：cd rag && uv run python tests/test_supersedes.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.supersede_loader import load_supersede_mappings, apply_supersedes  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MAPPINGS = os.path.join(ROOT, "data", "supersede-mappings.md")
MIGRATION = os.path.join(ROOT, "rag", "migrations", "001_policies.sql")

HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_supersedes"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def expect_fail(fn, label):
    try:
        fn()
    except psycopg.Error:
        print(f"[OK] {label}: 被拒")
        return
    raise AssertionError(f"[FAIL] {label}: 未被拒绝")


def main():
    maps = load_supersede_mappings(MAPPINGS)
    assert len(maps) >= 2, f"映射应 ≥2 条，实际 {len(maps)}"
    print(f"[OK] 映射文件解析 {len(maps)} 条")

    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    conn.execute(open(MIGRATION, encoding="utf-8").read())

    # 种子：已修订源行 ×2 + 现行目标行 ×2（映射的双方，按文号去重）
    # 第四步数据采集起：映射可链式（A→B、B→C）——源状态优先
    pairs = {}
    for m in maps:
        pairs.setdefault(m["supersedes_doc_no"], "现行有效")
        pairs[m["doc_no"]] = "已修订"
    for doc_no, status in pairs.items():
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url) VALUES (%s, %s, '测试机关', '2025-01-01', %s, 'https://e.com')",
            (f"样例{doc_no}", doc_no, status))

    # 落库
    res = apply_supersedes(conn, maps)
    assert res["applied"] == len(maps), f"应落 {len(maps)} 条映射，实际 {res}"
    assert res["missing"] == [], f"目标都应存在，missing={res['missing']}"
    print(f"[OK] 落库 {res['applied']} 条，missing={res['missing']}")

    # 映射查询返回现行版本信息
    for m in maps:
        row = conn.execute(
            "SELECT s.doc_no, s.title FROM policies p JOIN policies s"
            " ON s.id = p.supersedes_id WHERE p.doc_no = %s",
            (m["doc_no"],)).fetchone()
        assert row and row[0] == m["supersedes_doc_no"], f"映射查询错误: {m}"
    print("[OK] 映射查询返回现行版本 doc_no/title")

    # 非法：对现行有效行挂 supersedes → DB 拒绝（链式映射下取状态为现行有效的行）
    current = next(d for d, s in pairs.items() if s == "现行有效")
    def bad_status():
        conn.execute(
            "UPDATE policies SET supersedes_id = 1 WHERE doc_no = %s", (current,))
    expect_fail(bad_status, "现行有效行挂 supersedes")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
