"""数字断言中文变体补查 + 关键文件完整性抽查（只读 DB）

用法：cd rag && uv run python ../scripts/eval_assert_check2.py
输出：data/eval-assert-report2.md（UTF-8，中文不进控制台）
"""
import io
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "data", "eval-assert-report2.md")

# (题号, 待查数字, 中文变体列表, 目标doc_no, 标题关键词)
CHECKS = [
    (3, "120万元", ["一百二十万"], "郑公积金〔2026〕22号", "优化住房公积金贷款"),
    (3, "80万元", ["八十万"], "郑公积金〔2026〕22号", "优化住房公积金贷款"),
    (5, "24%", ["二十四"], "无文号-灵活就业缴存管理办法", "灵活就业人员住房公积金缴存使用管理办法"),
    (5, "17606", ["一万七千六百"], "郑公积金〔2026〕18号", "缴存基数"),
    (7, "20%", ["二十"], "郑公积金〔2023〕45号", "多子女"),
    (23, "70周岁", ["七十"], "郑公积金〔2026〕7号", "年龄上限"),
    (24, "30%", ["三十"], "郑公积金〔2023〕45号", "多子女"),
    (25, "15万元", ["十五万"], "郑公积金〔2026〕26号", "装修"),
    (27, "30%", ["三十"], "郑公积金〔2020〕29号", "加装电梯"),
    (34, "100万元", ["一百万"], "郑公积金〔2026〕22号", "优化住房公积金贷款"),
    (34, "20倍", ["二十倍"], "郑公积金〔2023〕29号", "贷款有关事项"),
    (39, "60元", ["六十"], "MB1679166/2026-00015", "医疗保障政策指南"),
    (41, "5.5%", ["五点五"], "郑医保〔2023〕4号", "阶段性降低"),
    (42, "1500元", ["一千五百"], "国医保电〔2022〕4号", "有关待遇"),
    (43, "3万元", ["三万"], "豫医保办〔2024〕91号", "恶性肿瘤"),
    (43, "300元", ["三百"], "豫医保办〔2024〕91号", "恶性肿瘤"),
    (53, "95元", ["九十五"], "郑政办〔2022〕47号", "门诊共济"),
    (57, "10万元", ["十万"], "郑政办〔2020〕24号", "青年人才首次购房补贴"),
    (68, "3000元", ["三千"], "郑政办〔2022〕47号", "门诊共济"),
    (68, "90元", ["九十"], "豫医保办〔2023〕77号", "待遇有关规定"),
    (68, "1200元", ["一千二百"], "郑政通〔2024〕3号", "住院报销办法"),
    (4, "80万元", ["八十万"], "郑公积金〔2024〕15号", "商业银行个人住房贷款转住房公积金"),
    (52, "85元", ["八十五"], "豫医保〔2022〕5号", "城乡居民基本医疗保障"),
    (7, "10万元", ["十万"], "郑公积金〔2023〕45号", "多子女"),
    (24, "40万元", ["四十万"], "郑公积金〔2023〕45号", "多子女"),
    (34, "60万元", ["六十万"], "郑公积金〔2026〕22号", "优化住房公积金贷款"),
    (34, "40万元", ["四十万"], "郑公积金〔2026〕22号", "优化住房公积金贷款"),
    (41, "6.5%", ["六点五"], "郑医保〔2023〕4号", "阶段性降低"),
    (22, "100万元", ["一百万"], "郑公积金〔2024〕29号", "缴存和贷款"),
    (22, "80万元", ["八十万"], "郑公积金〔2024〕29号", "缴存和贷款"),
]

# (名称, doc_no, 标题关键词) 完整性抽查：输出 content_md 字符数
INTEGRITY = [
    ("郑政通〔2024〕3号 住院报销办法", "郑政通〔2024〕3号", "住院报销办法"),
    ("郑政〔2025〕14号 提取管理办法", "郑政〔2025〕14号", "提取管理办法"),
    ("郑公积金〔2026〕22号 优化贷款", "郑公积金〔2026〕22号", "优化住房公积金贷款"),
]


def main():
    for f in _default_env_files():
        load_env_file(f)
    conn = psycopg.connect(
        host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
        user=os.environ.get("POSTGRES_USER", "postgres"),
        password=os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw"),
        dbname=os.environ.get("POSTGRES_DB", "postgres"),
        autocommit=True,
    )

    def fetch(doc_no, keyword):
        rows = conn.execute(
            "SELECT content_md FROM policies WHERE doc_no=%s AND title LIKE %s "
            "ORDER BY length(content_md) DESC LIMIT 1",
            (doc_no, "%" + keyword + "%")).fetchall()
        return rows[0] if rows else None

    lines = ["# 数字断言中文变体补查\n",
             "> 阿拉伯数字在原文未出现时，查中文变体是否出现\n\n",
             "| 题号 | 待查数字 | 阿拉伯出现 | 中文变体出现 | 目标文件 |\n|---|---|---|---|---|\n"]
    for n, num, variants, doc_no, prefix in CHECKS:
        row = fetch(doc_no, prefix)
        if not row or not row[0]:
            lines.append("| %d | %s | 文件未找到 | - | %s |\n" % (n, num, doc_no))
            continue
        txt = row[0]
        arab = "YES" if num in txt else "-"
        zh = "; ".join("%s:%s" % (v, "YES" if v in txt else "-") for v in variants)
        lines.append("| %d | %s | %s | %s | %s |\n" % (n, num, arab, zh, doc_no))
    lines.append("\n## 文件完整性抽查\n\n")
    lines.append("| 文件 | content_md 字符数 | 开头50字 |\n|---|---|---|\n")
    for name, doc_no, prefix in INTEGRITY:
        row = fetch(doc_no, prefix)
        if not row or not row[0]:
            lines.append("| %s | 未找到 | - |\n" % name)
            continue
        txt = row[0]
        lines.append("| %s | %d | %s |\n" % (name, len(txt), txt[:50].replace("\n", " ")))
    conn.close()
    with io.open(OUT, "w", encoding="utf-8") as f:
        f.writelines(lines)
    print("assert report2 done: %d checks, %d integrity" % (len(CHECKS), len(INTEGRITY)))


if __name__ == "__main__":
    main()
