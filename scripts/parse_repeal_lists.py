"""郑政〔2025〕14号附件 2/3 解析：失效（277件）/ 修改（21件）目录 → 时效清单。

行格式：序号 文件名称 文号（标题可能跨行、文号内可能有空格）
输出：data/validity-repealed.md + data/validity-revised.md（与 whitelist.md 同构）
用法：cd rag && uv run python ../scripts/parse_repeal_lists.py
"""
import io
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.ingest_policies import extract_pdf  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
ATT = os.path.join(ROOT, "data", "raw", "public", "9804643", "attachments")

ROW_RE = re.compile(r"^(\d+)\s+(.*?)\s*([一-鿿]{2,8}〔\d{4}〕\s*\d+\s*号)$")
NUM_ONLY_RE = re.compile(r"^(\d+)$")
TITLE_END_RE = re.compile(r"(.*?)\s*([一-鿿]{2,8}〔\d{4}〕\s*\d+\s*号)$")
DOC_NO_CLEAN = re.compile(r"\s+")


def parse_pdf(path: str) -> list[dict]:
    """三种行形态：①序号+标题+文号同行 ②序号独占行 ③标题续行/文号结尾行。"""
    text = extract_pdf(path)
    rows, cur = [], None
    for line in text.split("\n"):
        line = line.strip()
        if not line:
            continue
        if line.startswith(("附件", "郑州", "文件目录", "序号", "—")):
            continue
        m = ROW_RE.match(line)
        if m:
            rows.append({"no": int(m.group(1)), "title": m.group(2),
                         "doc_no": DOC_NO_CLEAN.sub("", m.group(3))})
            cur = None
            continue
        n = NUM_ONLY_RE.match(line)
        if n:
            cur = {"no": int(n.group(1)), "title": "", "doc_no": ""}
            rows.append(cur)
            continue
        e = TITLE_END_RE.match(line)
        if e and cur is not None:
            cur["title"] += e.group(1)
            cur["doc_no"] = DOC_NO_CLEAN.sub("", e.group(2))
            cur = None
            continue
        if cur is not None:
            cur["title"] += line
    # 过滤未完成的条目
    return [r for r in rows if r["doc_no"]]


def write_md(path: str, rows: list[dict], status: str, header: str) -> None:
    with io.open(path, "w", encoding="utf-8") as f:
        f.write("# %s（郑政〔2025〕14 号附件 · %d 件基线）\n\n" % (header, len(rows)))
        f.write("> 来源公告文号：郑政〔2025〕14 号（2025-12-15 印发）\n")
        f.write("> 数据形态：官网 PDF 文本解析生成；按宪法 V 本表 MUST 经人工复核后方可作为时效基线\n")
        f.write("> 字段：doc_no / title / 清单状态 / 来源公告文号 / 备注\n\n")
        f.write("| doc_no | title | 清单状态 | 来源公告文号 | 备注 |\n|---|---|---|---|---|\n")
        for r in rows:
            f.write("| %s | %s | %s | 郑政〔2025〕14号 | |\n"
                    % (r["doc_no"], r["title"], status))


def main():
    files = sorted(os.listdir(ATT))
    repealed = parse_pdf(os.path.join(ATT, files[1]))
    revised = parse_pdf(os.path.join(ATT, files[2]))
    write_md(os.path.join(ROOT, "data", "validity-repealed.md"), repealed,
             "失效", "失效目录")
    write_md(os.path.join(ROOT, "data", "validity-revised.md"), revised,
             "修改", "修改目录")
    print("repealed=%d revised=%d" % (len(repealed), len(revised)))
    # 完整性检查：编号连续
    for name, rows in (("repealed", repealed), ("revised", revised)):
        nums = [r["no"] for r in rows]
        gaps = [n for n in range(1, nums[-1] + 1) if n not in nums]
        print("%s: min=%d max=%d gaps=%s" % (name, nums[0], nums[-1], gaps[:5]))


if __name__ == "__main__":
    main()
