"""FR-011 降级：生成服务失败/超时/限频时组装降级卡片。

契约 §4：PolicyValidityCard 列表 + 固定文案，无任何生成答案文字。
"""
from rag.retrieve.filtered_search import validate_vector

DEGRADE_MESSAGE = "服务暂时不可用，以下为检索到的相关政策文件（供参考）"


def build_degrade_cards(conn, query_vector: list[float], top_k: int = 5) -> dict:
    """按相似度检索现行有效条目并组装契约 §4 形状。

    返回 {"message": 固定文案, "cards": [PolicyValidityCard 八字段…]}
    """
    vec = validate_vector(query_vector)
    rows = conn.execute(
        """
        SELECT p.doc_no, p.title, p.status,
               to_char(p.publish_date, 'YYYY-MM-DD'),
               to_char(p.repeal_date, 'YYYY-MM-DD'),
               p.validity_note, p.source_url,
               s.doc_no, s.title
        FROM policies p
        LEFT JOIN policies s ON s.id = p.supersedes_id
        WHERE p.status = '现行有效' AND p.embedding IS NOT NULL
        ORDER BY p.embedding <=> %s::vector
        LIMIT %s
        """,
        (vec, top_k)).fetchall()

    cards = []
    for r in rows:
        cards.append({
            "doc_no": r[0], "title": r[1], "status": r[2],
            "publish_date": r[3], "repeal_date": r[4],
            "validity_note": r[5],
            "supersedes": {"doc_no": r[7], "title": r[8]} if r[7] else None,
            "source_url": r[6],
        })
    return {"message": DEGRADE_MESSAGE, "cards": cards}
