"""public 平台 t=path 全量列表索引：抓 123 页列表，建 (文号, 标题, URL) 索引。

仅列表页（轻量 123 请求，慢速限速 4s 防限流），详情页按需精准抓取。
输出：data/public-path-index.tsv
用法：python scripts/index_public_list.py [start_page] [end_page]
"""
import io
import os
import re
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.collect_policies import fetch  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
BASE = "https://public.zhengzhou.gov.cn"
LIST = BASE + "/?a=platform&k=policy&t=path&i=0A&page=%d"


def index_page(page: int) -> list[tuple]:
    raw = fetch(LIST % page).decode("utf-8", errors="ignore")
    out = []
    for m in re.finditer(
            r'href="(https?://public[^"]*/\w+/\d+\.jhtml|/\w+/\d+\.jhtml)"'
            r'[^>]*>\s*<span>([^<]{6,100})</span>'
            r"\s*<em>(20\d{2}-\d{2}-\d{2})</em>", raw):
        url = m.group(1)
        if url.startswith("/"):
            url = BASE + url
        out.append((m.group(2).strip(), m.group(3), url))
    return out


def main():
    start = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    end = int(sys.argv[2]) if len(sys.argv) > 2 else 123
    out_path = os.path.join(ROOT, "data", "public-path-index.tsv")
    rows = []
    for p in range(start, end + 1):
        try:
            rows.extend(index_page(p))
        except Exception as ex:
            print("page %d FAIL: %s" % (p, type(ex).__name__))
        time.sleep(4)
    with io.open(out_path, "w", encoding="utf-8") as f:
        for title, date, url in rows:
            f.write("%s\t%s\t%s\n" % (title, date, url))
    print("indexed=%d -> %s" % (len(rows), out_path))


if __name__ == "__main__":
    main()
