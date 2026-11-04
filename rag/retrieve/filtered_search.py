"""时效过滤检索：向量 + 元数据同查询。

默认条件：status = '现行有效'（FR-002），已废止默认排除。
"""
DEFAULT_TOP_K = 30


def filtered_search(conn, query_vector: list[float], top_k: int = DEFAULT_TOP_K) -> list[dict]:
    """按余弦相似度检索现行有效条款。

    返回 [{id, doc_no, title, status, score}]，score = 余弦相似度（1 - <=> 距离）。
    """
    vec = "[" + ",".join(str(float(x)) for x in query_vector) + "]"
    rows = conn.execute(
        """
        SELECT id, doc_no, title, status,
               1 - (embedding <=> %s::vector) AS score
        FROM policies
        WHERE status = '现行有效' AND embedding IS NOT NULL
        ORDER BY embedding <=> %s::vector
        LIMIT %s
        """,
        (vec, vec, top_k),
    ).fetchall()
    return [{"id": r[0], "doc_no": r[1], "title": r[2], "status": r[3],
             "score": float(r[4])} for r in rows]
