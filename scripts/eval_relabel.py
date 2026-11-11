"""重录截断政策：data/relabel/NN.md 全文 → UPDATE content_md + 重算 embedding

首跑自动从 DB 生成 data/relabel/manifest.tsv（含 source_url 供人工收集原文）；
按清单编号放置 data/relabel/01.md 02.md ...（UTF-8 全文）后再跑本脚本执行更新。
用法：cd rag && uv run python ../scripts/eval_relabel.py
"""
import csv
import hashlib
import io
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")
RELABEL = os.path.join(ROOT, "data", "relabel")
MANIFEST = os.path.join(RELABEL, "manifest.tsv")

# (doc_no, title_key, 优先级)
TARGETS = [
    ("郑政〔2025〕14号", "提取管理办法", "P0"),
    ("郑政通〔2024〕3号", "住院报销办法", "P0"),
    ("郑公积金〔2023〕29号", "贷款有关事项", "P0"),
    ("郑公积金〔2026〕22号", "优化住房公积金贷款", "P0"),
    ("郑公积金〔2026〕7号", "年龄上限", "P0"),
    ("郑公积金〔2023〕45号", "多子女家庭", "P0"),
    ("郑公积金〔2023〕53号", "提取和贷款", "P0"),
    ("郑公积金〔2024〕29号", "缴存和贷款", "P0"),
    ("郑公积金〔2023〕37号", "套数认定", "P0"),
    ("郑政办文〔2000〕152号", "暂行规定实施细则", "P0"),
    ("郑医保〔2023〕4号", "阶段性降低", "P0"),
    ("郑政办〔2017〕127号", "人才落户", "P1"),
    ("郑政办〔2008〕45号", "转诊急诊外地就医", "P1"),
    ("郑政办〔2008〕53号", "医疗保险待遇", "P1"),
    ("郑政〔2002〕15号", "住房公积金管理", "P1"),
    ("郑政文〔2013〕220号", "居住证管理暂行办法", "P1"),
    ("郑政办〔2011〕69号", "住房公积金归集", "P1"),
    ("郑政办文〔2010〕26号", "城镇职工基本医疗保险有关政策", "P1"),
    ("郑公积金〔2026〕18号", "缴存基数", "P0"),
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
    os.makedirs(RELABEL, exist_ok=True)
    if not os.path.exists(MANIFEST):
        with io.open(MANIFEST, "w", encoding="utf-8", newline="") as f:
            w = csv.writer(f, delimiter="\t")
            w.writerow(["doc_no", "title_key", "prio", "source_url", "status"])
            for doc_no, key, prio in TARGETS:
                r = conn.execute(
                    "SELECT source_url FROM policies WHERE doc_no=%s AND title LIKE %s LIMIT 1",
                    (doc_no, "%" + key + "%")).fetchone()
                w.writerow([doc_no, key, prio, r[0] if r else "", "pending"])
        conn.close()
        print("manifest exported: %d rows -> data/relabel/manifest.tsv" % len(TARGETS))
        print("put fulltext files as data/relabel/01.md 02.md ... (utf-8) then rerun")
        return
    done = []
    with io.open(MANIFEST, encoding="utf-8") as f:
        for i, row in enumerate(csv.DictReader(f, delimiter="\t"), 1):
            path = os.path.join(RELABEL, "%02d.md" % i)
            if not os.path.exists(path):
                continue
            text = io.open(path, encoding="utf-8").read().strip()
            if len(text) < 200:
                print("skip %02d (%s): too short %d chars" % (i, row["doc_no"], len(text)))
                continue
            r = conn.execute(
                "SELECT id, title FROM policies WHERE doc_no=%s AND title LIKE %s LIMIT 1",
                (row["doc_no"], "%" + row["title_key"] + "%")).fetchone()
            if not r:
                print("skip %02d: row not found (%s)" % (i, row["doc_no"]))
                continue
            pid, title = r
            h = hashlib.md5(text.encode()).hexdigest()
            vec = embed_http((title + text)[:1500])
            conn.execute(
                "UPDATE policies SET content_md=%s, content_hash=%s, updated_at=now(),"
                " embedding=%s::vector WHERE id=%s",
                (text, h, "[" + ",".join(str(float(x)) for x in vec) + "]", pid))
            done.append((i, row["doc_no"], len(text)))
    conn.close()
    if done:
        for i, doc, ln in done:
            print("relabeled %02d %s (%d chars)" % (i, doc, ln))
        print("relabel done: %d files" % len(done))
    else:
        print("no files found in data/relabel/ (expect 01.md 02.md ...)")


if __name__ == "__main__":
    main()
