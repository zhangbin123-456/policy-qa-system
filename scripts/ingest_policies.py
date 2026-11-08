"""政策入库管线（第四步数据采集）：data/raw/<channel>/* → policies 表。

- 过滤：doc_no/publish_date 非空；public 渠道按三域关键词归域，不命中跳过
- 附件：PDF 用 pypdf 提取；docx/wps 用 zipfile+xml；xlsx 不提取（表格不入正文）
- attachment_kind：jpg/png 附件 → image（004 降级）；pdf → pdf；否则 text
- 时效：插入 status=未确认 → annotate_validity 按 429 对照表标注
- policy_level：按文号前缀（郑/豫/国）判定，默认 市
- 幂等：按 doc_no 先删后插
用法：cd rag && uv run python ../scripts/ingest_policies.py [channel...]
"""
import io
import json
import os
import re
import sys
import zipfile

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.annotate_validity import annotate_validity_db  # noqa: E402
from rag.ingest.supersede_loader import load_supersede_mappings, apply_supersedes  # noqa: E402
from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
RAW = os.path.join(ROOT, "data", "raw")
WHITELIST = os.path.join(ROOT, "data", "validity-whitelist.md")
REPEALED = os.path.join(ROOT, "data", "validity-repealed.md")
REVISED = os.path.join(ROOT, "data", "validity-revised.md")
QUEUE = os.path.join(ROOT, "data", "validity-unconfirmed-queue.txt")
SUPERSEDE = os.path.join(ROOT, "data", "supersede-mappings.md")
DOCNO_FIXES = os.path.join(ROOT, "data", "docno-fixes.json")

NOTE_WHITELIST = "列入郑政〔2025〕14号附件1继续有效目录"
NOTE_REPEALED = "列入郑政〔2025〕14号附件2失效目录"
NOTE_REVISED = "列入郑政〔2025〕14号附件3修改目录"
NOTE_PUBINFO = "官网信息细览区标记有效"
NOTE_PUBINFO_DEAD = "官网信息细览区标记失效"

ORG_FALLBACK = {"zzgjj": "郑州住房公积金管理中心", "chs": "郑州市医疗保障局",
                "public": "郑州市人民政府"}
DOMAIN_KEYWORDS = {
    "公积金": ["住房公积", "公积金"],
    "医保": ["医疗保险", "医疗保障", "医保", "生育保险", "医疗救助"],
    "落户": ["户籍", "落户", "户口", "居住证", "人才引进", "人才落户"],
}
SUPERSEDE_RE = re.compile(
    r"(?:废止|同时废止|宣布失效)[^。；\n]{0,60}?([一-鿿]{1,12}〔\d{4}〕\d+号)")


def extract_pdf(path: str) -> str:
    from pypdf import PdfReader
    r = PdfReader(path)
    parts = []
    for page in r.pages:
        try:
            parts.append(page.extract_text() or "")
        except Exception:
            parts.append("")
    return "\n".join(parts).strip()


def extract_docx(path: str) -> str:
    with zipfile.ZipFile(path) as z:
        xml = z.read("word/document.xml").decode("utf-8", errors="ignore")
    text = re.sub(r"<w:p[ >]", "\n", xml)
    text = re.sub(r"<[^>]+>", "", text)
    return text.strip()


def attachment_text(fname: str, fpath: str) -> tuple[str, str]:
    """返回 (提取文本, attachment_kind)。"""
    ext = fname.lower().rsplit(".", 1)[-1] if "." in fname else ""
    if ext in ("jpg", "jpeg", "png", "gif", "bmp", "tif", "tiff"):
        return "", "image"
    if ext == "pdf":
        try:
            return extract_pdf(fpath), "pdf"
        except Exception:
            return "", "pdf"
    if ext in ("docx", "wps"):
        try:
            return extract_docx(fpath), "text"
        except Exception:
            return "", "text"
    return "", "text"  # xlsx 等：不提取


def classify_domain(title: str) -> str:
    # 004 T001：清单 PDF 抽取的标题含换行空格会拆开关键词
    # （"基本医疗 保险费"），匹配前去除半角/全角空格
    t = (title or "").replace(" ", "").replace("　", "")
    for dom, kws in DOMAIN_KEYWORDS.items():
        for kw in kws:
            if kw in t:
                return dom
    return ""


def classify_level(doc_no: str) -> str:
    if re.match(r"^国|^〔?国", doc_no) or re.match(r"^(国家|国务院|人社|住建|财政|发改)", doc_no):
        return "国家"
    if re.match(r"^豫", doc_no) or re.match(r"^河南省", doc_no):
        return "省"
    return "市"


def ingest(conn, channel: str, wl_map: dict, repealed_map: dict,
           revised_map: dict, supersede_src: dict, docno_fixes: dict) -> dict:
    out = {"ok": 0, "skip": 0, "fail": 0, "skipped_items": [], "supersede_candidates": []}
    cdir = os.path.join(RAW, channel)
    if not os.path.isdir(cdir):
        return out
    for mid in sorted(os.listdir(cdir)):
        d = os.path.join(cdir, mid)
        mp = os.path.join(d, "meta.json")
        if not os.path.exists(mp):
            continue
        meta = json.load(io.open(mp, encoding="utf-8"))
        # 004 T001：手工文号修复（tracked 权威，re-collect 覆盖 meta 后仍生效）
        fix = docno_fixes.get(meta.get("source_url", ""))
        if fix:
            meta["doc_no"] = fix["doc_no"]
        if not meta.get("doc_no") or not meta.get("publish_date"):
            out["skip"] += 1
            out["skipped_items"].append((mid, "no_doc_no_or_date", meta.get("title", "")[:30]))
            continue
        title = meta["title"]

        # 修订链候选：正文废止条款抽取（域外文件的废止信息同样采集——
        # 废止通知本身域外，但被废止文件可能域内；人工确认后并入 mappings）
        body = io.open(os.path.join(d, "article.content.txt"), encoding="utf-8").read()
        for sm in SUPERSEDE_RE.finditer(body):
            out["supersede_candidates"].append(
                {"doc_no": meta["doc_no"], "supersedes_doc_no": sm.group(1)})

        domain = "公积金" if channel == "zzgjj" else ("医保" if channel == "chs" else classify_domain(title))
        if not domain:
            out["skip"] += 1
            out["skipped_items"].append((mid, "domain_unmatched", title[:30]))
            continue

        atexts, kinds, attmeta = [], [], []
        parse_fail = False
        for a in meta.get("attachments", []):
            ap = os.path.join(d, "attachments", a.get("file", ""))
            text, kind = attachment_text(a.get("file", ""), ap) if os.path.exists(ap) else ("", "text")
            if text:
                atexts.append(text)
            elif kind == "pdf":
                # 004 T001：PDF 提取为空（扫描件/损坏）= 部分解析失败标记
                parse_fail = True
            kinds.append(kind)
            attmeta.append({"name": a.get("file", ""), "kind": kind,
                            "url": a.get("url", "")[:200]})
        att_kind = "image" if "image" in kinds else ("pdf" if "pdf" in kinds else "text")
        content_md = body
        if atexts:
            content_md += "\n\n---\n附件文本：\n\n" + "\n\n".join(atexts)

        org = meta.get("issuing_org") or ORG_FALLBACK.get(channel, "")
        if org == "本站":
            org = ORG_FALLBACK.get(channel, "")
        # 时效标注分层（宪法 II：清理公告是权威基线）：
        # 429 继续有效 → 现行有效；277 失效 → 已废止；21 修改 → 已修订；
        # 公告后新文件用官网有效性字段；其余 → 未确认（人工队列）
        pubinfo = meta.get("pubinfo", {})
        validity_public = pubinfo.get("有效性", "")
        status = "未确认"
        note = None
        if meta["doc_no"] in wl_map:
            if wl_map[meta["doc_no"]] == "继续有效":
                status, note = "现行有效", NOTE_WHITELIST
        elif meta["doc_no"] in repealed_map:
            status, note = "已废止", NOTE_REPEALED
        elif meta["doc_no"] in revised_map:
            status, note = "已修订", NOTE_REVISED
        elif meta["doc_no"] in supersede_src:
            # 004 T001：修订链映射（人工维护权威）派生已修订，重跑不抹链
            status, note = ("已修订",
                            "由 %s 替代（修订链映射）" % supersede_src[meta["doc_no"]])
        elif validity_public == "有效":
            status, note = "现行有效", NOTE_PUBINFO
        elif validity_public in ("失效", "废止"):
            status, note = "已废止", NOTE_PUBINFO_DEAD
        raw_meta = json.dumps({"channel": channel, "attachments": attmeta,
                               "list_date": meta.get("list_date", ""),
                               "source_url": meta.get("source_url", ""),
                               "pubinfo_validity": validity_public,
                               "parse_warning": parse_fail},
                              ensure_ascii=False)

        # 004 T001：DELETE 前解除指向本行的 supersedes_id 引用（FK 约束），
        # 修订链在 main() 收尾 apply_supersedes 按映射重建
        conn.execute(
            "UPDATE policies SET supersedes_id = NULL WHERE supersedes_id ="
            " (SELECT id FROM policies WHERE doc_no = %s)", (meta["doc_no"],))
        conn.execute("DELETE FROM policies WHERE doc_no = %s", (meta["doc_no"],))
        try:
            conn.execute(
                "INSERT INTO policies (title, doc_no, issuing_org, publish_date,"
                " status, validity_note, source_url, content_md, domain, policy_level,"
                " attachment_kind, raw_meta)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)",
                (title, meta["doc_no"], org, meta["publish_date"],
                 status, note, meta.get("source_url", ""), content_md, domain,
                 classify_level(meta["doc_no"]), att_kind, raw_meta))
            out["ok"] += 1
        except Exception as ex:
            out["fail"] += 1
            out["skipped_items"].append((mid, "db_error", str(ex)[:80]))
    return out


def main():
    channels = sys.argv[1:] or ["zzgjj", "chs", "public"]
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    total = {"ok": 0, "skip": 0, "fail": 0}
    skipped = []
    supersede_candidates = []
    # 三张清理清单（宪法 II 权威基线）
    wl_map = {w["doc_no"]: w["status"] for w in load_whitelist(WHITELIST)}
    repealed_map = {w["doc_no"]: w["status"]
                    for w in load_whitelist(REPEALED)}
    revised_map = {w["doc_no"]: w["status"]
                   for w in load_whitelist(REVISED)}
    # 修订链（supersede-mappings，人工维护权威；ingest 用其派生已修订）
    maps = load_supersede_mappings(SUPERSEDE)
    supersede_src = {m["doc_no"]: m["supersedes_doc_no"] for m in maps}
    docno_fixes = json.load(io.open(DOCNO_FIXES, encoding="utf-8"))
    for ch in channels:
        r = ingest(conn, ch, wl_map, repealed_map, revised_map, supersede_src,
                   docno_fixes)
        for k in ("ok", "skip", "fail"):
            total[k] += r[k]
        skipped.extend((ch, mid, why, t) for mid, why, t in r["skipped_items"])
        supersede_candidates.extend(r["supersede_candidates"])
        print("[%s] ok=%d skip=%d fail=%d" % (ch, r["ok"], r["skip"], r["fail"]))

    # 时效标注（429 对照表）
    updated, queue = annotate_validity_db(conn, WHITELIST, QUEUE)
    print("validity: whitelist_hit=%d unconfirmed_queue=%d" % (updated, len(queue)))

    # 修订链落库（映射 → supersedes_id）
    res = apply_supersedes(conn, maps)
    print("supersedes: applied=%d missing=%d" % (res["applied"], len(res["missing"])))

    with io.open(os.path.join(ROOT, "data", "ingest-skipped.log"), "w", encoding="utf-8") as f:
        for ch, mid, why, t in skipped:
            f.write("%s | %s | %s | %s\n" % (ch, mid, why, t))
    with io.open(os.path.join(ROOT, "data", "supersede-candidates.md"), "w",
                 encoding="utf-8") as f:
        f.write("# 修订链候选（正文废止条款抽取，待人工确认后并入 supersede-mappings.md）\n\n")
        f.write("| 现行文号 | 被废止文号 | 确认 |\n|---|---|---|\n")
        seen = set()
        for c in supersede_candidates:
            key = (c["doc_no"], c["supersedes_doc_no"])
            if key in seen:
                continue
            seen.add(key)
            f.write("| %s | %s | |\n" % (c["doc_no"], c["supersedes_doc_no"]))
    print("supersede candidates: %d (data/supersede-candidates.md)" % len(seen))
    print("total: ok=%d skip=%d fail=%d (skipped log: data/ingest-skipped.log)"
          % (total["ok"], total["skip"], total["fail"]))
    conn.close()


if __name__ == "__main__":
    main()
