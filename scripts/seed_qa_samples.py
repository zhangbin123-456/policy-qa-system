"""002 开发库样例：真实语义政策 + 真实 embedding（T007 curl 冒烟 / T017 全场景用）。

与 001 的 seed_dev_samples.py 互补：001 种子是时效/修订链场景（假向量），
本脚本是问答场景（真实 embedding 调用 EMBEDDING_PRIMARY）。
幂等：按 doc_no 先删后插。真实政策数据采集入库时替换（001 遗留事项 2）。

用法（worktree 根目录）：python scripts/seed_qa_samples.py
输出 ASCII 标记。
"""
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

HOST = os.environ.get("POSTGRES_HOST", "127.0.0.1")
PORT = int(os.environ.get("POSTGRES_HOST_PORT", "55432"))
USER = os.environ.get("POSTGRES_USER", "postgres")
PW = os.environ.get("POSTGRES_PASSWORD", "policy_dev_pw")
DB = os.environ.get("POSTGRES_DB", "postgres")

SAMPLES = [
    {
        "title": "郑州市住房公积金提取管理办法",
        "doc_no": "郑政〔2025〕14号",
        "status": "现行有效",
        "domain": "公积金",
        "publish_date": "2025-01-01",
        "source_url": "https://example.com/gjj-tiqu",
        "content_md": (
            "第一条 为加强住房公积金提取管理，制定本办法。\n"
            "第五条 租房提取公积金的，应当提供租赁合同和身份证，"
            "提取额度不超过月租金的百分之八十。\n"
            "第八条 购房提取的，应当提供购房合同。\n"
            "第十二条 离职提取的，应当提供离职证明和身份证，"
            "账户封存满六个月后方可提取。"),
    },
    {
        "title": "郑州市基本医疗保险住院报销办法",
        "doc_no": "郑政通〔2024〕3号",
        "status": "现行有效",
        "domain": "医保",
        "publish_date": "2024-03-01",
        "source_url": "https://example.com/yibao-zhuyuan",
        "content_md": (
            "第一条 为规范基本医疗保险住院报销，制定本办法。\n"
            "第三条 住院报销起付线为八百元，年度封顶线为十二万元。\n"
            "第六条 报销比例：在职职工百分之八十五，退休人员百分之九十。"),
    },
]


def main() -> int:
    for f in _default_env_files():
        load_env_file(f)
    conn = psycopg.connect(host=HOST, port=PORT, user=USER, password=PW,
                           dbname=DB, autocommit=True)
    try:
        for s in SAMPLES:
            vec = embed_http(s["title"] + s["content_md"])
            conn.execute(
                "DELETE FROM policies WHERE doc_no = %s", (s["doc_no"],))
            conn.execute(
                "INSERT INTO policies (title, doc_no, issuing_org, publish_date,"
                " status, domain, source_url, content_md, embedding)"
                " VALUES (%s, %s, '郑州市政府', %s, %s, %s, %s, %s, %s::vector)",
                (s["title"], s["doc_no"], s["publish_date"], s["status"],
                 s["domain"], s["source_url"], s["content_md"],
                 "[" + ",".join(str(x) for x in vec) + "]"))
            print(f"[OK] {s['doc_no']}")
        print("RESULT: ALL SEEDED")
        return 0
    finally:
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
