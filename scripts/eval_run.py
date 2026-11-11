"""评测跑批：从 data/eval-questions.tsv 读全量题。

Stage 1（无 LLM）：全量题检索 → top score 分布 + 预期文号自动判定
Stage 2（LLM 生成）：全量题完整问答 → 答案+citations 快照（断点续跑，中断后重跑只补缺）
用法：cd rag && uv run python ../scripts/eval_run.py [stage] [--threshold 0.5]
输出：data/eval-stage1.md / data/eval-stage2-partial.jsonl + data/eval-stage2.md（UTF-8，中文不进控制台）
"""
import csv
import io
import json
import os
import re
import sys
import time

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import (  # noqa: E402
    _default_env_files, embed_http, load_env_file, rerank_http,
)

ROOT = os.path.join(os.path.dirname(__file__), "..")
TSV = os.path.join(ROOT, "data", "eval-questions.tsv")
PARTIAL = os.path.join(ROOT, "data", "eval-stage2-partial.jsonl")


def load_questions():
    """读 TSV → [(id:int, domain, qtype, question, expect_doc)]。"""
    out = []
    with open(TSV, encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            out.append((int(row["id"]), row["domain"], row["qtype"],
                        row["question"], row.get("expect_doc", "")))
    return out


def connect():
    for f in _default_env_files():
        load_env_file(f)
    return psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname=os.environ.get("POSTGRES_DB", "postgres"), autocommit=True)


def retrieve_only(conn, q: str, domain: str, top_k: int = 8) -> list[dict]:
    """仅检索（无 LLM）：返回 hits 快照（doc_no/title/status/score/excerpt 头）。"""
    from rag.retrieve.filtered_search import filtered_search
    from rag.retrieve.historical_intent import detect_historical_intent
    from rag.retrieve.hybrid_rerank import hybrid_rerank
    from rag.retrieve.excerpt import extract_excerpts

    include_historical = detect_historical_intent(q)
    vec = embed_http(q)
    hints = []
    for m in re.finditer(r"(\d{4})\s*年\s*(\d+)\s*号", q):
        rows = conn.execute(
            "SELECT doc_no FROM policies WHERE doc_no LIKE %s LIMIT 5",
            ("%〔" + m.group(1) + "〕" + m.group(2) + "号",)).fetchall()
        hints.extend(r[0] for r in rows)
    hits = filtered_search(conn, vec, top_k=30,
                           include_historical=include_historical,
                           include_unconfirmed=True,
                           hint_doc_nos=hints or None)
    if domain:
        ids = [h["id"] for h in hits]
        if ids:
            rows = conn.execute(
                "SELECT id, domain FROM policies WHERE id = ANY(%s)", (ids,)).fetchall()
            dmap = {r[0]: r[1] for r in rows}
            hits = [h for h in hits if dmap.get(h["id"]) == domain]
    top = hybrid_rerank(q, hits, top_k=top_k, rerank_fn=None)
    out = []
    for h in top:
        row = conn.execute(
            "SELECT content_md FROM policies WHERE id = %s", (h["id"],)).fetchone()
        exs = extract_excerpts(row[0], q, top_n=5) if row and row[0] else []
        out.append({
            "doc_no": h["doc_no"], "title": h["title"][:40], "status": h["status"],
            "score": round(float(h["score"]), 3),
            "clause": next((e["clause"] for e in exs if e["clause"]),
                           exs[0]["clause"] if exs else None),
            "excerpt": " ".join((e["text"] or "")[:200] for e in exs) if exs else "",
            "replacement": h.get("replacement"),
        })
    return out


def judge_hit(top_doc: str, expect: str) -> str:
    """自动判定 top1 文号是否命中预期来源（子串互含；括号注释剥离）。"""
    if expect == "库外":
        return "库外（预期兜底）"
    if not expect:
        return ""
    parts = [p.split("（")[0].strip() for p in expect.split("；") if p.strip()]
    if any(p and (p in top_doc or top_doc in p) for p in parts):
        return "YES"
    return "NO"


def stage1(conn, threshold: float) -> None:
    """检索标定：全部题目 top score 分布（S3 阈值边际 / S4 漂移基线）。"""
    qs = load_questions()
    lines = ["# 检索标定（S3/S4）· 全量题基线\n",
             "> 阈值现状 %s；若 top-1 低于阈值 → 该题走 disclaimer 兜底（应召回而未召回）\n\n"
             % threshold,
             "| # | 域 | 题型 | 问题 | top1 | top1文号 | top1状态 | 命中预期? | 预期来源 |\n",
             "|---|---|---|---|---|---|---|---|---|\n"]
    scores = []
    for n, dom, qt, q, exp in qs:
        print(f"Processing {n}...", flush=True)
        hits = retrieve_only(conn, q, dom)
        top = hits[0] if hits else None
        scores.append(top["score"] if top else 0.0)
        lines.append("| %d | %s | %s | %s | %s | %s | %s | %s | %s |\n" % (
            n, dom, qt, q,
            ("%.3f" % top["score"]) if top else "-",
            top["doc_no"] if top else "-",
            top["status"] if top else "-",
            judge_hit(top["doc_no"] if top else "-", exp),
            exp or ""))
    lines.append("\n## 分数分布\n")
    lines.append("| 题目 | top1 score |\n|---|---|\n")
    for (n, dom, qt, q, exp), s in zip(qs, scores):
        lines.append("| %d %s | %.3f |\n" % (n, q[:20], s))
    lo = min(scores)
    lines.append("\n最低 top1 = %.3f；最高 top1 = %.3f\n" % (lo, max(scores)))
    lines.append("标定建议：阈值应低于全部正确召回题的 top1（当前 %s）\n" % threshold)
    with io.open(os.path.join(ROOT, "data", "eval-stage1.md"), "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("stage1 done: %d questions, min_top1=%.3f max_top1=%.3f"
          % (len(qs), lo, max(scores)))


def llm_generate(q: str, hits: list[dict]):
    """与生产 qa-service.buildUserContent 同构生成（2026-11-11 对齐）。

    主备均失败返回 None（stage2 不写盘，下次重跑补做）。
    """
    import urllib.request

    ref_parts = []
    for i, h in enumerate(hits[:5]):
        parts = ["[%d] %s《%s》" % (i + 1, h["doc_no"], h["title"])]
        expired = h["status"] in ("已废止", "已修订")
        if expired:
            label = "已被替代" if h["status"] == "已修订" else "已废止"
            parts.append("时效状态：%s，现已失效（仅可用于告知失效/被替代，"
                         "不得作为现行政策依据）" % label)
            if h.get("replacement"):
                r = h["replacement"]
                parts.append("现行版本：%s《%s》" % (r["doc_no"], r["title"]))
        else:
            if h.get("clause"):
                parts.append(h["clause"])
            if h.get("excerpt"):
                parts.append("原文：%s" % h["excerpt"])
            if h["status"] != "现行有效":
                parts.append("时效状态：%s" % h["status"])
        ref_parts.append(" ".join(parts))
    refs = "\n".join(ref_parts)
    now = time.strftime("%Y-%m-%d")
    system = ("你是郑州政策问答助手。回答必须：1. 结论先行、分点陈述；"
              "2. 每条关键断言带引用标记 [n]（n 为参考文件编号）；"
              "3. 金额/比例/额度数据必须来自原文并带引用，不得推算；"
              "4. 信息不足时明示不确定并引导官方渠道；"
              "5. 同一问题同时存在国家版与郑州版政策时，优先引用郑州版并注明层级差异；"
              "6. 参考文件标注\"已废止/已被替代\"时，必须先声明其失效状态，"
              "不得将其作为现行政策依据；引用原文未给出具体数值时，"
              "禁止在答案中给出任何金额/比例/时限数字；"
              "7. 每个数字必须来自你实际标注 [n] 引用的文件原文，"
              "若数字出自其他文件则必须改引该文件的编号。")
    user = ("【今天日期】%s（判断年度政策是否已生效时以该日期为准）\n"
            "【问题】%s\n【参考政策文件】\n%s\n"
            "【要求】结论先行、分点陈述；每条关键断言必须带引用标记 [n]（n 为文件编号）；"
            "金额/比例/额度数据必须来自原文并带引用，不得推算；"
            "每个数字必须来自你实际标注 [n] 引用的文件原文，若数字出自其他文件则改引该文件；"
            "引用文件标注\"已废止\"或\"已被替代\"的，必须先声明该文件已失效或已被替代，"
            "不得作为现行政策依据；引用原文未给出具体数值时，禁止给出金额/比例/时限数字。"
            % (now, q, refs))
    for env_name in ("LLM_PRIMARY", "LLM_BACKUP"):
        spec = os.environ.get(env_name, "")
        if not spec:
            continue
        account, model, base_url = spec.split(":", 2)
        api_key = os.environ.get({
            "dashscope": "DASHSCOPE_API_KEY",
            "siliconflow": "SILICONFLOW_API_KEY",
        }.get(account, ""), "")
        if not api_key:
            continue
        req = urllib.request.Request(
            base_url + "/chat/completions",
            data=json.dumps({"model": model, "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user}]}).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": "Bearer " + api_key})
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read())
            return data["choices"][0]["message"]["content"]
        except Exception:
            continue
    return None


def stage2(conn, threshold: float) -> None:
    """全量题完整问答快照（检索 + LLM 生成；断点续跑：partial jsonl 已完成的跳过）。"""
    done = {}
    if os.path.exists(PARTIAL):
        with open(PARTIAL, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                    done[rec["id"]] = rec
                except ValueError:
                    continue
    qs = load_questions()
    generated = 0
    for n, dom, qt, q, exp in qs:
        print(f"Processing {n}...", flush=True)
        if n in done:
            continue
        hits = retrieve_only(conn, q, dom)
        top_score = hits[0]["score"] if hits else 0.0
        rec = {"id": n, "domain": dom, "qtype": qt, "question": q,
               "expect_doc": exp, "top_score": round(top_score, 3),
               "top1_doc": hits[0]["doc_no"] if hits else "",
               "hits": hits[:5]}
        if top_score < threshold:
            rec["disclaimer"] = True
            rec["answer"] = ""
        else:
            rec["disclaimer"] = False
            ans = llm_generate(q, hits)
            if ans is None:
                print("gen fail id=%d (retry on next run)" % n)
                time.sleep(0.5)
                continue
            rec["answer"] = ans
            generated += 1
        with open(PARTIAL, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        done[n] = rec
        time.sleep(0.3)
    write_md(sorted(done.values(), key=lambda r: r["id"]))
    print("stage2 done: %d generated this run, %d total in cache"
          % (generated, len(done)))


def write_md(recs: list[dict]) -> None:
    lines = ["# 全量题抽测快照（答案正确性由人工判定）\n",
             "> 每题为：题型 + 预期来源 + 检索命中 + 答案全文 + citations\n\n"]
    for r in recs:
        lines.append("## %d. %s（%s/%s）\n\n"
                     % (r["id"], r["question"], r["domain"], r["qtype"]))
        lines.append("预期来源：%s\n\n" % (r.get("expect_doc") or "-"))
        if r.get("disclaimer"):
            lines.append("- 检索 top1=%.3f < 阈值 → disclaimer 兜底\n\n" % r["top_score"])
        else:
            refs = "\n".join("[%d] %s《%s》 %s" % (
                i + 1, h["doc_no"], h["title"], h["status"])
                for i, h in enumerate(r.get("hits", [])[:5]))
            lines.append("**检索命中（top5）**：\n\n%s\n\n" % refs)
            lines.append("**答案**：\n\n%s\n\n" % r.get("answer", ""))
        lines.append("---\n\n")
    with io.open(os.path.join(ROOT, "data", "eval-stage2.md"), "w", encoding="utf-8") as f:
        f.writelines(lines)


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else "1"
    threshold = float(sys.argv[2]) if len(sys.argv) > 2 else 0.43  # 与生产 DEFAULT_THRESHOLD 一致
    conn = connect()
    try:
        if stage in ("1", "stage1"):
            print("Stage 1: 检索标定（S3/S4）")
            stage1(conn, threshold)
        else:
            print("Stage 2: 全量题完整问答快照")
            stage2(conn, threshold)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
