"""审查修复批次 A 的回归断言（code review Important #1/#3/#5 + Minor #3/#6/#8/#9）

覆盖：
- 闰日崩溃（cutoff 计算不得用 replace(year)）
- apply_supersedes 目标缺失 → 计入失败而非静默成功
- annotate 校验清单行状态字段（废止条目不得反标现行有效）
- 查询向量维度/数值校验
- fallback 切分超长段落二次切分
- 冲突日志带时间戳
- historical_intent 年份误报（个人历史 vs 政策历史）
用法：cd rag && uv run python tests/test_review_fixes.py
"""
import datetime as _dt
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.ingest.annotate_validity import annotate, write_conflict_log  # noqa: E402
from rag.ingest.supersede_loader import apply_supersedes  # noqa: E402
from rag.retrieve.filtered_search import _stale_cutoff, filtered_search  # noqa: E402
from rag.retrieve.historical_intent import detect_historical_intent  # noqa: E402
from rag.ingest.parse_clauses import parse_clauses  # noqa: E402
import psycopg  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MIGRATION = os.path.join(ROOT, "rag", "migrations", "001_policies.sql")
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_001_reviewfix"


def admin_conn(dbname):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main():
    # --- I1: 闰日 cutoff ---
    assert _stale_cutoff(_dt.date(2028, 2, 29)) == _dt.date(2023, 2, 28), \
        "闰日 cutoff 应钳到 2/28 而非崩溃"
    assert _stale_cutoff(_dt.date(2026, 11, 4)) == _dt.date(2021, 11, 4)
    print("[OK] I1: 闰日 cutoff 不崩溃且钳位正确")

    # --- I5: annotate 校验清单状态字段 ---
    wmap = {"X-1": {"doc_no": "X-1", "status": "废止"}}
    out, queue = annotate([{"id": 1, "doc_no": "X-1"}], wmap)
    assert out[0]["status"] == "未确认" and queue == ["X-1"], \
        "清单中废止条目不得反标现行有效"
    wmap2 = {"Y-1": {"doc_no": "Y-1", "status": "继续有效"}}
    out2, q2 = annotate([{"id": 2, "doc_no": "Y-1"}], wmap2)
    assert out2[0]["status"] == "现行有效" and q2 == []
    print("[OK] I5: 清单状态字段生效（废止→未确认入队；继续有效→现行有效）")

    # --- I3: apply_supersedes 目标缺失 → 失败列表 ---
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    conn.execute(open(MIGRATION, encoding="utf-8").read())
    conn.execute(
        "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
        " source_url) VALUES ('修订源', 'S-1', '测试机关', '2025-01-01', '已修订',"
        " 'https://e.com'), ('现行目标', 'T-1', '测试机关', '2025-01-01', '现行有效',"
        " 'https://e.com')")
    res = apply_supersedes(conn, [
        {"doc_no": "S-1", "supersedes_doc_no": "T-1", "note": ""},   # 成功
        {"doc_no": "S-1", "supersedes_doc_no": "不存在-9", "note": ""},  # 目标缺失
    ])
    assert res["applied"] == 1 and res["missing"] == ["不存在-9"], \
        f"目标缺失须计入 missing: {res}"
    print("[OK] I3: 目标缺失不再静默成功（applied=1, missing=1）")

    # --- m3: 向量维度校验 ---
    try:
        filtered_search(conn, [0.1] * 768, top_k=5)
        raise AssertionError("768 维向量应被拒绝")
    except ValueError as e:
        assert "1024" in str(e)
    try:
        filtered_search(conn, ["x"] * 1024, top_k=5)
        raise AssertionError("非数值向量应被拒绝")
    except ValueError:
        pass
    print("[OK] m3: 向量维度/数值校验（明确报错）")

    # --- m8: fallback 超长段落二次切分 ---
    long_para = "这是没有空行的超长段落。" * 300  # ~3300 字
    chunks = parse_clauses(long_para)
    assert all(len(c["text"]) <= 800 for c in chunks), \
        f"超长段落应被切分: {[len(c['text']) for c in chunks]}"
    assert len(chunks) >= 5
    print(f"[OK] m8: 超长段落二次切分（{len(chunks)} 段，均 ≤800 字）")

    # --- m6: 冲突日志时间戳 ---
    log_path = os.path.join(ROOT, "data", ".test-ts-log.txt")
    if os.path.exists(log_path):
        os.remove(log_path)
    write_conflict_log(log_path, ["X | 郑政〔2022〕6号 | 郑政〔2025〕14号 | 以 郑政〔2025〕14号 为准"])
    line = open(log_path, encoding="utf-8").read().splitlines()[0]
    assert re.match(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \| ", line), f"日志行须带时间戳: {line}"
    os.remove(log_path)
    print("[OK] m6: 冲突日志带时间戳")

    # --- m9: 年份误报（个人历史 vs 政策历史） ---
    assert not detect_historical_intent("我2019年缴存的公积金怎么提取"), "个人历史年份不应触发"
    assert not detect_historical_intent("2018年买的房子现在能落户吗"), "个人购房年份不应触发"
    assert not detect_historical_intent("入职之前的社保怎么算"), "裸词之前不应触发（残留 m9-1）"
    assert detect_historical_intent("2019年买房的契税标准是多少"), "政策历史年份应触发"
    assert detect_historical_intent("2022 年时公积金提取的规定是什么"), "原有用例保持"
    assert detect_historical_intent("2020年的公积金缴存基数是多少"), "基数类政策历史应触发（残留 m9-2）"
    print("[OK] m9: 年份启发式区分个人历史/政策历史（含残留项回归）")

    conn.close()
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
