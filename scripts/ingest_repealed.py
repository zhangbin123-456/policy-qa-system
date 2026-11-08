"""从 277 失效/21 修改清单构造 policies 行（四状态样本；正文留空合法）。

- 277 失效 → status=已废止 + note（宪法 II：不参与现行回答，仅拦截）
- 21 修改 → status=现行有效 + note（修改后继续有效；非修订链，不标已修订）
- source_url：郑政〔2025〕14号公告页（官方可访问，含这些文件的清理目录）
- domain：按标题关键词归域；三域外的跳过（不污染库）
用法：cd rag && uv run python ../scripts/ingest_repealed.py
"""
import io
import os
import re
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.ingest_policies import classify_domain, NOTE_REPEALED, NOTE_REVISED  # noqa: E402
from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
SOURCE_URL = "https://public.zhengzhou.gov.cn/D0103X/9804643.jhtml"
YEAR_RE = re.compile(r"〔(\d{4})〕")


def main():
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    ok = skip = 0
    for fname, status, note in (
            ("validity-repealed.md", "已废止", NOTE_REPEALED),
            ("validity-revised.md", "现行有效", NOTE_REVISED)):
        for r in load_whitelist(os.path.join(ROOT, "data", fname)):
            domain = classify_domain(r["title"])
            if not domain:
                skip += 1
                continue
            # 发布日期仅文号年份可靠（清单无日期字段）；note 已明示来源
            m = YEAR_RE.search(r["doc_no"])
            publish_date = "%s-01-01" % m.group(1) if m else None
            conn.execute("DELETE FROM policies WHERE doc_no = %s", (r["doc_no"],))
            conn.execute(
                "INSERT INTO policies (title, doc_no, issuing_org, publish_date,"
                " status, validity_note, source_url, content_md, domain,"
                " policy_level, attachment_kind, raw_meta)"
                " VALUES (%s, %s, '郑州市人民政府', %s, %s, %s, %s, NULL, %s,"
                " '市', 'text', '{}'::jsonb)",
                (r["title"], r["doc_no"], publish_date, status, note,
                 SOURCE_URL, domain))
            ok += 1
    print("ok=%d skip=%d" % (ok, skip))
    conn.close()


if __name__ == "__main__":
    main()
