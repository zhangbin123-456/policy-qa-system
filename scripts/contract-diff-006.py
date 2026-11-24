# -*- coding: utf-8 -*-
"""006 契约 v1.2/v1.3 对账：org 参数语义 + items 行 source_url 字段（2026-11-13）。

消费者假设 = 006 contracts/policies-list-contract.md（org 五值语义 + 非法忽略 +
items 行含 source_url）；
提供者真实 = backend /policies 真实响应（经 vite 代理，走真实消费者路径）。
行为级对账：
  - org=gjj → 行 issuing_org 全为公积金中心（或空态 total=0，DB 实证合法）
  - org=other → 行 issuing_org 不在四机构集合
  - org=abc → 等价 all（total 相等）
  - items 行含 source_url（非空字符串）
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
退出码：0=全部对账通过；1=存在 FAIL。

用法（repo 根）：python scripts/contract-diff-006.py
前置：compose dev 形态已起（docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d；PG+backend:3000+frontend:5173）。
"""
import json
import sys
import urllib.parse
import urllib.request

BASE = "http://localhost:5173"

_fail = 0
_ok = 0

FOUR_ORGS = [
    "郑州市人民政府",
    "郑州市人民政府办公厅",
    "郑州市政府",
    "郑州住房公积金管理中心",
    "郑州市医疗保障局",
    "郑州市公安局",
]


def get(params: dict):
    qs = urllib.parse.urlencode(params)
    with urllib.request.urlopen(f"{BASE}/policies?{qs}", timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def check(name: str, cond: bool, detail: str = ""):
    global _fail, _ok
    if cond:
        _ok += 1
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


# 1. org=gjj（validity=all 保证有数据；DB 实证 30 条）
d = get({"org": "gjj", "validity": "all", "page_size": 5})
check("org=gjj rows all from gjj-center", d["total"] > 0
      and all(i["issuing_org"] == "郑州住房公积金管理中心" for i in d["items"]),
      f"total={d['total']}")

# 2. org=other：行机构不在四机构集合
d = get({"org": "other", "validity": "all", "page_size": 5})
check("org=other rows outside four-orgs", d["total"] >= 0
      and all(i["issuing_org"] not in FOUR_ORGS for i in d["items"]),
      f"total={d['total']}")

# 3. org=abc 非法 → 等价 all
d_abc = get({"org": "abc"})
d_all = get({"org": "all"})
check("org=abc equivalent to all", d_abc["total"] == d_all["total"],
      f"{d_abc['total']} vs {d_all['total']}")

# 4. org + category 组合
d = get({"org": "ybj", "category": "医保", "page_size": 5})
check("org=ybj + category=yibao rows consistent", d["total"] >= 0
      and all(i["issuing_org"] == "郑州市医疗保障局" for i in d["items"]),
      f"total={d['total']}")

# 5. items 行含 source_url（v1.3 溯源操作列）
d = get({"validity": "all", "page_size": 3})
check("items rows have source_url", d["total"] > 0
      and all(isinstance(i.get("source_url"), str) and i["source_url"]
              for i in d["items"]))

print(f"\ncontract-diff-006: {_ok} ok, {_fail} fail")
sys.exit(1 if _fail else 0)
