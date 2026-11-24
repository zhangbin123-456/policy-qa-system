"""008 T007-rag /health 就绪语义 + ensure_live 重连保障（code-review 修复）。

用法：cd rag && uv run python tests/test_health.py
真库 scratch DB（test_008_health_py；与 backend 同名前缀错开防并发串扰）。
路由薄封装（/health → 200/503）由 compose healthcheck 真栈断言（T009）。
输出 ASCII 标记。
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.serve import db_health, ensure_live  # noqa: E402

HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_008_health_py"

_fail = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail
    if cond:
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


def connect(dbname: str) -> psycopg.Connection:
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main() -> int:
    admin = connect("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()

    conn = connect(TEST_DB)
    check("healthy conn -> True", db_health(conn) is True)
    conn.close()
    check("closed conn -> False", db_health(conn) is False)

    # ensure_live：健康连接原样返回；死连接经 connect_fn 重建
    conn2 = connect(TEST_DB)
    check("ensure_live healthy passthrough", ensure_live(conn2, connect) is conn2)
    conn2.close()
    check("ensure_live dead conn reconnects",
          ensure_live(conn2, lambda: connect(TEST_DB)) is not conn2)
    # 重建后的连接可用
    revived = ensure_live(conn2, lambda: connect(TEST_DB))
    check("revived conn usable", db_health(revived) is True)
    revived.close()

    admin = connect("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    return _fail


if __name__ == "__main__":
    sys.exit(1 if main() else 0)
