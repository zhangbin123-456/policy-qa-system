"""修订链加载与落库：data/supersede-mappings.md（人工维护）→ policies.supersedes_id。

DB 约束（chk_supersedes_status / FK）保证非法映射被拒。
"""


def load_supersede_mappings(path: str) -> list[dict]:
    """解析映射表，返回 [{doc_no, supersedes_doc_no, note}]

    第四步数据采集起：文号前缀从「郑政」扩展到「郑」（含郑公积金等
    部门文号的修订链）。"""
    maps = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line.startswith("| 郑"):
                continue
            parts = [p.strip() for p in line.strip("|").split("|")]
            if len(parts) < 2 or not parts[0] or not parts[1]:
                continue
            maps.append({"doc_no": parts[0], "supersedes_doc_no": parts[1],
                         "note": parts[2] if len(parts) > 2 else ""})
    return maps


def apply_supersedes(conn, mappings: list[dict]) -> dict:
    """落库：按 doc_no 找源行，按 supersedes_doc_no 找目标行，写 supersedes_id。

    仅 status=已修订 的源行落库（DB 约束）；已废止→现行 替代在检索层组装（FR-004）。
    目标文号不存在时计入 missing（不静默成功）。
    返回 {"applied": int, "missing": [目标文号…]}
    """
    applied = 0
    missing = []
    for m in mappings:
        row = conn.execute(
            "SELECT status FROM policies WHERE doc_no = %s", (m["doc_no"],)).fetchone()
        if row is None or row[0] != "已修订":
            continue  # 已废止/未确认的替代关系不进 DB
        target = conn.execute(
            "SELECT id FROM policies WHERE doc_no = %s",
            (m["supersedes_doc_no"],)).fetchone()
        if target is None:
            missing.append(m["supersedes_doc_no"])
            continue
        cur = conn.execute(
            "UPDATE policies SET supersedes_id = %s"
            " WHERE doc_no = %s RETURNING supersedes_id",
            (target[0], m["doc_no"])).rowcount
        applied += cur
    return {"applied": applied, "missing": missing}
