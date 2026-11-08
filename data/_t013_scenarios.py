#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""004 T013 · quickstart §1-§6 真库接口场景断言（ASCII 输出）。

用法：python data/_t013_scenarios.py（需 backend 已在 127.0.0.1:3000 运行）
"""
import json
import sys
import time
import urllib.parse
import urllib.request

BASE = "http://127.0.0.1:3000"
PASS = 0
FAIL = 0


def get(path):
    t0 = time.time()
    with urllib.request.urlopen(BASE + path, timeout=30) as r:
        body = json.loads(r.read().decode("utf-8"))
    ms = int((time.time() - t0) * 1000)
    return body, ms


def check(name, cond, detail=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print("[OK]   %s %s" % (name, detail))
    else:
        FAIL += 1
        print("[FAIL] %s %s" % (name, detail))


# §1 组合筛选：医保 × 现行有效
b, ms = get("/policies?category=%E5%8C%BB%E4%BF%9D&validity=current&page_size=20")
check("S1 医保×现行有效", all(i["validity_status"] == "现行有效" for i in b["items"]),
      "total=%d %dms" % (b["total"], ms))
b, ms = get("/policies?category=%E5%8C%BB%E4%BF%9D&validity=repealed&page_size=20")
check("S1 医保×已废止 全部带废止", b["total"] > 0 and
      all(i["validity_status"] == "已废止" for i in b["items"]),
      "total=%d %dms" % (b["total"], ms))

# §2 默认口径：全部 × 现行有效
b, ms = get("/policies")
check("S2 默认=全部×现行有效", all(i["validity_status"] == "现行有效" for i in b["items"]),
      "total=%d %dms" % (b["total"], ms))

# §3 搜索与分页
b, ms = get("/policies?keyword=" + urllib.parse.quote("郑政〔2025〕14号") + "&validity=all")
check("S3 搜索14号命中唯一", b["total"] == 1 and b["items"][0]["doc_no"] == "郑政〔2025〕14号",
      "total=%d %dms" % (b["total"], ms))
b, ms = get("/policies?validity=all&page=999&page_size=20")
check("S3 越界回最后一页", b["out_of_range"] is True and len(b["items"]) > 0,
      "items=%d %dms" % (len(b["items"]), ms))
b, ms = get("/policies?keyword=" + urllib.parse.quote("不存在关键词xyz") + "&validity=all")
check("S3 搜索无结果", b["total"] == 0 and b["items"] == [], "%dms" % ms)

# §4 阅读页：详情全形状 + 已修订现行版本
d, ms = get("/policies/" + urllib.parse.quote("郑政办〔2023〕26号"))
check("S4 详情全形状", set(d.keys()) >= {
    "doc_no", "title", "issuing_org", "publish_date", "effective_date",
    "repeal_date", "validity_status", "policy_level", "content",
    "attachment_kind", "supersedes", "source_url", "parse_warning"},
    "level=%s %dms" % (d["policy_level"], ms))
d, ms = get("/policies/" + urllib.parse.quote("郑公积金〔2025〕11号"))
check("S4 已修订显示现行版本", d.get("supersedes") is not None,
      "supersedes=%s %dms" % ((d.get("supersedes") or {}).get("doc_no", "-"), ms))

# §5 降级：parse_warning
d, ms = get("/policies/" + urllib.parse.quote("豫医保办〔2024〕91号"))
check("S5 parse_warning 透出", d.get("parse_warning") is True and d.get("content"),
      "kind=%s %dms" % (d.get("attachment_kind"), ms))

# §6 上位政策：国家层级已归域
d, ms = get("/policies/" + urllib.parse.quote("国务院令第350号"))
check("S6 上位=国家", d["policy_level"] == "国家", "domain 归域由列表筛选验证")
b, ms = get("/policies?category=%E5%85%AC%E7%A7%AF%E9%87%91&validity=all&page_size=100")
check("S6 域筛选命中上位文件", any(i["doc_no"] == "国务院令第350号" for i in b["items"]),
      "total=%d %dms" % (b["total"], ms))

print("RESULT: %d pass / %d fail" % (PASS, FAIL))
sys.exit(1 if FAIL else 0)
