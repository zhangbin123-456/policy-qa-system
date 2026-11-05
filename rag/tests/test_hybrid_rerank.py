"""T005：hybrid_rerank 断言（向量+BM25 双路 RRF 融合 + 重排注入）

用法：cd rag && uv run python tests/test_hybrid_rerank.py
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。

夹具设计（LEARNINGS 第 3 条）：每问独立构造向量分（模拟 filtered_search 真实输出）——
语义类问题 truth 向量分最高；文号/专有名词类问题 truth 向量分低（embedding 对文号
串不敏感，纯向量 top-5 必 miss），靠 BM25 精确匹配救回。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from rag.retrieve.hybrid_rerank import hybrid_rerank  # noqa: E402

DOCS = [
    {"id": 1, "doc_no": "郑政〔2025〕14号", "title": "郑州市住房公积金提取管理办法",
     "status": "现行有效"},
    {"id": 2, "doc_no": "郑政通〔2024〕3号", "title": "郑州市基本医疗保险住院报销办法",
     "status": "现行有效"},
    {"id": 3, "doc_no": "郑政〔2024〕88号", "title": "郑州市人才落户实施细则",
     "status": "现行有效"},
    {"id": 4, "doc_no": "郑政〔2023〕66号", "title": "郑州市灵活就业人员缴存公积金办法",
     "status": "现行有效"},
    {"id": 5, "doc_no": "郑政文〔2025〕2号", "title": "郑州市生育保险待遇标准",
     "status": "现行有效"},
    {"id": 6, "doc_no": "郑政办〔2024〕9号", "title": "郑州市积分落户管理办法",
     "status": "现行有效"},
    {"id": 7, "doc_no": "郑政〔2022〕6号", "title": "郑州市城镇职工医保缴费年限规定",
     "status": "现行有效"},
    {"id": 8, "doc_no": "郑政〔2021〕30号", "title": "郑州市居住证办理与落户衔接办法",
     "status": "现行有效"},
    {"id": 9, "doc_no": "郑政办文〔2023〕7号", "title": "郑州市公积金异地转移接续指南",
     "status": "现行有效"},
    {"id": 10, "doc_no": "郑政〔2020〕5号", "title": "郑州市高校毕业生就业落户补贴办法",
     "status": "现行有效"},
]

# 10 条问题：(问题, truth 文号, 是否文号精确类)
QA = [
    ("郑政〔2025〕14号 讲什么", "郑政〔2025〕14号", True),
    ("郑政通〔2024〕3号 的内容", "郑政通〔2024〕3号", True),
    ("住房公积金提取需要什么材料", "郑政〔2025〕14号", False),
    ("住院报销起付线是多少", "郑政通〔2024〕3号", False),
    ("人才落户需要什么条件", "郑政〔2024〕88号", False),
    ("灵活就业怎么缴存公积金", "郑政〔2023〕66号", False),
    ("生育津贴标准", "郑政文〔2025〕2号", False),
    ("积分落户怎么申请", "郑政办〔2024〕9号", False),
    ("医保缴费年限怎么算", "郑政〔2022〕6号", False),
    ("异地转移公积金怎么办理", "郑政办文〔2023〕7号", False),
]


def hits_for(question: str, truth: str, docno_q: bool) -> list:
    """按问题构造 filtered_search 输出：文号题 truth 向量分低，语义题 truth 最高。"""
    out = []
    for i, d in enumerate(DOCS):
        if d["doc_no"] == truth:
            score = 0.40 if docno_q else 0.80
        else:
            score = round(0.52 - i * 0.008, 3)  # 干扰 0.52..0.44 递减
        out.append({**d, "score": score})
    return out


def vector_top5_hit(question: str, truth: str, docno_q: bool) -> bool:
    hits = sorted(hits_for(question, truth, docno_q), key=lambda d: -d["score"])
    return any(d["doc_no"] == truth for d in hits[:5])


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


def main() -> int:
    # 1) top-5 截断
    out = hybrid_rerank("住房公积金提取", hits_for("住房公积金提取", "郑政〔2025〕14号", False), top_k=5)
    check("top-5 截断", len(out) == 5, f"len={len(out)}")

    # 2) 文号精确类 2 条：纯向量 top-5 必 miss，hybrid 必须 hit（BM25 救回）
    for q, truth, docno_q in QA:
        if not docno_q:
            continue
        hits = hits_for(q, truth, True)
        hyb = hybrid_rerank(q, hits, top_k=5)
        hit = any(d["doc_no"] == truth for d in hyb)
        vec = vector_top5_hit(q, truth, True)
        check(f"文号题 hit@5: {q[:16]}", hit and not vec,
              f"hybrid_hit={hit} vector_hit={vec}")

    # 3) 10 条问题命中率：hybrid hit@5 >= 纯向量 hit@5
    vec_hit = sum(1 for q, truth, docno_q in QA if vector_top5_hit(q, truth, docno_q))
    hyb_hit = 0
    for q, truth, docno_q in QA:
        hits = hits_for(q, truth, docno_q)
        hyb = hybrid_rerank(q, hits, top_k=5)
        if any(d["doc_no"] == truth for d in hyb):
            hyb_hit += 1
    check("10 条 hit@5 不低于纯向量", hyb_hit >= vec_hit and hyb_hit == 10,
          f"hybrid={hyb_hit} vector={vec_hit}")

    # 4) 重排函数注入：被调用、接收 top-5 候选、结果被采纳
    calls: list = []

    def fake_rerank(q: str, docs: list) -> list:
        calls.append((q, [d["doc_no"] for d in docs]))
        return list(reversed(docs))

    hits = hits_for("住房公积金提取", "郑政〔2025〕14号", False)
    out = hybrid_rerank("住房公积金提取", hits, top_k=5, rerank_fn=fake_rerank)
    check("rerank_fn 注入被调用", len(calls) == 1, f"calls={len(calls)}")
    check("rerank_fn 接收 top-5 候选", len(calls[0][1]) == 5, f"n={len(calls[0][1])}")
    check("rerank_fn 结果被采纳", out[0]["doc_no"] == calls[0][1][-1],
          f"top1={out[0]['doc_no']}")

    # 5) 不注入 rerank_fn：纯 RRF 输出，不调外部服务
    out = hybrid_rerank("住房公积金提取", hits, top_k=5)
    check("无 rerank_fn 输出 RRF 结果", len(out) == 5, f"len={len(out)}")

    # 6) 语义类问题向量路主导：top-1 命中提取办法
    out = hybrid_rerank("租房提取公积金需要什么材料",
                        hits_for("租房提取公积金需要什么材料", "郑政〔2025〕14号", False),
                        top_k=5)
    check("语义类 top-1 命中提取办法", out[0]["doc_no"] == "郑政〔2025〕14号",
          f"top1={out[0]['doc_no']}")

    print(f"RESULT: {_ok} ok / {_fail} fail")
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
