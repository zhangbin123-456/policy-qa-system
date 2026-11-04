"""时效标注：对照表按 doc_no 比对自动落 status。

- 命中清单 → status=现行有效 + validity_note（确定态必须写 note）
- 未覆盖 → status=未确认 + 进入人工标注队列
"""
import os

from rag.ingest.whitelist_loader import load_whitelist

NOTE = "列入郑政〔2025〕14号附件1继续有效目录"


def resolve_sources(sources: list[dict]) -> tuple[dict, list[str]]:
    """同文号多源判定（FR-008）：按传入顺序（时间升序）合并，后者（最新清单）覆盖。

    sources = [{source: 来源文号, entries: {doc_no: 清单状态}}, ...]
    返回 (merged: {doc_no: (状态, 来源文号)}, conflict_log_lines)
    """
    merged: dict = {}
    seen: dict = {}
    log_lines: list[str] = []
    for s in sources:
        for doc_no, status in s["entries"].items():
            if doc_no in seen and seen[doc_no][0] != status:
                log_lines.append(
                    f"{doc_no} | {seen[doc_no][1]} | {s['source']} | 以 {s['source']} 为准")
            seen[doc_no] = (status, s["source"])
            merged[doc_no] = (status, s["source"])
    return merged, log_lines


def write_conflict_log(path: str, lines: list[str]) -> None:
    """冲突日志追加写（data/validity-conflicts.log），每行带时间戳（data-model logged_at）"""
    import datetime as _dt
    stamp = _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "a", encoding="utf-8") as f:
        for line in lines:
            f.write(f"{stamp} | {line}\n")


def annotate(rows: list[dict], whitelist_map: dict) -> tuple[list[dict], list[str]]:
    """纯函数：rows=[{id, doc_no, ...}] → (标注后 rows, 未覆盖 doc_no 队列)

    命中且清单状态为「继续有效」→ 现行有效 + note；清单行状态非继续有效
    （如混入废止条目）→ 未确认入队（不得反标现行有效，宪法 II）。
    """
    out, queue = [], []
    for r in rows:
        entry = whitelist_map.get(r["doc_no"])
        if entry and entry.get("status") == "继续有效":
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
