"""第四步数据采集 · 评测跑批：检索阈值标定（S3/S4）+ 19 题抽测快照。

Stage 1（无 LLM）：19 题 + 追问链检索 → top score 分布（阈值标定依据）
Stage 2（LLM 生成）：19 题完整问答 → 答案+citations 快照（用户判定正确性用）
用法：cd rag && uv run python ../scripts/eval_run.py [stage] [--threshold 0.5]
输出：data/eval-stage1.md / data/eval-stage2.md（UTF-8，中文不进控制台）
"""
import io
import os
import sys
import time

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import (  # noqa: E402
    _default_env_files, embed_http, load_env_file, rerank_http,
)

ROOT = os.path.join(os.path.dirname(__file__), "..")

QUESTIONS = [
    (1, "公积金", "租房提取公积金需要什么材料、能提多少？"),
    (2, "公积金", "离职后公积金怎么提取？"),
    (3, "公积金", "郑州公积金贷款最高额度是多少？"),
    (4, "公积金", "商转公现在还能办吗？需要什么条件？"),
    (5, "公积金", "灵活就业人员怎么缴公积金？"),
    (6, "公积金", "缴存比例是多少，可以自己选吗？"),
    (7, "公积金", "多子女家庭贷款额度有上浮吗？"),
    (8, "医保", "门诊看病医保能报销吗，比例多少？"),
    (9, "医保", "住院报销起付线和封顶线是多少？"),
    (10, "医保", "异地就医怎么备案？"),
    (11, "医保", "灵活就业人员医保怎么参保缴费？"),
    (12, "医保", "医保个人账户能给家人用吗（家庭共济）？"),
    (13, "医保", "门诊慢特病怎么申请？"),
    (14, "落户", "人才落户郑州需要什么条件？"),
    (15, "落户", "买房能落户吗，有没有面积要求？"),
    (16, "落户", "配偶/子女随迁怎么办理？"),
    (17, "落户", "集体户是什么意思，怎么落？"),
    (19, "公积金", "提取公积金影响贷款额度吗？"),  # 跨域干扰：只应召回公积金域
    (20, "高光", "郑州公积金贷款额度新旧政策对比"),  # 新旧对比/国家-郑州差异
]

FOLLOWUP = [("追问链", "公积金", "那离职后呢？")]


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
    hits = filtered_search(conn, vec, top_k=30,
                           include_historical=include_historical,
                           include_unconfirmed=True)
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
        exs = extract_excerpts(row[0], q, top_n=1) if row and row[0] else []
        out.append({
            "doc_no": h["doc_no"], "title": h["title"][:40], "status": h["status"],
            "score": round(float(h["score"]), 3),
            "clause": exs[0]["clause"] if exs else None,
            "excerpt": (exs[0]["text"] or "")[:80] if exs else "",
        })
    return out


def stage1(conn, threshold: float) -> None:
    """检索标定：全部题目 top score 分布（S3 阈值边际 / S4 漂移基线）。"""
    lines = ["# 检索标定（S3/S4）· 真实 100 份数据基线\n",
             "> 阈值现状 %s；若 top-1 低于阈值 → 该题走 disclaimer 兜底（应召回而未召回）\n\n"
             % threshold,
             "| # | 域 | 问题 | top1 | top1文号 | top1状态 | 命中正确文号? | 备注 |\n",
             "|---|---|---|---|---|---|---|---|\n"]
    scores = []
    for n, dom, q in QUESTIONS:
        hits = retrieve_only(conn, q, dom)
        top = hits[0] if hits else None
        scores.append(top["score"] if top else 0)
        lines.append("| %d | %s | %s | %s | %s | %s | | |\n" % (
            n, dom, q,
            ("%.3f" % top["score"]) if top else "-",
            (top["doc_no"] if top else "-"),
            (top["status"] if top else "-")))
    lines.append("\n## 分数分布\n")
    lines.append("| 题目 | top1 score |\n|---|---|\n")
    for (n, dom, q), s in zip(QUESTIONS, scores):
        lines.append("| %d %s | %.3f |\n" % (n, q[:20], s))
    lo = min(scores)
    lines.append("\n最低 top1 = %.3f；最高 top1 = %.3f\n" % (lo, max(scores)))
    lines.append("标定建议：阈值应低于全部正确召回题的 top1（当前 %s）\n" % threshold)
    with io.open(os.path.join(ROOT, "data", "eval-stage1.md"), "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("stage1 done: %d questions, min_top1=%.3f max_top1=%.3f"
          % (len(QUESTIONS), lo, max(scores)))


def stage2(conn, threshold: float) -> None:
    """19 题完整问答快照（检索 + LLM 生成；调用 rag /retrieve 与 backend /qa 同构逻辑）。

    LLM 生成走 QA_LLM_PRIMARY 系 env（002 契约同构：buildUserContent + citations）。
    """
    from rag.serve import rerank_cached

    lines = ["# 19 题抽测快照（答案正确性由人工判定）\n",
             "> 阈值 %s；每题为：检索命中 + 答案全文 + citations\n\n" % threshold]
    for n, dom, q in QUESTIONS:
        hits = retrieve_only(conn, q, dom)
        top_score = hits[0]["score"] if hits else 0
        if top_score < threshold:
            lines.append("## %d. %s\n\n- 检索 top1=%.3f < 阈值 → disclaimer 兜底\n\n"
                         % (n, q, top_score))
            continue
        # 生成（002 同构 buildUserContent）
        answer = llm_generate(q, hits)
        refs = "\n".join("[%d] %s《%s》 %s" % (
            i + 1, h["doc_no"], h["title"], h["status"]) for i, h in enumerate(hits[:5]))
        lines.append("## %d. %s（%s）\n\n" % (n, q, dom))
        lines.append("**检索命中（top5）**：\n\n%s\n\n" % refs)
        lines.append("**答案**：\n\n%s\n\n" % answer)
        lines.append("---\n\n")
    with io.open(os.path.join(ROOT, "data", "eval-stage2.md"), "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("stage2 done: %d questions (threshold=%.2f)" % (len(QUESTIONS), threshold))


def llm_generate(q: str, hits: list[dict]) -> str:
    """002 同构生成（QA_LLM_PRIMARY 主/备）：OpenAI 兼容 chat/completions 非流式。"""
    import json
    import urllib.request

    refs = "\n".join("[%d] %s《%s》 %s %s" % (
        i + 1, h["doc_no"], h["title"], h["clause"] or "", h["excerpt"] or "")
        for i, h in enumerate(hits[:5]))
    system = ("你是郑州政策问答助手。回答必须：1. 结论先行、分点陈述；"
              "2. 每条关键断言带引用标记 [n]（n 为参考文件编号）；"
              "3. 金额/比例/额度数据必须来自原文并带引用，不得推算；"
              "4. 信息不足时明示不确定并引导官方渠道；"
              "5. 同一问题同时存在国家版与郑州版政策时，优先引用郑州版并注明层级差异。")
    user = "【问题】%s\n【参考政策文件】\n%s\n【要求】结论先行、分点陈述；每条关键断言必须带引用标记 [n]。" % (q, refs)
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
    return "（生成失败：主备通道均不可用）"


def main():
    stage = sys.argv[1] if len(sys.argv) > 1 else "1"
    threshold = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
    conn = connect()
    try:
        if stage == "1":
            stage1(conn, threshold)
        else:
            stage2(conn, threshold)
    finally:
        conn.close()


if __name__ == "__main__":
    main()
