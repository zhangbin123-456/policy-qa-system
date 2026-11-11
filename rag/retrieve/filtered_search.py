"""时效过滤检索：向量 + 元数据同查询。

默认条件：status = '现行有效'（FR-002），已废止默认排除。
include_historical=True 时放行 已废止/已修订（FR-003），并为：
- 已修订 附 replacement（DB 修订链 supersedes_id 目标）
- 已废止 附 replacement（映射表，人工维护）或 official_guidance 引导标记（FR-004）
"""
import datetime as _dt

DEFAULT_TOP_K = 30
VECTOR_DIM = 1024

_SELECT = """
    SELECT p.id, p.doc_no, p.title, p.status, p.publish_date,
           (1 - (p.embedding <=> %s::vector)) *
           CASE WHEN p.status = '已修订' THEN 0.85 ELSE 1.0 END AS score,
           s.doc_no AS s_doc_no, s.title AS s_title
    FROM policies p
    LEFT JOIN policies s ON s.id = p.supersedes_id
"""

_STALE = "CURRENT_DATE - INTERVAL '5 years'"


def _stale_cutoff(today: _dt.date) -> _dt.date:
    """5 年前的日历日期；闰日钳到 2/28（与 PG INTERVAL '5 years' 语义一致）"""
    try:
        return _dt.date(today.year - 5, today.month, today.day)
    except ValueError:
        return _dt.date(today.year - 5, 2, 28)


def validate_vector(query_vector: list[float]) -> str:
    """校验维度与数值，返回 pgvector 字面量字符串"""
    if len(query_vector) != VECTOR_DIM:
        raise ValueError(f"查询向量维度应为 {VECTOR_DIM}，实际 {len(query_vector)}")
    try:
        return "[" + ",".join(str(float(x)) for x in query_vector) + "]"
    except (TypeError, ValueError) as e:
        raise ValueError("查询向量必须为数值列表") from e


def filtered_search(conn, query_vector: list[float], top_k: int = DEFAULT_TOP_K,
                    include_historical: bool = False,
                    supersede_maps: list[dict] | None = None,
                    include_unconfirmed: bool = False,
                    whitelist_doc_nos: set[str] | list[str] | None = None,
                    hint_doc_nos: list[str] | None = None) -> list[dict]:
    """按余弦相似度检索。

    supersede_maps: [{doc_no, supersedes_doc_no, note}]（已废止→现行 人工映射，
    仅当 include_historical=True 时用于组装废止替代依据）。
    include_unconfirmed=True 时召回未确认文件并附 needs_disclaimer（FR-005，契约 §3）。
    whitelist_doc_nos: 现行有效对照表文号集；提供时对"发布 >5 年且不在清单"的
    现行有效条目降权并附 needs_disclaimer（FR-006）。
    hint_doc_nos: 问题中直提的文号；提供时这些文号强制置顶（2026-11-11 评测修复）。
    返回 [{id, doc_no, title, status, score, replacement, official_guidance,
          needs_disclaimer}]
    """
    vec = validate_vector(query_vector)
    if include_historical:
        where = ("WHERE p.status IN ('现行有效', '已废止', '已修订', '未确认')"
                 " AND p.embedding IS NOT NULL")
    elif include_unconfirmed:
        where = ("WHERE p.status IN ('现行有效', '未确认')"
                 " AND p.embedding IS NOT NULL")
    else:
        where = "WHERE p.status = '现行有效' AND p.embedding IS NOT NULL"

    hint_prefix = "(p.doc_no = ANY(%s)) DESC, " if hint_doc_nos else ""
    if whitelist_doc_nos is not None:
        order = (
            " ORDER BY " + hint_prefix +
            "(1 - (p.embedding <=> %s::vector)) *"
            " CASE WHEN (p.publish_date < " + _STALE +
            " AND NOT (p.doc_no = ANY(%s))) THEN 0.5 ELSE 1.0 END *"
            " CASE WHEN p.status = '已修订' THEN 0.85 ELSE 1.0 END DESC LIMIT %s")
        params = [vec] + ([list(hint_doc_nos)] if hint_doc_nos else []) + \
            [vec, list(whitelist_doc_nos), top_k]
        rows = conn.execute(
            _SELECT + where + order, tuple(params)).fetchall()
    else:
        order = (
            " ORDER BY " + hint_prefix +
            "(1 - (p.embedding <=> %s::vector)) *"
            " CASE WHEN p.status = '已修订' THEN 0.85 ELSE 1.0 END DESC LIMIT %s")
        params = [vec] + ([list(hint_doc_nos)] if hint_doc_nos else []) + [vec, top_k]
        rows = conn.execute(
            _SELECT + where + order, tuple(params)).fetchall()

    # 已废止→现行 替代映射（供无 DB 修订链的废止文件用）
    map_by_doc = {m["doc_no"]: m for m in (supersede_maps or [])}
    targets = {m["supersedes_doc_no"] for m in (supersede_maps or [])}
    target_titles = {}
    if targets:
        trows = conn.execute(
            "SELECT doc_no, title FROM policies WHERE doc_no = ANY(%s)",
            (list(targets),)).fetchall()
        target_titles = {r[0]: r[1] for r in trows}

    out = []
    cutoff = _stale_cutoff(_dt.date.today())
    wl = set(whitelist_doc_nos) if whitelist_doc_nos is not None else None
    for r in rows:
        status = r[3]
        replacement = None
        guidance = False
        disclaimer = False
        if status == "已修订":
            if r[6]:
                replacement = {"doc_no": r[6], "title": r[7]}
        elif status == "已废止":
            m = map_by_doc.get(r[1])
            if m and m["supersedes_doc_no"] in target_titles:
                replacement = {"doc_no": m["supersedes_doc_no"],
                               "title": target_titles[m["supersedes_doc_no"]]}
            else:
                guidance = True  # 无替代 → 官方渠道引导标记
        elif status == "未确认":
            disclaimer = True  # 契约 §3：消费方 MUST 渲染提示
        elif status == "现行有效" and wl is not None:
            if r[4] is not None and r[4] < cutoff and r[1] not in wl:
                disclaimer = True  # FR-006：超龄且不在清单
        out.append({"id": r[0], "doc_no": r[1], "title": r[2], "status": status,
                    "score": float(r[5]), "replacement": replacement,
                    "official_guidance": guidance,
                    "needs_disclaimer": disclaimer})
    return out
