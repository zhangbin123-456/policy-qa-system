"""hybrid_rerank：混合检索重排（FR-005/007 前置，plan.md R5 缓解）。

消费 001 filtered_search 结果（hits 携带向量分 score）：
1. 精确文号命中置顶——问题含完整 doc_no 串时该文档置顶（文号/专有名词类问题的
   embedding 盲区补丁；"郑政通〔2024〕3号"这类提问向量检索天然失手）。
2. 向量路 + BM25 路（title+doc_no，unigram+bigram 分词）RRF 排名融合。
3. 可选重排服务：rerank_fn 注入（生产由调用方接 bge-reranker-v2-m3 的 HTTP 调用），
   不注入时纯 RRF 输出，不发任何外部请求。
"""
import math
from typing import Callable

RRF_K = 60
BM25_K1 = 1.5
BM25_B = 0.75


def _tokenize(text: str) -> list[str]:
    """中文 unigram + bigram（无分词依赖；文号串靠 bigram 连续匹配）。"""
    chars = list(text)
    return chars + [a + b for a, b in zip(chars, chars[1:])]


def _bm25_scores(question: str, hits: list[dict]) -> dict:
    """对 hits 的 doc_no+title 做 BM25 打分，返回 {id: score}。"""
    docs = [(h["id"], f'{h["doc_no"]} {h["title"]}') for h in hits]
    doc_tokens = [_tokenize(text) for _, text in docs]
    q_terms = _tokenize(question)
    n = len(docs)
    if n == 0:
        return {}
    avgdl = sum(len(t) for t in doc_tokens) / n
    df: dict[str, int] = {}
    for tokens in doc_tokens:
        for term in set(tokens):
            df[term] = df.get(term, 0) + 1
    scores: dict = {}
    for (doc_id, _), tokens in zip(docs, doc_tokens):
        s = 0.0
        for term in q_terms:
            tf = tokens.count(term)
            if tf == 0:
                continue
            idf = math.log((n - df[term] + 0.5) / (df[term] + 0.5) + 1)
            s += idf * (tf * (BM25_K1 + 1)) / (
                tf + BM25_K1 * (1 - BM25_B + BM25_B * len(tokens) / avgdl))
        scores[doc_id] = s
    return scores


def _rrf(rank_lists: list[list]) -> dict:
    """RRF 排名融合：score(doc) = Σ 1/(k + rank)，rank 从 1 起。"""
    out: dict = {}
    for ranks in rank_lists:
        for rank, doc_id in enumerate(ranks, start=1):
            out[doc_id] = out.get(doc_id, 0.0) + 1.0 / (RRF_K + rank)
    return out


def hybrid_rerank(question: str, hits: list[dict], top_k: int = 5,
                  rerank_fn: Callable | None = None) -> list[dict]:
    """消费 filtered_search 输出，返回重排后的 top-k 列表（原字段 + 排序）。

    rerank_fn(question, top_k_candidates) -> list[dict]：注入重排服务调用；
    None 时纯 RRF 输出（不调外部服务）。
    """
    if not hits:
        return []

    # 1) 精确文号命中置顶（按向量分降序）
    exact = sorted(
        (h for h in hits if h.get("doc_no") and h["doc_no"] in question),
        key=lambda d: -d["score"],
    )
    exact_ids = {h["id"] for h in exact}
    rest = [h for h in hits if h["id"] not in exact_ids]

    # 2) 向量路 + BM25 路 RRF 融合
    vec_ranks = [h["id"] for h in sorted(rest, key=lambda d: -d["score"])]
    bm25 = _bm25_scores(question, rest)
    bm25_ranks = [h["id"] for h in sorted(rest, key=lambda d: -bm25[d["id"]])]
    fused = _rrf([vec_ranks, bm25_ranks])
    ranked_rest = sorted(rest, key=lambda d: (-fused[d["id"]], -d["score"]))

    top = (exact + ranked_rest)[:top_k]

    # 3) 重排服务（注入时）
    if rerank_fn is not None:
        return rerank_fn(question, top)
    return top
