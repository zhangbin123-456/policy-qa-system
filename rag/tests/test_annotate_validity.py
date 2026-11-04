"""T006：annotate_validity 断言（对照表比对落 status + 未覆盖入队列）

用法：cd rag && uv run python tests/test_annotate_validity.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402
from rag.ingest.annotate_validity import annotate, annotate_validity_db  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
WHITELIST = os.path.join(ROOT, "data", "validity-whitelist.md")
MIGRATION = os.path.join(ROOT, "rag", "migrations", "001_policies.sql")

HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_annotate"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main():
    wl = load_whitelist(WHITELIST)
    assert len(wl) == 429, f"对照表应 429 条，实际 {len(wl)}"
    print("[OK] 对照表加载 429 条")

    # ---- 纯函数：10 条文号（5 命中 / 5 未覆盖） ----
    covered = [w["doc_no"] for w in wl[:5]]
    uncovered = ["郑政〔1900〕1号", "郑政〔1900〕2号", "郑政〔1900〕3号",
                 "郑政〔1900〕4号", "郑政〔1900〕5号"]
    rows = [{"id": i, "doc_no": d} for i, d in enumerate(covered + uncovered)]
    out, queue = annotate(rows, {w["doc_no"]: w for w in wl})

    for r in out[:5]:
        assert r["status"] == "现行有效" and r["validity_note"], "命中行须落现行有效+note"
    for r in out[5:]:
        assert r["status"] == "未确认" and r["validity_note"] is None
    assert queue == uncovered, f"队列应等于未覆盖集: {queue}"
    print("[OK] 纯函数：5 命中 → 现行有效+note；5 未覆盖 → 未确认+入队")

    # ---- DB 回写：scratch 库插入 10 行后执行标注 ----
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    conn.execute(open(MIGRATION, encoding="utf-8").read())
    for i, d in enumerate(covered + uncovered):
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url) VALUES (%s, %s, '测试机关', '2025-01-01', %s, 'https://e.com')",
            (f"样本{i}", d, "未确认"))

    queue_path = os.path.join(ROOT, "data", ".test-manual-queue.md")
    if os.path.exists(queue_path):
        os.remove(queue_path)
    updated, queue2 = annotate_validity_db(conn, WHITELIST, queue_path)
    assert updated == 5, f"应更新 5 行，实际 {updated}"
    got = conn.execute(
        "SELECT status, validity_note FROM policies WHERE status='现行有效'").fetchall()
    assert len(got) == 5 and all(note for _, note in got), "DB 中 5 行现行有效且 note 非空"
    unc = conn.execute("SELECT count(*) FROM policies WHERE status='未确认'").fetchone()[0]
    assert unc == 5, f"DB 中未确认应 5 行，实际 {unc}"
    assert os.path.exists(queue_path), "人工标注队列文件应生成"
    qlines = open(queue_path, encoding="utf-8").read().splitlines()
    assert len(qlines) == 5, f"队列应 5 条，实际 {len(qlines)}"
    print("[OK] DB 回写：5 现行有效（带 note）+ 5 未确认 + 队列文件 5 条")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    os.remove(queue_path)
    print("ALL PASS")


if __name__ == "__main__":
    main()
