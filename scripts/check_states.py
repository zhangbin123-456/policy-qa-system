"""四状态样本检查（001 quickstart §0 数据 MUST 清单 + 004 T001）。

检查项：
- 总量 ≥100（公积金≥40/医保≥40/落户≥20 按 OQ-05 以实际为准）
- 已废止 ≥6（含废止日期缺失 ≥1）
- 已修订 ≥2（含修订链映射）
- 未确认 ≥1
- 超龄文件（发布 >5 年且不在 whitelist）≥1
- 图片附件样本 ≥1（attachment_kind=image）
- 上位政策 ≥1（policy_level=国家）
- 时效角标覆盖率 100%（status 全非空）
用法：cd rag && uv run python ../scripts/check_states.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402


def main():
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    rows = conn.execute(
        "SELECT domain, status, policy_level, attachment_kind,"
        " repeal_date, validity_note, supersedes_id, publish_date, doc_no"
        " FROM policies").fetchall()
    wl = {w["doc_no"] for w in load_whitelist(os.path.join(
        os.path.dirname(__file__), "..", "data", "validity-whitelist.md"))}

    total = len(rows)
    by_domain = {}
    by_status = {}
    img = 0
    upper = 0
    repealed_no_date = 0
    revised_with_chain = 0
    unconfirmed = 0
    overage_not_in_wl = 0
    for r in rows:
        domain, status, level, kind, repeal, note, sup, pub, doc_no = r
        by_domain[domain] = by_domain.get(domain, 0) + 1
        by_status[status] = by_status.get(status, 0) + 1
        if kind == "image":
            img += 1
        if level == "国家":
            upper += 1
        if status == "已废止" and not repeal:
            repealed_no_date += 1
        if status == "已修订" and sup:
            revised_with_chain += 1
        if status == "未确认":
            unconfirmed += 1
        if pub and (2026 - pub.year) > 5 and doc_no not in wl:
            overage_not_in_wl += 1

    print("total=%d by_domain=%s" % (total, by_domain))
    print("by_status=%s" % by_status)
    print("repealed=%d (no_date=%d) revised_with_chain=%d unconfirmed=%d" % (
        by_status.get("已废止", 0), repealed_no_date,
        revised_with_chain, unconfirmed))
    print("image_att=%d upper_level=%d overage_not_in_wl=%d" % (
        img, upper, overage_not_in_wl))
    conn.close()


if __name__ == "__main__":
    main()
