"""T015：degrade 降级卡片断言（FR-011，契约 §4 形状：卡片列表 + 固定文案，无生成文字）

用法：cd rag && uv run python tests/test_degrade.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.degrade import build_degrade_cards, DEGRADE_MESSAGE  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MIGRATIONS = [
    os.path.join(ROOT, "rag", "migrations", "001_policies.sql"),
    os.path.join(ROOT, "rag", "migrations", "002_embedding.sql"),
]
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_degrade"
DIM = 1024
CARD_FIELDS = ["doc_no", "title", "status", "publish_date", "repeal_date",
               "validity_note", "supersedes", "source_url"]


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

    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
        " repeal_date, validity_note, source_url, embedding) VALUES"
        " ('现行甲', 'A-001', '测试机关', '2024-01-01', '现行有效', NULL, NULL, 'https://e.com/a', %s::vector),"
        " ('现行乙', 'B-001', '测试机关', '2023-01-01', '现行有效', NULL, NULL, 'https://e.com/b', %s::vector),"
        " ('废止丙', 'C-001', '测试机关', '2022-01-01', '已废止', '2024-01-01', '依据清理公告判定', 'https://e.com/c', %s::vector)",
        (vec(0, 0.9), vec(0, 0.8), vec(0, 0.7)))

    q = [float(x) for x in vec(0, 0.9).strip("[]").split(",")]
    result = build_degrade_cards(conn, q, top_k=5)

    assert result["message"] == DEGRADE_MESSAGE, "固定文案必须逐字一致"
    assert DEGRADE_MESSAGE == "服务暂时不可用，以下为检索到的相关政策文件（供参考）"
    cards = result["cards"]
    assert len(cards) == 2, f"降级卡片应只含现行有效 2 条，实际 {len(cards)}"
    assert all(sorted(c.keys()) == sorted(CARD_FIELDS) for c in cards), "卡片须为契约 §1 八字段"
    assert all(c["status"] == "现行有效" for c in cards), "降级卡不得含已废止"
    assert cards[0]["doc_no"] == "A-001", "按相似度排序"
    print("[OK] 降级卡片：固定文案 + 2 条现行有效八字段卡片（契约 §4 形状）")

    # 无任何生成文字：message 之外只有结构化字段
    assert "生成" not in result["message"] and "答案" not in result["message"]
    print("[OK] 无任何生成答案文字")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
