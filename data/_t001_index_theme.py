# -*- coding: utf-8 -*-
"""004 T001: index public theme d=1905 (医保局政府文件) list pages.

每页结构：<a class="list_item_pubinfo_a" href=URL><span>TITLE</span></a>
+ <ul class="pubinfo-card">…文号/有效性…</ul>
+ mobile list 含日期 <li icon="G">YYYY-MM-DD</li>
输出 TSV：title\tdate\turl\tdoc_no\tvalidity（doc_no/validity 可选列，供校验）
限速 4s/页（平台限流敏感）。
用法：python data/_t001_index_theme.py <start> <end> <out_tsv>
"""
import io
import re
import sys
import time

sys.path.insert(0, r"D:\BINBIN-PROJECT\AlphaProject\.claude\worktrees\feat-004-policy-library")
from scripts.collect_policies import fetch  # noqa: E402

BASE = "https://public.zhengzhou.gov.cn/?a=theme&d=1905&page=%d"
ITEM = re.compile(
    r'<a class="list_item_pubinfo_a" href="(https?://public[^"]*/\w+/\d+\.jhtml|/\w+/\d+\.jhtml)"[^>]*>\s*<span>([^<]+)</span>\s*</a>\s*<ul class="pubinfo-card">(.*?)</ul>',
    re.S)
DOC_NO = re.compile(r'title="文号"></i>\s*<em>([^<]+)</em>')
VALID = re.compile(r'title="有效性"></i>\s*<em>([^<]+)</em>')
DATE = re.compile(r'<li icon="G">(\d{4}-\d{2}-\d{2})</li>')


def main():
    start, end = int(sys.argv[1]), int(sys.argv[2])
    out = io.open(sys.argv[3], "w", encoding="utf-8")
    total = 0
    for p in range(start, end + 1):
        for attempt in range(3):
            try:
                raw = fetch(BASE % p).decode("utf-8", errors="ignore")
                break
            except Exception as ex:
                if attempt == 2:
                    print("p%d ERR %s (retries exhausted)" % (p, type(ex).__name__),
                          flush=True)
                    raw = None
                else:
                    time.sleep(8 * (attempt + 1))
        if raw is None:
            continue
        hits = ITEM.findall(raw)
        if not hits:
            print("p%d EMPTY (list ends)" % p, flush=True)
            break
        for url, title, card in hits:
            dn = DOC_NO.search(card)
            va = VALID.search(card)
            dt = DATE.search(card)
            out.write("%s\t%s\t%s\t%s\t%s\n" % (
                title.strip(), dt.group(1) if dt else "",
                url, dn.group(1).strip() if dn else "",
                va.group(1).strip() if va else ""))
            total += 1
        print("p%d entries=%d" % (p, len(hits)), flush=True)
        time.sleep(4)
    out.close()
    print("done total=%d" % total)


if __name__ == "__main__":
    main()
