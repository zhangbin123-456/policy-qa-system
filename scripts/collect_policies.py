"""政策批量抓取器（第四步数据采集）。

渠道：zzgjj(公积金) / chs(医保) / public(政府公开平台)
合规：低频限速（默认 1.5s/请求）、仅取公开政策页面、附件下载即本地存档。
输出：data/raw/<channel>/<article_id>/{article.html, meta.json, content.txt, attachments/}
用法：python scripts/collect_policies.py <channel> [start_page] [pages]
"""
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "data", "raw")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")
DELAY = 1.5

CHANNELS = {
    "zzgjj": {
        "list": "https://zzgjj.zhengzhou.gov.cn/zcfg/index{page}.jhtml",
        "pattern": r'href="(https?://zzgjj[^"]*zcfg/\d+\.jhtml|/zcfg/\d+\.jhtml)"[^>]*>\s*<span>([^<]+)</span>\s*<em>(\d{4}-\d{2}-\d{2})</em>',
        "base": "https://zzgjj.zhengzhou.gov.cn",
    },
    "chs": {
        "list": "https://chs.zhengzhou.gov.cn/tzgg/index{page}.jhtml",
        "pattern": r'href="(https?://chs[^"]*tzgg/\d+\.jhtml|/tzgg/\d+\.jhtml)"[^>]*>\s*<span>([^<]+)</span>\s*<em>(\d{4}-\d{2}-\d{2})</em>',
        "base": "https://chs.zhengzhou.gov.cn",
    },
    "public": {
        "list": "https://public.zhengzhou.gov.cn/?a=platform&k=policy&t=path&i=0A&page={page}",
        "pattern": r'href="(https?://public[^"]*/\w+/\d+\.jhtml|/\w+/\d+\.jhtml)"[^>]*>([^<]{0,40})<',
        "base": "https://public.zhengzhou.gov.cn",
    },
    "guizhang": {
        "list": "https://public.zhengzhou.gov.cn/?a=platform&k=policy&t=guizhang&i=guizhang&page={page}",
        "pattern": r'href="(https?://public[^"]*/\w+/\d+\.jhtml|/\w+/\d+\.jhtml)"[^>]*>([^<]{0,40})<',
        "base": "https://public.zhengzhou.gov.cn",
    },
}

sys.path.insert(0, ROOT)
from scripts.extract_jhtml import extract, read_html  # noqa: E402


def fetch(url: str, tries: int = 3) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(3)
    raise RuntimeError("unreachable")


def list_entries(channel: str, page: int) -> list[dict]:
    cfg = CHANNELS[channel]
    if channel in ("public", "guizhang"):
        url = cfg["list"].format(page=page)
    else:
        idx = "" if page == 1 else "_%d" % page
        url = cfg["list"].format(page=idx)
    data = fetch(url)
    best, best_score = "", -1.0
    for enc in ("utf-8", "gbk"):
        try:
            t = data.decode(enc, errors="strict")
        except UnicodeDecodeError:
            continue
        cjk = sum(1 for ch in t if "一" <= ch <= "鿿")
        score = cjk / max(len(t), 1)
        if score > best_score:
            best, best_score = t, score
    raw = best or data.decode("utf-8", errors="ignore")
    out = []
    for m in re.finditer(cfg["pattern"], raw):
        href = m.group(1)
        if href.startswith("/"):
            href = cfg["base"] + href
        date = m.group(3) if m.lastindex and m.lastindex >= 3 else ""
        out.append({"url": href, "title": m.group(2).strip(),
                    "date": date})
    return out


def attachment_name(url: str, existing: set) -> str:
    """附件落盘文件名（004 T001 修复）：URL 解码 + 截断 + 非法字符替换 +
    同页重名追加序号；旧归档 %-编码名已存在时复用（幂等不重复下载）。

    背景：%-编码长中文名 + worktree 长路径 > Windows MAX_PATH(260)，
    open() 抛 OSError 22（曾被误判为站点限流）。
    """
    enc = os.path.basename(urllib.parse.urlparse(url).path)
    if enc in existing:
        return enc
    raw = urllib.parse.unquote(enc)
    raw = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw)
    if not raw or raw in (".", ".."):
        raw = "attachment"
    base, ext = os.path.splitext(raw)
    base = base[:40]
    if len(ext) > 12:
        ext = ext[:12]
    name = base + ext
    i = 2
    while name in existing:
        name = "%s_%d%s" % (base, i, ext)
        i += 1
    return name


def collect_one(channel: str, entry: dict) -> dict:
    mid = re.search(r"/(\d+)\.jhtml", entry["url"]).group(1)
    d = os.path.join(OUT, channel, mid)
    os.makedirs(os.path.join(d, "attachments"), exist_ok=True)
    html_path = os.path.join(d, "article.html")
    if not os.path.exists(html_path):
        raw = fetch(entry["url"])
        with open(html_path, "wb") as f:
            f.write(raw)
        time.sleep(DELAY)
    else:
        raw = io.open(html_path, "rb").read()

    meta = extract(html_path, d)
    meta["list_date"] = entry["date"]
    meta["source_url"] = entry["url"]

    existing = set(os.listdir(os.path.join(d, "attachments")))
    for a in meta.get("attachments", []):
        u = a["url"]
        if u.startswith("/"):
            u = CHANNELS[channel]["base"] + u
        fname = attachment_name(u, existing)
        apath = os.path.join(d, "attachments", fname)
        if not os.path.exists(apath):
            data = fetch(u)
            with open(apath, "wb") as f:
                f.write(data)
            time.sleep(DELAY)
        existing.add(fname)
        a["file"] = fname

    with io.open(os.path.join(d, "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    return meta


def main():
    channel = sys.argv[1] if len(sys.argv) > 1 else "zzgjj"
    start = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    pages = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    if channel not in CHANNELS:
        print("unknown channel: %s" % channel)
        sys.exit(1)

    total = 0
    for p in range(start, start + pages):
        entries = list_entries(channel, p)
        for e in entries:
            try:
                m = collect_one(channel, e)
                total += 1
                print("[%s] p%d %s | doc_no_len=%d body_len=%d att=%d" % (
                    channel, p, m["publish_date"] or "-", len(m["doc_no"]),
                    m["body_len"], len(m["attachments"])))
            except Exception as ex:
                print("[%s] FAIL %s: %s" % (channel, e["url"], type(ex).__name__))
        if p < start + pages - 1:
            time.sleep(DELAY)
    print("done: %d articles (channel=%s)" % (total, channel))


if __name__ == "__main__":
    main()
