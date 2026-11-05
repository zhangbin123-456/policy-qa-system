"""T006-rag：retrieve_hits 检索组装断言（rag 服务核心纯函数；embed/rerank 注入）

用法：cd rag && uv run python tests/test_retrieve_hits.py
scratch DB 真库模式（LEARNINGS：DROP/CREATE 临时库 → 迁移 → 断言 → DROP）。
输出 ASCII 标记。
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.serve import retrieve_hits  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MIGRATIONS = [
    os.path.join(ROOT, "rag", "migrations", "001_policies.sql"),
    os.path.join(ROOT, "rag", "migrations", "002_embedding.sql"),
    os.path.join(ROOT, "rag", "migrations", "004_add_domain.sql"),
]
HOST = "127.0.0.1"
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
TEST_DB = "test_002_retrieve"
DIM = 1024

_fail = 0
_ok = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail, _ok
    if cond:
        _ok += 1
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


def vec(i: int, val: float) -> str:
    v = ["0"] * DIM
    v[i] = str(val)
    return "[" + ",".join(v) + "]"


def admin_conn(dbname: str):
    return psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=dbname, autocommit=True)


def main() -> int:
    admin = admin_conn("postgres")
    admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
    admin.execute(f'CREATE DATABASE "{TEST_DB}"')
    admin.close()
    conn = admin_conn(TEST_DB)
    try:
        for m in MIGRATIONS:
            conn.execute(open(m, encoding="utf-8").read())

        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, content_md, embedding)"
            " VALUES ('郑州市住房公积金提取管理办法', '郑政〔2025〕14号', '郑州市政府',"
            " '2025-01-01', '现行有效', 'https://example.com/a', %s, %s::vector)",
            ("第五条 租房提取公积金的，应当提供租赁合同和身份证。\n"
             "第八条 购房提取的，应当提供购房合同。", vec(0, 1.0)))
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, content_md, embedding)"
            " VALUES ('郑州市基本医疗保险住院报销办法', '郑政通〔2024〕3号', '郑州市政府',"
            " '2024-01-01', '现行有效', 'https://example.com/b', %s, %s::vector)",
            ("第三条 住院报销起付线为八百元。", vec(1, 1.0)))

        def fake_embed(q: str) -> list:
            return [1.0] + [0.0] * (DIM - 1)

        # 1) 检索组装：问题向量偏向 A → A 排前，excerpt 来自相关条款
        hits = retrieve_hits("租房提取公积金需要什么材料", conn, fake_embed, top_k=2)
        check("返回条目", len(hits) == 2, f"len={len(hits)}")
        check("向量相关条目排前", hits[0]["doc_no"] == "郑政〔2025〕14号",
              f"top={hits[0]['doc_no'] if hits else None}")

        # 2) 字段形状（002 契约 citations refs 数据源 + PolicyValidityCard 字段）
        need = {"doc_no", "title", "status", "score", "clause", "excerpt",
                "source_url", "needs_disclaimer", "publish_date", "repeal_date",
                "validity_note", "supersedes"}
        missing = need - set(hits[0].keys())
        check("字段形状齐全", not missing, f"missing={sorted(missing)}")
        check("excerpt 为相关条款片段", hits[0]["clause"] == "第五条",
              f"clause={hits[0]['clause']}")
        check("excerpt 含原文", "租赁合同" in (hits[0]["excerpt"] or ""),
              (hits[0]["excerpt"] or "")[:40])

        # 3) rerank_fn 注入（fake 反转顺序验证调用）
        def fake_rerank(q: str, docs: list) -> list:
            return list(reversed(docs))

        hits2 = retrieve_hits("租房提取", conn, fake_embed, top_k=2,
                              rerank_fn=fake_rerank)
        check("rerank_fn 结果被采纳", hits2[0]["doc_no"] == "郑政通〔2024〕3号",
              f"top={hits2[0]['doc_no'] if hits2 else None}")

        # 4) 默认只回现行有效（消费 001 过滤）
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " repeal_date, validity_note, source_url, content_md, embedding)"
            " VALUES ('废止样例', '郑政〔2017〕44号', '郑州市政府', '2017-01-01',"
            " '已废止', '2023-01-01', '依据清理公告判定', 'https://example.com/c',"
            " %s, %s::vector)",
            ("第一条 废止。", vec(0, 0.9)))
        hits3 = retrieve_hits("租房提取", conn, fake_embed, top_k=5)
        docs3 = [h["doc_no"] for h in hits3]
        check("默认排除已废止", "郑政〔2017〕44号" not in docs3, f"docs={docs3}")

        # 5) domain 域过滤（FR-002：跨域问题按域分别检索，防混用文件）
        conn.execute(
            "UPDATE policies SET domain = '公积金' WHERE doc_no = '郑政〔2025〕14号'")
        conn.execute(
            "UPDATE policies SET domain = '医保' WHERE doc_no = '郑政通〔2024〕3号'")
        hits4 = retrieve_hits("租房提取", conn, fake_embed, top_k=5,
                              domain="公积金")
        docs4 = [h["doc_no"] for h in hits4]
        check("domain=公积金 只回公积金文件",
              all(d != "郑政通〔2024〕3号" for d in docs4) and
              "郑政〔2025〕14号" in docs4, f"docs={docs4}")
        hits5 = retrieve_hits("租房提取", conn, fake_embed, top_k=5,
                              domain="落户")
        check("domain=落户（无匹配）返回空", len(hits5) == 0,
              f"len={len(hits5)}")

        # 6) 历史询问自动接线（审查 I-5）：001 detect_historical_intent 判定后
        #    自动 include_historical，无需调用方传参（FR-005 历史询问按 001 规则）
        hist = retrieve_hits("之前的规定是什么", conn, fake_embed, top_k=5)
        hist_docs = [h["doc_no"] for h in hist]
        check("历史询问自动放行已废止文件", "郑政〔2017〕44号" in hist_docs,
              f"docs={hist_docs}")

        print(f"RESULT: {_ok} ok / {_fail} fail")
        return 1 if _fail else 0
    finally:
        conn.close()
        admin = admin_conn("postgres")
        admin.execute(f'DROP DATABASE IF EXISTS "{TEST_DB}"')
        admin.close()


if __name__ == "__main__":
    sys.exit(main())
