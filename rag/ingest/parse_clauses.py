"""条款级切分：正则匹配"第X章/第X条"，一条 = 一个 chunk；条内（一）（二）不拆；
表格整表保留（不按行拆）；无条款结构的文件按段落聚合（目标 512-800 字）。

chunk 结构：{"clause_no": str|None, "chapter": str|None, "text": str}
"""
import re

CLAUSE_RE = re.compile(r"^第[一二三四五六七八九十百千零〇\d]+条")
CHAPTER_RE = re.compile(r"^第[一二三四五六七八九十百千零〇\d]+章")

MAX_FALLBACK_CHARS = 700  # 超过则 flush，保证每段 ≤800


def parse_clauses(text: str) -> list[dict]:
    """条款级切分。无条款结构时走段落长度兜底。"""
    lines = text.splitlines()
    if not any(CLAUSE_RE.match(l.strip()) for l in lines):
        return _fallback_split(text)

    chunks = []
    pending_chapter = None
    cur = {"clause_no": None, "chapter": None, "buf": []}

    def flush():
        body = "\n".join(cur["buf"]).strip()
        if body:
            chunks.append({"clause_no": cur["clause_no"], "chapter": cur["chapter"],
                           "text": body})

    for line in lines:
        s = line.strip()
        m = CLAUSE_RE.match(s)
        if m:
            flush()
            cur = {"clause_no": s[: m.end()], "chapter": pending_chapter, "buf": [line]}
            continue
        if CHAPTER_RE.match(s):
            pending_chapter = s  # 章标题作为后续条款元数据，不单独成 chunk
            continue
        cur["buf"].append(line)
    flush()
    return chunks


def _fallback_split(text: str) -> list[dict]:
    """无条款结构：按段落聚合，单段不超过 800 字（目标 512-800）。
    超长段落（无空行分隔）按句号二次切分。"""
    paras = [p for p in text.split("\n\n") if p.strip()]
    units = []
    for p in paras:
        if len(p) <= MAX_FALLBACK_CHARS:
            units.append(p)
        else:
            # 按句号切分，保证每个 unit ≤800 字
            buf = ""
            for sent in p.replace("。", "。\n").split("\n"):
                if len(buf) + len(sent) > MAX_FALLBACK_CHARS and buf:
                    units.append(buf)
                    buf = ""
                buf += sent
            if buf:
                units.append(buf)
    chunks, buf, size = [], [], 0
    for u in units:
        if buf and size + len(u) > MAX_FALLBACK_CHARS:
            chunks.append({"clause_no": None, "chapter": None,
                           "text": "\n\n".join(buf).strip()})
            buf, size = [], 0
        buf.append(u)
        size += len(u)
    if buf:
        chunks.append({"clause_no": None, "chapter": None,
                       "text": "\n\n".join(buf).strip()})
    return chunks
