"""T012：历史询问意图识别 + AC-F3-03 场景（触发词 → include_historical 放行）

用法：cd rag && uv run python tests/test_historical_intent.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.historical_intent import detect_historical_intent  # noqa: E402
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
TEST_DB = "test_001_historical"
DIM = 1024


def vec(i: int) -> str:
    v = ["0"] * DIM
    v[i] = "1"
    return "[" + ",".join(v) + "]"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main():
    # ---- 意图识别 ----
    hits = ["2022 年时公积金提取的规定是什么",
            "2021年以前的规定是什么",
            "以前的规定是怎样的",
            "旧政策怎么说的",
            "原来怎么规定的",
            "废止前的标准是多少",
            "历史上的规定",
            "郑州市2002年加强住房公积金管理的通知现在还执行吗",
            "2025年度缴存基数文件还执行吗",
            "大专学历能在郑州直接落户吗"]
    for q in hits:
        assert detect_historical_intent(q), f"应识别为历史询问: {q}"
    misses = ["租房提取公积金需要什么材料",
              "门诊报销比例是多少",
              "人才落户需要什么条件",
              "2025 年新政策是什么",
              "我2019年开始缴存公积金"]  # 个人历史年份不误报
    for q in misses:
        assert not detect_historical_intent(q), f"不应识别为历史询问: {q}"
    print("[OK] 触发词识别 10 命中 / 5 排除")

    # ---- AC-F3-03 端到端：历史询问放行已废止且带 status ----
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    for m in MIGRATIONS:
        conn.execute(open(m, encoding="utf-8").read())
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
        " repeal_date, validity_note, source_url, embedding)"
        " VALUES ('现行提取办法', 'A-001', '测试机关', '2024-01-01', '现行有效',"
        " NULL, NULL, 'https://e.com', %s::vector),"
        " ('2022 提取办法', 'B-001', '测试机关', '2022-01-01', '已废止',"
        " '2024-01-01', '依据清理公告判定', 'https://e.com', %s::vector)",
        (vec(0), vec(1)))

    q = [float(x) for x in vec(1).strip("[]").split(",")]
    r_default = filtered_search(conn, q, top_k=10)
    assert [x["doc_no"] for x in r_default] == ["A-001"], "默认不得含已废止"
    r_hist = filtered_search(conn, q, top_k=10, include_historical=True)
    got = [x for x in r_hist if x["doc_no"] == "B-001"]
    assert got and got[0]["status"] == "已废止", "历史放行须带 status=已废止（角标数据）"
    print("[OK] AC-F3-03：默认零废止；历史询问放行且带已废止状态")

    # 评测修复（2026-11-10）：历史询问应召回未确认文件（题 21/29 的 18 号漏召根因）
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
        " source_url, embedding)"
        " VALUES ('2026 基数通知', 'C-001', '测试机关', '2026-01-01', '未确认',"
        " 'https://e.com', %s::vector)",
        (vec(2),))
    q2 = [float(x) for x in vec(2).strip("[]").split(",")]
    r_hist2 = filtered_search(conn, q2, top_k=10, include_historical=True)
    assert any(x["doc_no"] == "C-001" for x in r_hist2), \
        "历史询问应召回未确认文件"
    print("[OK] 历史询问召回未确认文件")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
