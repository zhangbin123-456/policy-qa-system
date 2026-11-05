"""excerpt：从条款切分后的正文提取与问题最相关的条款片段。

citations 事件的 clause/excerpt 数据源（002 契约 §2 refs 字段）。
复用 001 的 parse_clauses（条款级切分）；相关度 = 问题与条款文本的
unigram 公共数 + bigram 公共数加权（无分词依赖，与 hybrid_rerank 一致）。
"""
from rag.ingest.parse_clauses import parse_clauses


def _overlap(question: str, text: str) -> float:
    q_chars = list(question)
    q_grams = set(q_chars) | {a + b for a, b in zip(q_chars, q_chars[1:])}
    t_chars = list(text)
    t_grams = set(t_chars) | {a + b for a, b in zip(t_chars, t_chars[1:])}
    return len(q_grams & t_grams)


def extract_excerpts(content_md: str | None, question: str,
                     top_n: int = 1) -> list[dict]:
    """返回 [{clause, text}] 按相关度降序；空正文/零相关 → []。

    clause 为条款号（无条款结构段落兜底时为 None）。
    """
    if not content_md:
        return []
    scored = []
    for chunk in parse_clauses(content_md):
        score = _overlap(question, chunk["text"])
        if score > 0:
            scored.append((score, {"clause": chunk["clause_no"],
                                   "text": chunk["text"].strip()}))
    scored.sort(key=lambda x: -x[0])
    return [item for _, item in scored[:top_n]]
