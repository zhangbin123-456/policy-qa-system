"""解析 data/validity-whitelist.md（人工维护对照表）为结构化条目。

行格式：| doc_no | title | 清单状态 | 来源公告文号 | 备注 |
"""
import os


def load_whitelist(path: str) -> list[dict]:
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line.startswith("| 郑政"):
                continue
            parts = [p.strip() for p in line.strip("|").split("|")]
            if len(parts) < 4 or not parts[0]:
                continue
            rows.append({"doc_no": parts[0], "title": parts[1],
                         "status": parts[2], "source": parts[3]})
    return rows
