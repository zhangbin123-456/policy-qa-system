"""T018：data-model.md 8 条验证规则整合断言（Given/When/Then 对应）

1. status 仅四枚举值           → DB CHECK（迁移）
2. 废止缺日期 → note 必填      → DB CHECK（迁移）
3. supersedes 非空 → 已修订    → DB CHECK（迁移）
4. 默认检索不含已废止          → filtered_search 默认
5. include_historical 含废止带状态 → filtered_search 历史
6. 未确认召回触发提示标记      → include_unconfirmed
7. 超龄（>5 年且不在清单）降权 → whitelist_doc_nos
8. 冲突以最新清单为准+写日志   → resolve_sources / write_conflict_log
用法：cd rag && uv run python tests/test_validity_rules.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.annotate_validity import resolve_sources  # noqa: E402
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
TEST_DB = "test_001_rules"
DIM = 1024


def vec(i: int, val: float = 0.9) -> str:
    v = ["0"] * DIM
    v[i] = str(val)
    return "[" + ",".join(v) + "]"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def expect_fail(fn, label):
    try:
        fn()
    except psycopg.Error:
        print(f"[OK] 规则 {label}: DB 拒绝")
        return
    raise AssertionError(f"[FAIL] 规则 {label}: 未被拒绝")


def main():
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    for m in MIGRATIONS:
        conn.execute(open(m, encoding="utf-8").read())

    ins = ("INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
           " repeal_date, validity_note, source_url, embedding)"
           " VALUES (%s, %s, '测试机关', %s, %s, %s, %s, 'https://e.com', %s::vector)")

    # 规则 1：非法枚举被拒
    expect_fail(lambda: conn.execute(ins, ("x", "R-01", "2025-01-01", "有效",
                                           None, None, vec(0))), "1·非法枚举")
    # 规则 2：废止缺日期缺说明被拒
    expect_fail(lambda: conn.execute(ins, ("x", "R-02", "2025-01-01", "已废止",
                                           None, None, vec(0))), "2·废止缺日期缺note")
    # 规则 3：supersedes 挂非已修订被拒
    conn.execute(ins, ("现行", "R-03a", "2025-01-01", "现行有效", None, None, vec(0)))
    conn.execute(ins, ("废止", "R-03b", "2025-01-01", "已废止", "2024-01-01",
                       "依据清理公告判定", vec(1)))
    expect_fail(lambda: conn.execute(
        "UPDATE policies SET supersedes_id = (SELECT id FROM policies WHERE doc_no='R-03a')"
        " WHERE doc_no='R-03b'"), "3·supersedes 挂已废止")

    # 规则 4-7（检索层）
    conn.execute(ins, ("现行新", "R-04", "2024-01-01", "现行有效", None, None, vec(2)))
    conn.execute(ins, ("未确认", "R-06", "2024-01-01", "未确认", None, None, vec(3)))
    conn.execute(ins, ("超龄", "R-07", "2015-01-01", "现行有效", None, None, vec(4)))

    q = [float(x) for x in vec(2, 0.9).strip("[]").split(",")]
    dflt = filtered_search(conn, q, top_k=10)
    assert all(x["status"] == "现行有效" for x in dflt), "规则 4 违反"
    print("[OK] 规则 4: 默认检索零已废止")

    hist = filtered_search(conn, q, top_k=10, include_historical=True)
    r3b = [x for x in hist if x["doc_no"] == "R-03b"]
    assert r3b and r3b[0]["status"] == "已废止", "规则 5 违反"
    print("[OK] 规则 5: include_historical 含已废止且带 status")

    unc = filtered_search(conn, q, top_k=10, include_unconfirmed=True)
    r6 = [x for x in unc if x["doc_no"] == "R-06"]
    assert r6 and r6[0]["needs_disclaimer"] is True, "规则 6 违反"
    print("[OK] 规则 6: 未确认召回 needs_disclaimer=True")

    stale = filtered_search(conn, q, top_k=10, whitelist_doc_nos={"R-04"})
    order = [x["doc_no"] for x in stale]
    assert order[-1] == "R-07" and \
        [x for x in stale if x["doc_no"] == "R-07"][0]["needs_disclaimer"] is True, \
        "规则 7 违反"
    print("[OK] 规则 7: 超龄降权排序靠后且标记")

    # 规则 8：冲突裁决
    merged, log_lines = resolve_sources([
        {"source": "郑政〔2022〕6号", "entries": {"X": "废止"}},
        {"source": "郑政〔2025〕14号", "entries": {"X": "继续有效"}},
    ])
    assert merged["X"] == ("继续有效", "郑政〔2025〕14号") and len(log_lines) == 1
    print("[OK] 规则 8: 冲突以最新清单为准且生成日志")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
