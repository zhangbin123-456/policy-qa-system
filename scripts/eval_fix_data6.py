"""评测修复数据补丁 6：现行落户政策补录——郑公通〔2023〕253号（2026-11-11 官方归档确认）

来源：郑州市政府规范性文件数据库 gfxwj.zhengzhou.gov.cn（状态：有效，2023-09-20 发布）
治：题 14/61/65 落户口径库外（现行落户文件缺失）
用法：cd rag && uv run python ../scripts/eval_fix_data6.py
"""
import hashlib
import os
import sys

import psycopg

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from rag.serve import _default_env_files, embed_http, load_env_file  # noqa: E402

DOC_NO = "郑公通〔2023〕253号"
TITLE = "郑州市公安局关于下发《郑州市公安局关于进一步深化户籍制度改革的实施意见》的通知"
URL = "https://gfxwj.zhengzhou.gov.cn/（规范性文件数据库，搜索文号郑公通〔2023〕253号）"
CONTENT = """郑州市公安局关于进一步深化户籍制度改革的实施意见（2023年9月14日印发，现行有效）：

（一）放宽中心城区落户：凡在郑州市中心城区具有合法稳定就业或合法稳定住所（含租赁）的人员，不受社保缴费年限和居住年限的限制，本人及其共同居住生活的配偶、子女和父母，可申请登记城镇居民户口。

（二）十项入户通道（均允许本人及共同居住的配偶、子女、父母随迁）：
1. 合法稳定就业或合法稳定住所（含租赁）落户，无社保/居住年限限制；
2. 直系亲属投靠（需户主同意）；
3. 人才引进：机关企事业单位引进人才、往届高校毕业生、技术工人、职业院校毕业生、应届中专以上学历毕业生、留学归国人员；
4. 购房入户（非住宅类、违法建造、已拆除房屋不得作为立户地址）；
5. 工作调动入户；
6. 投资纳税入户（连续经营3年以上且年纳税3万元以上，或一年纳税10万元以上；外商投资每10万美元可迁入1名管理生产骨干）；
7. 农村籍退伍转业军人入户；
8. 成建制迁移人员入户；
9. 高校招生入户（省市外学生被郑州高校录取可迁入学校集体户）；
10. 县（市）、上街区户籍人口迁入中心城区，须符合外市户籍人员迁入中心城区的落户条件。

（三）落户地址确定顺序：有合法稳定住所的迁至住所处；无合法稳定住所的按以下顺序落户：①就业单位集体户→②经户主同意的居民家庭户→③社区集体户。公安派出所以乡镇、街道或社区、村（居）委会为单位设立社区集体户口。

（四）证明事项告知承诺制：能通过数据共享、电子证照调用确认的居住证、租赁合同、社保缴纳证明、学历证书等材料，申请人现场签署《户籍管理证明事项告知承诺书》后可不再提交纸质材料；以经常居住地登记户口的，不需提供证明材料。

（五）城乡双向流动：在农村拥有合法稳定住所和合法土地承包经营权，或投靠农村籍父母/子女/配偶实际居住在农村的，可将户口迁入农村。

审批时限：人才引进5个工作日，其余多数渠道20个工作日。

来源：郑州市政府规范性文件数据库（gfxwj.zhengzhou.gov.cn）官方归档，状态"有效"。"""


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
    vec = embed_http((TITLE + CONTENT)[:1500])
    vec_str = "[" + ",".join(str(float(x)) for x in vec) + "]"
    exists = conn.execute("SELECT id FROM policies WHERE doc_no = %s", (DOC_NO,)).fetchone()
    if exists:
        conn.execute(
            "UPDATE policies SET title=%s, source_url=%s, content_md=%s, content_hash=%s,"
            " updated_at=now(), embedding=%s::vector WHERE id=%s",
            (TITLE, URL, CONTENT, hashlib.md5(CONTENT.encode()).hexdigest(), vec_str, exists[0]))
        print("updated %s" % DOC_NO)
    else:
        conn.execute(
            "INSERT INTO policies (title, doc_no, issuing_org, publish_date, status,"
            " source_url, content_md, content_hash, embedding, domain, policy_level)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::vector, %s, %s)",
            (TITLE, DOC_NO, "郑州市公安局", "2023-09-20", "现行有效", URL,
             CONTENT, hashlib.md5(CONTENT.encode()).hexdigest(), vec_str, "落户", "市"))
        print("inserted %s" % DOC_NO)
    conn.close()
    print("data fix6 done")


if __name__ == "__main__":
    main()
