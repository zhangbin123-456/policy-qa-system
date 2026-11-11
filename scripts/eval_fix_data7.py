"""评测修复数据补丁 7：长文 embedding 条款摘要重算（2026-11-11）

根因：embedding 只用 title+content 前 1500 字符，长文（如 47 号门诊共济细则
4151 字符）的关键条款在截断区外，检索漏召（题 8 的 47 号未进 top5）。
修复：embedding 输入改为 title + 各条款块首句拼接（覆盖全文语义）。
用法：cd rag && uv run python ../scripts/eval_fix_data7.py
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.ingest.parse_clauses import parse_clauses  # noqa: E402
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402


def embed_text(title: str, content_md: str) -> str:
    """条款摘要嵌入：标题 + 每条款块前 60 字符，上限 1500。"""
    text = title
    for c in parse_clauses(content_md):
        text += "。" + c["text"][:60]
        if len(text) >= 1400:
            break
    return text[:1500]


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
    rows = conn.execute(
        "SELECT id, title, content_md FROM policies"
        " WHERE content_md IS NOT NULL AND length(content_md) > 1500"
    ).fetchall()
    done = 0
    for pid, title, content in rows:
        text = embed_text(title or "", content)
        vec = embed_http(text)
        vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
        conn.execute(
            "UPDATE policies SET embedding=%s::vector WHERE id=%s", (vec_str, pid))
        done += 1
    conn.close()
    print("re-embedded %d long docs (clause-summary)" % done)


if __name__ == "__main__":
    main()
