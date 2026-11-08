"""深核 4 题关键断言（含附件 PDF 文本）；中文写文件避免 GBK 参数问题。"""
import io
import json
import os
import re
import glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def find(doc_no):
    for p in glob.glob(os.path.join(ROOT, "data", "raw", "*", "*", "meta.json")):
        try:
            m = json.load(io.open(p, encoding="utf-8"))
        except Exception:
            continue
        if m.get("doc_no") == doc_no:
            d = os.path.dirname(p)
            c = os.path.join(d, "article.content.txt")
            txt = io.open(c, encoding="utf-8").read() if os.path.exists(c) else ""
            att_txt = []
            for a in m.get("attachments", []):
                ap = os.path.join(d, "attachments", a.get("file", ""))
                if ap.lower().endswith(".pdf") and os.path.exists(ap):
                    try:
                        from pypdf import PdfReader
                        r = PdfReader(ap)
                        for pg in r.pages:
                            try:
                                att_txt.append(pg.extract_text() or "")
                            except Exception:
                                pass
                    except Exception:
                        pass
            return txt + "\n" + "\n".join(att_txt), len(m.get("attachments", []))
    return "", 0


CHECKS = [
    ("郑公积金〔2024〕15号", ["万", "月", "年"]),
    ("郑公积金〔2023〕45号", ["上浮", "20"]),
    ("医保发〔2022〕22号", ["备案", "长期", "临时"]),
    ("郑公积金〔2023〕53号", ["倍数", "余额"]),
]

out = io.open(os.path.join(ROOT, "data", "eval-deepcheck.md"), "w", encoding="utf-8")
for doc_no, kws in CHECKS:
    txt, natt = find(doc_no)
    out.write("## %s（附件 %d 个）\n\n" % (doc_no, natt))
    hits = []
    for sent in re.split(r"[。；\n]", txt):
        s = sent.strip()
        if len(s) < 8:
            continue
        if any(kw in s for kw in kws):
            if s[:30] not in [h[:30] for h in hits]:
                hits.append(s)
    for h in hits[:10]:
        out.write("- %s\n" % h[:160])
    if not hits:
        out.write("- NO MATCH（断言疑似无依据）\n")
    out.write("\n")
out.close()
print("written: data/eval-deepcheck.md")
