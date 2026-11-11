"""评测修复数据补丁 2：用户裁决真值追加入库（2026-11-11）

- 郑医保〔2023〕4号：追加费率真值（单位7%、个人2%，不含生育保险）
- 豫医保办〔2024〕91号：追加施行日期（2025-01-01）与起付规则（执行住院报销政策）
用法：cd rag && uv run python ../scripts/eval_fix_data2.py
"""
import hashlib
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

# (doc_no, title_key, 追加文本)
PATCHES = [
    ("郑医保〔2023〕4号", "阶段性降低",
     "\n\n【费率真值（用户裁决 2026-11-11）】阶段性降低郑州市职工基本医疗保险费率1个百分点，"
     "由10%（单位8%、个人2%）调整为9%（单位7%、个人2%），不含生育保险。"),
    ("豫医保办〔2024〕91号", "恶性肿瘤",
     "\n\n【施行与起付规则（用户裁决 2026-11-11）】自2025年1月1日执行。"
     "恶性肿瘤门诊放化疗发生的政策范围内医疗费用纳入医保支付范围，执行住院报销政策。"
     "一个审批周期计算一次起付标准，按照就诊医疗机构级别计收。"),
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
    for doc_no, key, extra in PATCHES:
        row = conn.execute(
            "SELECT id, title, content_md FROM policies WHERE doc_no=%s"
            " AND title LIKE %s LIMIT 1",
            (doc_no, "%" + key + "%")).fetchone()
        if not row:
            print("warn: not found %s" % doc_no)
            continue
        pid, title, old = row
        new = (old or "") + extra
        vec = embed_http((title + new)[:1500])
        vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
        conn.execute(
            "UPDATE policies SET content_md=%s, content_hash=%s, updated_at=now(),"
            " embedding=%s::vector WHERE id=%s",
            (new, hashlib.md5(new.encode()).hexdigest(), vec_str, pid))
        print("patched %s id=%s" % (doc_no, pid))
    conn.close()
    print("data fix2 done")


if __name__ == "__main__":
    main()
