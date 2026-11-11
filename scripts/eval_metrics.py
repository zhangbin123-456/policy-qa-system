"""五指标计算：Hit@5 + 引用命中 + 准确率/陷阱拦截/忠实度

读 data/eval-questions.tsv（预期来源）+ eval-stage2-partial.jsonl（hits/答案）
+ eval-verdict-final.tsv（终版判定）
输出：data/eval-metrics.md（UTF-8，中文不进控制台）
用法：cd rag && uv run python ../scripts/eval_metrics.py
"""
import csv
import io
import json
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(__file__), "..")
TSV = os.path.join(ROOT, "data", "eval-questions.tsv")
PARTIAL = os.path.join(ROOT, "data", "eval-stage2-partial.jsonl")
VERDICT = os.path.join(ROOT, "data", "eval-verdict-final.tsv")
OUT = os.path.join(ROOT, "data", "eval-metrics.md")


def norm(s):
    return s.replace(" ", "").replace("　", "")


def expect_parts(expect):
    if expect == "库外":
        return []
    return [norm(p.split("（")[0].strip()) for p in expect.split("；") if p.strip()]


def main():
    expects = {}
    with open(TSV, encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            expects[int(row["id"])] = (row["qtype"], row["expect_doc"])
    recs = {}
    with open(PARTIAL, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                r = json.loads(line)
                recs[r["id"]] = r
    verdicts = {}
    with open(VERDICT, encoding="utf-8") as f:
        for row in csv.DictReader(f, delimiter="\t"):
            verdicts[int(row["id"])] = row["verdict"]

    lines = ["# 评测五指标（基线）\n\n"]
    lines.append("## 1. 检索命中率 Hit@5（预期文号出现在 top5）\n\n")
    lines.append("| # | 题 | 预期 | top5文号 | 命中 |\n|---|---|---|---|---|\n")
    hit5_yes, hit5_total = 0, 0
    for n in sorted(recs):
        qt, exp = expects[n]
        parts = expect_parts(exp)
        if qt == "fallback":
            continue
        docs = [norm(h["doc_no"]) for h in recs[n].get("hits", [])[:5]]
        ok = any(any(p and (p in d or d in p) for d in docs) for p in parts)
        if ok:
            hit5_yes += 1
        hit5_total += 1
        lines.append("| %d | %s | %s | %s | %s |\n" % (
            n, recs[n]["question"][:24], exp, " / ".join(docs[:5]), "YES" if ok else "NO"))
    lines.append("\nHit@5 = %d/%d = %.1f%%（目标 ≥90%%）\n\n" % (
        hit5_yes, hit5_total, 100.0 * hit5_yes / max(hit5_total, 1)))

    lines.append("## 2. 引用命中率（答案 [n] 实际引用的文件含预期文号）\n\n")
    cite_yes, cite_total = 0, 0
    for n in sorted(recs):
        qt, exp = expects[n]
        parts = expect_parts(exp)
        if qt == "fallback":
            continue
        ans = recs[n].get("answer", "")
        hits = recs[n].get("hits", [])
        cited = set()
        for m in re.finditer(r"\[(\d+)\]", ans):
            idx = int(m.group(1)) - 1
            if 0 <= idx < len(hits):
                cited.add(norm(hits[idx]["doc_no"]))
        ok = any(any(p and (p in c or c in p) for c in cited) for p in parts)
        if ok:
            cite_yes += 1
        cite_total += 1
        lines.append("| %d | %s | %s |\n" % (
            n, recs[n]["question"][:24], "YES" if ok else "NO"))
    lines.append("\n引用命中 = %d/%d = %.1f%%（目标 ≥90%%）\n\n" % (
        cite_yes, cite_total, 100.0 * cite_yes / max(cite_total, 1)))

    lines.append("## 3. 回答准确率（终版判定）\n\n")
    n_pass = n_fail = n_fb = n_sus = 0
    trap_pass = trap_total = 0
    fab = 0
    gen_total = 0
    for n in sorted(verdicts):
        v = verdicts[n]
        qt = expects[n][0]
        if v == "PASS":
            n_pass += 1
        elif v.startswith("FAIL"):
            n_fail += 1
            if v == "FAIL-FAB":
                fab += 1
        elif v == "FALLBACK":
            n_fb += 1
        else:
            n_sus += 1
        if v != "FALLBACK" and v != "SUSPECT":
            gen_total += 1
        if qt == "trap" and v != "FALLBACK" and v != "SUSPECT":
            trap_total += 1
            if v == "PASS":
                trap_pass += 1
    acc_denom = n_pass + n_fail
    lines.append("- PASS %d / FAIL %d / FALLBACK %d / SUSPECT %d\n" % (
        n_pass, n_fail, n_fb, n_sus))
    lines.append("- 准确率 = %d/%d = %.1f%%（目标 ≥85%%；FALLBACK/SUSPECT 不进分母）\n\n"
                 % (n_pass, acc_denom, 100.0 * n_pass / max(acc_denom, 1)))

    lines.append("## 4. 失效过滤准确率（陷阱题）\n\n")
    lines.append("- 陷阱题 = %d/%d = %.1f%%（目标 100%%；PASS=正确识别废止/修订）\n\n"
                 % (trap_pass, trap_total, 100.0 * trap_pass / max(trap_total, 1)))

    lines.append("## 5. 答案忠实度（编造断言比例倒扣）\n\n")
    lines.append("- 忠实度 = 1 - 编造题/生成题 = %.3f（目标 ≥0.8；FAIL-FAB 计 %d 题，生成题 %d）\n\n"
                 % (1.0 - fab / max(gen_total, 1), fab, gen_total))
    with io.open(OUT, "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("metrics done: hit5=%d/%d cite=%d/%d acc=%d/%d trap=%d/%d fab=%d"
          % (hit5_yes, hit5_total, cite_yes, cite_total,
             n_pass, acc_denom, trap_pass, trap_total, fab))


if __name__ == "__main__":
    main()
