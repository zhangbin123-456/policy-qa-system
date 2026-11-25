"""excerpt：从条款切分后的正文提取与问题最相关的条款片段。

citations 事件的 clause/excerpt 数据源（002 契约 §2 refs 字段）。
复用 001 的 parse_clauses（条款级切分）；相关度 = 问题与条款文本的
unigram 公共数 + bigram 公共数加权（无分词依赖，与 hybrid_rerank 一致）。

2026-11-25 修复（线上 1800 截断 bug）：句子粒度——chunk 内按句号切句、
逐句计分。原实现整 chunk 一条，关键句位于 chunk 中部（>200 字符处）时
被 serve 层 [:200] 截断丢失；现单句入选，serve 层 clip_sentence 截断时
回退到句界（宁可少取一句，不截半句）。
"""
from rag.ingest.parse_clauses import parse_clauses


def _overlap(question: str, text: str) -> float:
    q_chars = list(question)
    q_grams = set(q_chars) | {a + b for a, b in zip(q_chars, q_chars[1:])}
    t_chars = list(text)
    t_grams = set(t_chars) | {a + b for a, b in zip(t_chars, t_chars[1:])}
    return len(q_grams & t_grams)


def _split_sentences(text: str) -> list[str]:
    """按句号切句（保留句号）；无句号的整段兜底为一句（原样）。"""
    if "。" not in text:
        return [text.strip()] if text.strip() else []
    return [p.strip() + "。" for p in text.split("。") if p.strip()]


def clip_sentence(text: str, limit: int = 200) -> str:
    """超限截断回退到最后一个句号（保整句）；无句号硬截（超长单句兜底）。"""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    i = cut.rfind("。")
    return cut[: i + 1] if i > 0 else cut


def extract_excerpts(content_md: str | None, question: str,
                     top_n: int = 1) -> list[dict]:
    """返回 [{clause, text}] 按相关度降序；空正文/零相关 → []。

    clause 为条款号（无条款结构段落兜底时为 None）。
    """
    if not content_md:
        return []
    scored = []
    for chunk in parse_clauses(content_md):
        for sent in _split_sentences(chunk["text"]):
            score = _overlap(question, sent)
            if score > 0:
                scored.append((score, {"clause": chunk["clause_no"],
                                       "text": sent}))
    scored.sort(key=lambda x: -x[0])
    return [item for _, item in scored[:top_n]]
