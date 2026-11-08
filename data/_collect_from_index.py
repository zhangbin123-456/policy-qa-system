# -*- coding: utf-8 -*-
"""004 T001：TSV 索引 → 三域筛选 → 精准采集（LEARNINGS：索引→精准路径）。

用法：python data/_collect_from_index.py <tsv> <channel> [limit]
tsv 格式：title\\tdate\\turl（public-path-index 同构）
"""
import io
import os
import re
import sys
import time

sys.path.insert(0, r"D:\BINBIN-PROJECT\AlphaProject\.claude\worktrees\feat-004-policy-library")
from scripts.collect_policies import collect_one  # noqa: E402
from scripts.ingest_policies import classify_domain  # noqa: E402

ROOT = r"D:\BINBIN-PROJECT\AlphaProject\.claude\worktrees\feat-004-policy-library"
ID_RE = re.compile(r"/(\d+)\.jhtml")


def main():
    tsv, channel = sys.argv[1], sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 999
    targets = []
    for line in io.open(tsv, encoding="utf-8"):
        parts = line.rstrip("\n").split("\t")
        if len(parts) < 3:
            continue
        title, date, url = parts[0], parts[1], parts[2]
        if not classify_domain(title):
            continue
        m = ID_RE.search(url)
        if not m:
            continue
        mid = m.group(1)
        if os.path.exists(os.path.join(ROOT, "data", "raw", channel, mid,
                                       "meta.json")):
            continue
        targets.append((title, date, url))
        if len(targets) >= limit:
            break
    print("targets=%d (limit=%d)" % (len(targets), limit), flush=True)
    ok = 0
    for title, date, url in targets:
        try:
            m = collect_one(channel, {"url": url, "title": title, "date": date})
            ok += 1
            print("OK  %s | doc=%d body=%d att=%d" % (
                url[-22:], len(m.get("doc_no") or ""), m.get("body_len"),
                len(m.get("attachments", []))), flush=True)
        except Exception as ex:
            print("ERR %s | %s: %s" % (url[-22:], type(ex).__name__,
                                       str(ex)[:60]), flush=True)
        time.sleep(2)
    print("done ok=%d/%d" % (ok, len(targets)))


if __name__ == "__main__":
    main()
