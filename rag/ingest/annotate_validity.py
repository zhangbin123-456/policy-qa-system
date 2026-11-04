"""时效标注：对照表按 doc_no 比对自动落 status。

- 命中清单 → status=现行有效 + validity_note（确定态必须写 note）
- 未覆盖 → status=未确认 + 进入人工标注队列
"""
import os

from rag.ingest.whitelist_loader import load_whitelist

NOTE = "列入郑政〔2025〕14号附件1继续有效目录"


def annotate(rows: list[dict], whitelist_map: dict) -> tuple[list[dict], list[str]]:
    """纯函数：rows=[{id, doc_no, ...}] → (标注后 rows, 未覆盖 doc_no 队列)"""
    out, queue = [], []
    for r in rows:
        if r["doc_no"] in whitelist_map:
            out.append({**r, "status": "现行有效", "validity_note": NOTE})
        else:
            out.append({**r, "status": "未确认", "validity_note": None})
            queue.append(r["doc_no"])
    return out, queue


def annotate_validity_db(conn, whitelist_path: str, queue_path: str):
    """DB 回写：处理 status 为空/未确认 的行；队列文件覆盖写为当前未覆盖集。

    返回 (落为现行有效的行数, 未覆盖 doc_no 列表)
    """
    wl = load_whitelist(whitelist_path)
    wmap = {w["doc_no"]: w for w in wl}
    rows = conn.execute(
        "SELECT id, doc_no FROM policies WHERE status IS NULL OR status = '未确认'"
    ).fetchall()
    out, queue = annotate([{"id": r[0], "doc_no": r[1]} for r in rows], wmap)

    updated = 0
    for r in out:
        conn.execute(
            "UPDATE policies SET status = %s, validity_note = %s WHERE id = %s",
            (r["status"], r["validity_note"], r["id"]))
        if r["status"] == "现行有效":
            updated += 1

    os.makedirs(os.path.dirname(queue_path) or ".", exist_ok=True)
    with open(queue_path, "w", encoding="utf-8") as f:
        for d in queue:
            f.write(d + "\n")
    return updated, queue
