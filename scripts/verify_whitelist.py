"""429 对照表复核准备：解析产物 vs 官方 PDF 原文逐条比对，输出人工复核表。

输入：
- data/validity-whitelist.md（001 解析产物，429 条，待人工复核）
- 郑政〔2025〕14号附件 1 PDF（继续有效目录官方原文；路径参数传入）

输出 data/review-whitelist.md，三区块：
① 完全匹配（doc_no 与 title 均在原文）——批量勾验区
② 仅文号匹配（doc_no 在、title 需核对）——必细看区
③ 未匹配（原文找不到）——必细看区
用法：cd rag && uv run python ../scripts/verify_whitelist.py <pdf_path>
"""
import io
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.whitelist_loader import load_whitelist  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")


def pdf_text(path: str) -> str:
    from pypdf import PdfReader
    r = PdfReader(path)
    parts = []
    for page in r.pages:
        try:
            parts.append(page.extract_text() or "")
        except Exception:
            parts.append("")
    return "\n".join(parts)


def normalize(s: str) -> str:
    """比对用归一化：去空白与常见排版差异字符。"""
    return re.sub(r"[\s　]+", "", s or "")


def main():
    pdf_path = sys.argv[1]
    out_path = os.path.join(ROOT, "data", "review-whitelist.md")
    rows = load_whitelist(os.path.join(ROOT, "data", "validity-whitelist.md"))
    text = normalize(pdf_text(pdf_path))

    full, docno_only, missing = [], [], []
    for r in rows:
        dn = normalize(r["doc_no"])
        ti = normalize(r["title"])
        if dn and dn in text:
            if ti and ti in text:
                full.append(r)
            else:
                docno_only.append(r)
        else:
            missing.append(r)

    with io.open(out_path, "w", encoding="utf-8") as f:
        f.write("# 429 对照表人工复核（郑政〔2025〕14号附件1 · 2025-12-15 版）\n\n")
        f.write("> 复核方式：本表由解析产物与官方 PDF 原文程序比对生成；\n")
        f.write("> ① 区可批量勾验（抽验即可）；②③ 区需逐条对照官方原文。\n\n")
        f.write("## ① 完全匹配（%d 条）——批量勾验区\n\n" % len(full))
        f.write("| doc_no | title |\n|---|---|\n")
        for r in full:
            f.write("| %s | %s |\n" % (r["doc_no"], r["title"]))
        f.write("\n## ② 仅文号匹配（%d 条）——必细看：title 与原文核对\n\n" % len(docno_only))
        f.write("| doc_no | title（解析产物） | 复核结论 |\n|---|---|---|\n")
        for r in docno_only:
            f.write("| %s | %s | |\n" % (r["doc_no"], r["title"]))
        f.write("\n## ③ 原文未找到文号（%d 条）——必细看：是否解析错/漏\n\n" % len(missing))
        f.write("| doc_no | title（解析产物） | 复核结论 |\n|---|---|---|\n")
        for r in missing:
            f.write("| %s | %s | |\n" % (r["doc_no"], r["title"]))
    print("rows=%d full=%d docno_only=%d missing=%d -> %s"
          % (len(rows), len(full), len(docno_only), len(missing), out_path))


if __name__ == "__main__":
    main()
