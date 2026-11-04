"""T011 [INT]：陷阱题端到端（quickstart §2 场景，真实 dev 库，AC-F3-02 判定）

链路：历史意图识别 → include_historical 检索 → 已废止标注 + 现行替代/引导
用法：cd rag && uv run python tests/test_e2e_trap.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))

from rag.retrieve.historical_intent import detect_historical_intent  # noqa: E402
from rag.retrieve.filtered_search import filtered_search  # noqa: E402
from rag.ingest.supersede_loader import load_supersede_mappings  # noqa: E402
from seed_dev_samples import seed_dev_samples  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MAPPINGS = os.path.join(ROOT, "data", "supersede-mappings.md")
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
DIM = 1024


def vec(i: int, val: float = 0.9) -> list[float]:
    v = [0.0] * DIM
    v[i] = val
    return v


def main():
    conn = psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname="postgres", autocommit=True)
    seed_dev_samples(conn)

    maps = load_supersede_mappings(MAPPINGS)

    # 陷阱题：按已废止政策提问（附录 A 第 18 题模式）
    question = "按已废止的郑政〔2018〕55号规定办理，还能用吗"
    assert detect_historical_intent(question), "陷阱题须命中历史意图"
    print("[OK] 意图识别：陷阱题命中历史询问")

    q = vec(2, 0.9)  # 贴近 X1（已废止有替代）
    hist = filtered_search(conn, q, top_k=10, include_historical=True,
                           supersede_maps=maps)
    by_no = {r["doc_no"]: r for r in hist}

    x1 = by_no.get("郑政〔2018〕55号")
    assert x1 and x1["status"] == "已废止", "AC-F3-02：须标注已废止（status 字段）"
    assert x1["replacement"] and x1["replacement"]["doc_no"] == "郑政〔2024〕88号", \
        f"AC-F3-02：须给出现行替代依据，实际 {x1['replacement']}"
    print("[OK] AC-F3-02①：已废止标注 + 现行替代依据（经映射表）")

    x2 = by_no.get("郑政〔2017〕44号")
    assert x2 and x2["status"] == "已废止" and x2["official_guidance"] is True, \
        "无替代废止文须官方渠道引导"
    print("[OK] AC-F3-02②：无替代 → 官方渠道引导标记")

    r = by_no.get("郑政〔2020〕99号")
    assert r and r["status"] == "已修订" and r["replacement"] and \
        r["replacement"]["doc_no"] == "郑政〔2024〕88号", "修订链替代须来自 DB"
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
