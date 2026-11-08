"""dev 库样例数据种子（quickstart §0 前置 + 陷阱题 E2E 用）。

幂等：按 doc_no 先删后插。均为样例数据，真实政策数据采集入库时替换。
用法：cd rag && uv run python ../scripts/seed_dev_samples.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.supersede_loader import load_supersede_mappings, apply_supersedes  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
DIM = 1024

# (title, doc_no, status, publish_date, repeal_date, validity_note, dim, val)
SAMPLES = [
    ("现行替代样例", "郑政〔2024〕88号", "现行有效", "2024-01-01", None, None, 0, 0.9),
    ("修订链目标样例二", "郑政〔2023〕66号", "现行有效", "2023-01-01", None, None, 7, 0.9),
    ("修订链源样例", "郑政〔2020〕99号", "已修订", "2020-01-01", None, "修订中", 1, 0.9),
    ("废止有替代样例", "郑政〔2018〕55号", "已废止", "2018-01-01", "2024-01-01",
     "依据清理公告判定", 2, 0.9),
    ("废止无替代样例", "郑政〔2017〕44号", "已废止", "2017-01-01", "2023-01-01",
     "依据清理公告判定", 3, 0.9),
    ("未确认样例", "郑政〔2019〕33号", "未确认", "2019-01-01", None, None, 4, 0.9),
    ("超龄不在清单样例", "郑政〔2016〕22号", "现行有效", "2016-01-01", None, None, 5, 0.9),
    ("废止日期缺失样例", "郑政〔2015〕11号", "已废止", "2015-01-01", None,
     "依据清理公告判定", 6, 0.9),  # FR-010：无日期但必须有 note
]


def vec(i: int, val: float) -> str:
    v = ["0"] * DIM
    v[i] = str(val)
    return "[" + ",".join(v) + "]"


def seed_dev_samples(conn) -> dict:
    # 第四步数据采集：真实数据已入库，样例种子仅限空库演示（001 遗留 #2）
    n = conn.execute(
        "SELECT count(*) FROM policies WHERE domain IS NOT NULL").fetchone()[0]
    if n > 0:
        raise RuntimeError(
            "real policies exist (%d rows); dev samples are for empty-db demo only" % n)
    doc_nos = [s[1] for s in SAMPLES]
    conn.execute("DELETE FROM policies WHERE doc_no = ANY(%s)", (doc_nos,))
    for title, doc_no, status, pub, repeal, note, dim, val in SAMPLES:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " repeal_date, validity_note, source_url, embedding)"
            " VALUES (%s, %s, '样例机关', %s, %s, %s, %s, 'https://example.com/sample', %s::vector)",
            (title, doc_no, pub, status, repeal, note, vec(dim, val)))

    maps = load_supersede_mappings(os.path.join(ROOT, "data", "supersede-mappings.md"))
    res = apply_supersedes(conn, maps)
    return {"seeded": len(SAMPLES), "supersedes_applied": res["applied"],
            "supersedes_missing": res["missing"]}


if __name__ == "__main__":
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    print(seed_dev_samples(conn))
    conn.close()
