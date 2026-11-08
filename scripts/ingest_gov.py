"""国务院上位政策入库：gov.cn 政策文件库页面 → policies（policy_level=国家）。

正文提取：class="b12c pages_content" 区域（含 p/表格）。
元信息手工构造（GOV_DOCS 表）：标题/文号/机关/日期/域/URL。
用法：cd rag && uv run python ../scripts/ingest_gov.py
"""
import io
import json
import os
import re
import sys
import urllib.request

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
WHITELIST = os.path.join(ROOT, "data", "validity-whitelist.md")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"

GOV_DOCS = [
    {
        "title": "医疗保障基金使用监督管理条例",
        "doc_no": "国令第735号",
        "issuing_org": "国务院",
        "publish_date": "2021-02-19",
        "domain": "医保",
        "url": "https://www.gov.cn/zhengce/zhengceku/2021-02/19/content_5587668.htm",
    },
    {
        "title": "住房公积金管理条例",
        "doc_no": "国务院令第350号",
        "issuing_org": "国务院",
        "publish_date": "2019-03-24",
        "domain": "公积金",
        "url": "https://www.gov.cn/gongbao/content/2019/content_5468861.htm",
    },
    {
        "title": "居住证暂行条例",
        "doc_no": "国务院令第663号",
        "issuing_org": "国务院",
        "publish_date": "2015-12-12",
        "domain": "落户",
        "url": "https://www.gov.cn/zhengce/content/2015-12/12/content_10398.htm",
    },
]


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = r.read()
    for enc in ("utf-8", "gbk"):
        try:
            t = data.decode(enc, errors="strict")
        except UnicodeDecodeError:
            continue
        cjk = sum(1 for ch in t if "一" <= ch <= "鿿")
        if cjk / max(len(t), 1) > 0.02:
            return t
    return data.decode("utf-8", errors="ignore")


def extract_body(raw: str) -> str:
    m = re.search(r'class="[^"]*pages_content[^"]*"[^>]*>(.*?)(?:pages_print|mhide)', raw, re.S)
    if not m:
        m = re.search(r'class="content"[^>]*>(.*?)</div>\s*<div class="pages_print', raw, re.S)
    if not m:
        return ""
    text = re.sub(r"<script.*?</script>", "", m.group(1), flags=re.S)
    text = re.sub(r"</p>", "\n", text)
    text = re.sub(r"<[^>]+>", "", text)
    import html as html_mod
    text = html_mod.unescape(text)
    text = re.sub(r"[ \t　]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def main():
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    wl_map = {w["doc_no"]: w["status"] for w in load_whitelist(WHITELIST)}
    for doc in GOV_DOCS:
        raw = fetch(doc["url"])
        body = extract_body(raw)
        if len(body) < 200:
            print("WARN body too short: %s (%d)" % (doc["doc_no"], len(body)))
        status = "现行有效" if doc["doc_no"] in wl_map else "未确认"
        conn.execute("DELETE FROM policies WHERE doc_no = %s", (doc["doc_no"],))
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date,"
            " status, source_url, content_md, domain, policy_level,"
            " attachment_kind, raw_meta)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, '国家', 'text', %s::jsonb)",
            (doc["title"], doc["doc_no"], doc["issuing_org"],
             doc["publish_date"], status, doc["url"], body, doc["domain"],
             json.dumps({"channel": "gov.cn", "manual": True}, ensure_ascii=False)))
        print("ok %s body=%d" % (doc["doc_no"], len(body)))
    conn.close()


if __name__ == "__main__":
    main()
