"""T003：policies 表迁移断言（data-model.md 验证规则 1-3 的 DB 层部分）

用法：cd rag && uv run python tests/test_policies_table.py
"""
import os

import psycopg

HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_policies"

MIGRATION = os.path.join(os.path.dirname(__file__), "..", "migrations", "001_policies.sql")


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
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()

    with open(MIGRATION, encoding="utf-8") as f:
        sql = f.read()
    conn = admin_conn(TEST_DB)
    conn.execute(sql)

    # 四状态样例全部可插入（已废止样例带 repeal_date，符合规则 2）
    rows = [
        ("现行有效样例", "A-001", "现行有效", None),
        ("已废止样例", "A-002", "已废止", "2025-01-01"),
        ("已修订样例", "A-003", "已修订", None),
        ("未确认样例", "A-004", "未确认", None),
    ]
    for title, doc_no, status, repeal_date in rows:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " repeal_date, source_url)"
            " VALUES (%s, %s, '测试机关', '2025-01-01', %s, %s, 'https://example.com')",
            (title, doc_no, status, repeal_date))
    n = conn.execute("SELECT count(*) FROM policies").fetchone()[0]
    assert n == 4, f"应插入 4 行，实际 {n}"
    print("[OK] 四状态样例插入成功")

    # 规则 1：非法枚举被拒
    def bad_enum():
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status, source_url)"
            " VALUES ('x', 'B-001', 'x', '2025-01-01', '有效', 'https://e.com')")
    expect_fail(bad_enum, "非法枚举")

    # 规则 3：supersedes_id 非空但 status≠已修订 → 被拒
    def bad_supersedes_status():
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " supersedes_id, source_url)"
            " VALUES ('x', 'B-002', 'x', '2025-01-01', '现行有效', 1, 'https://e.com')")
    expect_fail(bad_supersedes_status, "supersedes 与状态不匹配")

    # supersedes 指向不存在的 id → 外键被拒
    def bad_fk():
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " supersedes_id, source_url)"
            " VALUES ('x', 'B-003', 'x', '2025-01-01', '已修订', 999, 'https://e.com')")
    expect_fail(bad_fk, "supersedes 外键越界")

    # 规则 2：已废止 + repeal_date 空 + validity_note 空 → 被拒
    def bad_repeal():
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status, source_url)"
            " VALUES ('x', 'B-004', 'x', '2025-01-01', '已废止', 'https://e.com')")
    expect_fail(bad_repeal, "废止缺日期缺说明")

    # 合法修订链：已修订行挂 supersedes_id
    conn.execute("UPDATE policies SET supersedes_id = 1 WHERE doc_no = 'A-003'")
    got = conn.execute(
        "SELECT supersedes_id FROM policies WHERE doc_no = 'A-003'").fetchone()[0]
    assert got == 1, "合法 supersedes 应写入"
    print("[OK] 合法修订链写入成功")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
