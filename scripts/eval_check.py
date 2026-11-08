"""19 题判定辅助：答案关键数据断言 vs 本地引用文件原文 对照表生成。

对每题定义 (文号, 关键词列表)，从 data/raw 本地 content.txt 与库中正文
提取含关键词的原文句子，写入 data/eval-check.md 供人工判定。
用法：cd rag && uv run python ../scripts/eval_check.py
"""
import io
import json
import os
import re
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
ROOT = os.path.join(os.path.dirname(__file__), "..")

# (题号, 判定要点, [(文号, 原文关键词)...])
CHECKS = [
    (1, "租房提取额度 1500/3000 元、每年一次（答案引 [2][5]）", [
        ("郑公积金〔2023〕53号", ["租房", "1500"]),
        ("郑公积金〔2026〕6号", ["免证办", "材料"]),
    ]),
    (2, "离职提取「封存满6个月」——答案自认无引用，需裁定", [
        ("郑公积金〔2026〕6号", ["封存", "离职"]),
    ]),
    (3, "贷款最高额度 120 万/80 万（答案引 [2]=22号）", [
        ("郑公积金〔2026〕22号", ["额度", "120", "80"]),
    ]),
    (4, "商转公：6个月缴存/还款12期/60万80万/30年（引 [2]=15号）", [
        ("郑公积金〔2024〕15号", ["6", "12", "60", "80", "30"]),
        ("郑公积金〔2025〕9号", ["一证"]),
    ]),
    (5, "「灵活就业不能个人缴存」——本地存在管理办法未入库，疑答错", [
        ("郑公积金〔2026〕18号", ["灵活就业", "缴存基数"]),
    ]),
    (6, "缴存比例 5%-12%（答案引 [4]=国务院条例）", [
        ("国务院令第350号", ["百分之五", "缴存比例", "12"]),
    ]),
    (7, "多子女家庭额度上浮 20%（答案引 [1]=45号）", [
        ("郑公积金〔2023〕45号", ["多子女", "上浮", "20"]),
    ]),
    (8, "门诊起付 30/20 元、55/65/75%、限额 1800/2300（引 [4]=47号）", [
        ("郑政办〔2022〕47号", ["起付", "30", "1800", "2300", "55"]),
    ]),
    (9, "住院起付线——诚实拒答，按宪法 VI 判对，无需核对", []),
    (10, "异地就医备案：国家平台/两类/12个月（引 [1]=医保发22号）", [
        ("医保发〔2022〕22号", ["备案", "12", "长期", "临时"]),
    ]),
    (11, "灵活就业医保——信息不足拒答方向对，无需数据核对", []),
    (12, "家庭共济：2022-07-01 起、配偶父母子女（引 [1]=47号）", [
        ("郑政办〔2022〕47号", ["共济", "配偶", "2022年7月", "个人账户"]),
    ]),
    (16, "随迁「结婚满两年」——答案自认无引用，需裁定", []),
    (19, "「账户余额倍数 10-20 倍」（引 [5]=53号）——重点核对", [
        ("郑公积金〔2023〕53号", ["倍数", "余额", "10", "20"]),
    ]),
]
# 阈值兜底题：13/14/15/17/20（阈值裁决后重跑，不在此判定）


def find_local(doc_no: str) -> str | None:
    """本地 data/raw 找文号对应 content.txt 全文。"""
    for root, dirs, files in os.walk(os.path.join(ROOT, "data", "raw")):
        for f in files:
            if f == "meta.json":
                p = os.path.join(root, f)
                try:
                    m = json.load(io.open(p, encoding="utf-8"))
                except Exception:
                    continue
                if m.get("doc_no") == doc_no:
                    c = os.path.join(root, "article.content.txt")
                    if os.path.exists(c):
                        return io.open(c, encoding="utf-8").read()
                    return None
    return None


def find_db(doc_no: str, conn) -> str | None:
    row = conn.execute(
        "SELECT content_md FROM policies WHERE doc_no = %s", (doc_no,)).fetchone()
    return row[0] if row else None


def sentences(text: str, kws: list[str]) -> list[str]:
    """含任一关键词的句子（按。；\n 断句，去重限长）。"""
    out = []
    seen = set()
    for sent in re.split(r"[。；\n]", text):
        s = sent.strip()
        if not s or len(s) < 6:
            continue
        if any(kw in s for kw in kws):
            key = s[:30]
            if key not in seen:
                seen.add(key)
                out.append(s[:150])
    return out[:4]


def main():
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname="postgres", autocommit=True)
    lines = ["# 19 题判定对照表：答案关键断言 vs 本地引用文件原文\n\n",
             "> 判定方式：左列断言在右列原文中找得到、数字一致 → 该断言判对；\n",
             "> 找得到但数字不符 / 找不到 → 判错；答案已自认无引用的 → 标裁定。\n\n"]
    for n, note, refs in CHECKS:
        lines.append("## 题 %d · %s\n\n" % (n, note))
        if not refs:
            lines.append("（无数据断言需核对）\n\n")
            continue
        for doc_no, kws in refs:
            text = find_local(doc_no) or find_db(doc_no, conn)
            lines.append("**%s 原文（本地）**：\n\n" % doc_no)
            if not text:
                lines.append("⚠️ 本地无此文（需网上核对或数据补采）\n\n")
                continue
            ss = sentences(text, kws)
            if not ss:
                lines.append("⚠️ 原文中未找到相关关键词（断言疑似无依据）\n\n")
                continue
            for s in ss:
                lines.append("- %s\n" % s)
            lines.append("\n")
    with io.open(os.path.join(ROOT, "data", "eval-check.md"), "w", encoding="utf-8") as f:
        f.writelines(lines)
    conn.close()
    print("written: data/eval-check.md (%d 题)" % len(CHECKS))


if __name__ == "__main__":
    main()
