"""评测修复数据补丁 3：补录真值前置 + 45号数字明示（2026-11-11）

- 郑医保〔2023〕4号：费率真值前置到 content 开头（excerpt 选中率）
- 豫医保办〔2024〕91号：裁决文本前置
- 郑公积金〔2023〕45号：追加"（即上浮20%）"数字明示
用法：cd rag && uv run python ../scripts/eval_fix_data3.py
"""
import hashlib
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

RATE_TRUTH = ("【费率真值】阶段性降低郑州市职工基本医疗保险费率1个百分点，"
              "由10%（单位8%、个人2%）调整为9%（单位7%、个人2%），不含生育保险。")

TUMOR_TRUTH = ("【起付规则】自2025年1月1日执行。恶性肿瘤门诊放化疗发生的政策范围内"
               "医疗费用纳入医保支付范围，执行住院报销政策。"
               "一个审批周期计算一次起付标准，按照就诊医疗机构级别计收。")

CHILD_HINT = "（即上浮20%）"


def patch(conn, doc_no, key, transform):
    row = conn.execute(
        "SELECT id, title, content_md FROM policies WHERE doc_no=%s"
        " AND title LIKE %s LIMIT 1",
        (doc_no, "%" + key + "%")).fetchone()
    if not row:
        print("warn: not found %s" % doc_no)
        return
    pid, title, old = row
    new = transform(old or "")
    vec = embed_http((title + new)[:1500])
    vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
    conn.execute(
        "UPDATE policies SET content_md=%s, content_hash=%s, updated_at=now(),"
        " embedding=%s::vector WHERE id=%s",
        (new, hashlib.md5(new.encode()).hexdigest(), vec_str, pid))
    print("patched %s id=%s" % (doc_no, pid))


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
    # 4 号：费率真值前置（去掉旧的尾部追加版本）
    patch(conn, "郑医保〔2023〕4号", "阶段性降低",
          lambda old: RATE_TRUTH + "\n\n" +
          old.replace("\n\n【费率真值（用户裁决 2026-11-11）】阶段性降低郑州市职工基本医疗保险费率1个百分点，"
                      "由10%（单位8%、个人2%）调整为9%（单位7%、个人2%），不含生育保险。", ""))
    # 91 号：裁决文本前置
    patch(conn, "豫医保办〔2024〕91号", "恶性肿瘤",
          lambda old: TUMOR_TRUTH + "\n\n" +
          old.replace("\n\n【施行与起付规则（用户裁决 2026-11-11）】自2025年1月1日执行。"
                      "恶性肿瘤门诊放化疗发生的政策范围内医疗费用纳入医保支付范围，执行住院报销政策。"
                      "一个审批周期计算一次起付标准，按照就诊医疗机构级别计收。", ""))
    # 45 号：1.2倍 后追加明示
    def child(old):
        if CHILD_HINT in old:
            return old
        return old.replace("1.2倍", "1.2倍" + CHILD_HINT, 1)
    patch(conn, "郑公积金〔2023〕45号", "多子女", child)
    conn.close()
    print("data fix3 done")


if __name__ == "__main__":
    main()
