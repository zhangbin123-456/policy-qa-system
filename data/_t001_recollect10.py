# -*- coding: utf-8 -*-
"""004 T001: re-collect 10 in-domain public pages (cached html, fixed extract/attachment naming)."""
import io
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.collect_policies import collect_one  # noqa: E402

MIDS = {"247404", "209694", "159309", "4894024", "4756600", "3323238",
        "265363", "207739", "179112", "170919"}

ok = 0
for line in io.open(os.path.join(os.path.dirname(__file__), "public-path-index.tsv"),
                    encoding="utf-8"):
    parts = line.rstrip("\n").split("\t")
    if len(parts) < 3:
        continue
    title, date, url = parts[0], parts[1], parts[2]
    mid = url.split("/")[-1].replace(".jhtml", "")
    if mid not in MIDS:
        continue
    try:
        m = collect_one("public", {"url": url, "title": title, "date": date})
        print("OK %s title=%d dn=%s date=%s att=%d" % (
            mid, len(m.get("title") or ""), m.get("doc_no") or "-",
            m.get("publish_date") or "-", len(m.get("attachments", []))),
            flush=True)
        ok += 1
    except Exception as ex:
        print("ERR %s %s: %s" % (mid, type(ex).__name__, str(ex)[:80]), flush=True)
print("done ok=%d" % ok)
