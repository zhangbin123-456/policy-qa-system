"""评测修复数据修正：住院待遇补录 + 郑政通3号错配行修正 + 救助起付补录

用户裁决（2026-11-10）：
- 题9 住院起付按官方指南（分级起付，非库里800元/12万旧数据）
- 题42 医疗救助起付分层：特困/低保/返贫致贫无起付；低保边缘/易返贫3500/年；因病致贫9000/年
用法：cd rag && uv run python ../scripts/eval_fix_data.py
"""
import hashlib
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

GUIDE_DOC_NO = "住院待遇指南-2026"
GUIDE_TITLE = "郑州市基本医疗保险住院报销待遇（官方指南口径）"
GUIDE_URL = "https://public.dengfeng.gov.cn/D49Y/10077517.jhtml"
GUIDE_CONTENT = """郑州市职工医保住院报销待遇（2024年起执行）：

住院起付标准按医疗机构等级划分：乡级（乡镇卫生院、社区医疗机构）200元；县级（三级、二级、一级）300元；市级二级、省级一级600元；市级三级、省级二级600元；省级三级甲等900元。

在职职工住院报销比例：乡县级95%、市级三级及省级二级90%、省级三级甲等88%。退休人员住院报销比例：乡县级97%、市级三级及省级二级95%、省级三级甲等93%。

职工医保统筹基金住院年度最高支付限额为15万元，超出部分由职工大额医疗费用补充保险支付，年度最高再报销40万元（参保职工每年缴纳130元参加职工大额医疗费用补充保险）。

郑州市城乡居民医保住院待遇：统筹基金住院年度最高支付限额15万元，大病保险最高40万元。按医疗机构类别分层起付标准与支付比例：乡镇卫生院起付150元，150-1000元部分报销80%、1000元以上部分报销90%；省级三级甲等起付2000元，2000-8000元部分报销55%、8000元以上部分报销65%。14周岁及以下参保居民住院起付标准减半；县级及以上中医医院住院起付标准降低100元、中医药费用报销比例提高5%。

来源：郑州市医疗保障政策指南（登封市人民政府政务公开 2026-06-01）+ 郑州市城镇职工基本医疗保险待遇标准（官方口径汇编，2026-11-10 用户裁决）"""

RELIEF_DOC_NO = "救助起付-郑好办2026"
RELIEF_TITLE = "郑州市医疗救助起付标准（郑好办口径 2026）"
RELIEF_URL = "郑好办查询（2026-11-10）"
RELIEF_CONTENT = """郑州市医疗救助起付标准（2026年现行）：

特困人员、低保对象、返贫致贫人口：门诊救助及住院救助均无起付标准。

低保边缘家庭成员、农村易返贫致贫人口：住院救助起付标准为3500元/年。

因病致贫重病患者：住院救助起付标准为9000元/年。

来源：郑好办查询，2026-11-10 用户裁决确认"""

FIX_NOTE = """（文号说明）本行原挂"郑州市基本医疗保险住院报销办法"，经核"郑政通〔2024〕3号"实为《关于加强2025年春节期间烟花爆竹安全管理的通告》（已废止），住院待遇现行口径见"郑州市基本医疗保险住院报销待遇（官方指南口径）"条目及《郑州市医疗保障政策指南（二）职工医保报销》。"""


def upsert(conn, doc_no, title, url, content, domain, org):
    vec = embed_http((title + content)[:1500])
    vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
    h = hashlib.md5(content.encode()).hexdigest()
    exists = conn.execute("SELECT id FROM policies WHERE doc_no = %s", (doc_no,)).fetchone()
    if exists:
        conn.execute(
            "UPDATE policies SET title=%s, source_url=%s, content_md=%s, content_hash=%s,"
            " updated_at=now(), embedding=%s::vector WHERE id=%s",
            (title, url, content, h, vec_str, exists[0]))
        print("updated %s" % doc_no)
    else:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, content_md, content_hash, embedding, domain, policy_level)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::vector, %s, %s)",
            (title, doc_no, org, "2026-01-01", "现行有效", url,
             content, h, vec_str, domain, "市"))
        print("inserted %s" % doc_no)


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
    upsert(conn, GUIDE_DOC_NO, GUIDE_TITLE, GUIDE_URL, GUIDE_CONTENT, "医保", "郑州市医疗保障局")
    upsert(conn, RELIEF_DOC_NO, RELIEF_TITLE, RELIEF_URL, RELIEF_CONTENT, "医保", "郑州市医疗保障局")
    # 修正郑政通〔2024〕3号错配行（title 含"住院报销办法"的那行）
    row = conn.execute(
        "SELECT id, title FROM policies WHERE doc_no='郑政通〔2024〕3号'"
        " AND title LIKE '%住院报销办法%' LIMIT 1").fetchone()
    if row:
        vec = embed_http((row[1] + FIX_NOTE)[:1500])
        vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
        conn.execute(
            "UPDATE policies SET content_md=%s, content_hash=%s, updated_at=now(),"
            " embedding=%s::vector WHERE id=%s",
            (FIX_NOTE, hashlib.md5(FIX_NOTE.encode()).hexdigest(), vec_str, row[0]))
        print("fixed 郑政通〔2024〕3号 错配行 id=%s" % row[0])
    else:
        print("warn: 郑政通〔2024〕3号 住院报销办法行未找到")
    conn.close()
    print("data fix done")


if __name__ == "__main__":
    main()
