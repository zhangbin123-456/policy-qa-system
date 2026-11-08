"""T011 [INT]：陷阱题端到端（quickstart §2 场景，真实 dev 库，AC-F3-02 判定）

链路：历史意图识别 → include_historical 检索 → 已废止标注 + 现行替代/引导
第四步数据采集起：断言用真实数据（277 清单废止样本 + 修订链），
查询向量读 DB 真实行 embedding（零外部 API、确定性召回）。
用法：cd rag && uv run python tests/test_e2e_trap.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.historical_intent import detect_historical_intent  # noqa: E402
from rag.retrieve.filtered_search import filtered_search  # noqa: E402
from rag.ingest.supersede_loader import load_supersede_mappings  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MAPPINGS = os.path.join(ROOT, "data", "supersede-mappings.md")
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")

# 真实数据样本（第四步采集）：
REPEALED_SAMPLE = "郑政〔2002〕15号"      # 277 清单：已废止、无替代
REVISED_SAMPLE = "郑公积金〔2020〕28号"   # 修订链源：已修订 → 替代
REVISED_TARGET = "郑公积金〔2025〕11号"   # 修订链目标：现行有效


def row_embedding(conn, doc_no: str) -> list[float]:
    row = conn.execute(
        "SELECT embedding::text FROM policies WHERE doc_no = %s",
        (doc_no,)).fetchone()
    assert row and row[0], f"{doc_no} 应有 embedding"
    return [float(x) for x in row[0].strip("[]").split(",")]


def main():
    conn = psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname="postgres", autocommit=True)
    maps = load_supersede_mappings(MAPPINGS)

    # 陷阱题：按已废止政策提问（附录 A 第 18 题模式）
    question = "按已废止的郑政〔2002〕15号规定办理，还能用吗"
    assert detect_historical_intent(question), "陷阱题须命中历史意图"
    print("[OK] 意图识别：陷阱题命中历史询问")

    q = row_embedding(conn, REPEALED_SAMPLE)
    hist = filtered_search(conn, q, top_k=10, include_historical=True,
                           supersede_maps=maps)
    by_no = {r["doc_no"]: r for r in hist}

    x1 = by_no.get(REPEALED_SAMPLE)
    assert x1 and x1["status"] == "已废止", "AC-F3-02：须标注已废止（status 字段）"
    assert x1.get("official_guidance") is True, "无替代废止文须官方渠道引导"
    print("[OK] AC-F3-02②：已废止标注 + 无替代 → 官方渠道引导标记")

    # 已修订样本：修订链替代来自 DB（supersede-mappings → supersedes_id）
    q2 = row_embedding(conn, REVISED_SAMPLE)
    hist2 = filtered_search(conn, q2, top_k=10, include_historical=True,
                            supersede_maps=maps)
    by_no2 = {r["doc_no"]: r for r in hist2}
    r = by_no2.get(REVISED_SAMPLE)
    assert r and r["status"] == "已修订", f"须标注已修订，实际 {r and r['status']}"
    assert r["replacement"] and r["replacement"]["doc_no"] == REVISED_TARGET, \
        f"修订链替代须来自 DB，实际 {r['replacement']}"
    print("[OK] 已修订 → replacement 来自 DB 修订链")

    # 废止文件不当现行依据：默认检索不含任何已废止/已修订
    dflt = filtered_search(conn, q, top_k=10)
    statuses = {x["status"] for x in dflt}
    assert "已废止" not in statuses and "已修订" not in statuses, \
        f"AC-F3-02：默认检索不得含废止/修订，实际 {statuses}"
    print("[OK] AC-F3-02③：废止文件不当现行依据（默认检索零废止零修订）")

    conn.close()
    print("ALL PASS")


if __name__ == "__main__":
    main()
