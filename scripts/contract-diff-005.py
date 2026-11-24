"""005 meta 切片契约真实性对账（局部前后端②，2026-11-09）。

切片：GET /policies/meta（005 T002 提供者）↔ HomePage 消费（005 T004/T010 消费者）。
消费者假设 = frontend tests 的 installMeta mock 与契约 policy-library-api.md
§4 v1.2（{ last_updated, total, current_total }，2026-11-09 用户裁决加 current_total）；
提供者真实 = backend /policies/meta 真实响应（经 vite 代理，走真实消费者路径）。
逐字段 diff（同 004 模板）：
  - 假设字段缺失于真实响应 → FAIL（前端会拿 undefined，契约漂移）
  - 真实响应多发字段 → WARN（前端忽略之，低风险，但提示 mock 更新）
  - 字段类型/可空性不符 → FAIL
另做行为级对账：
  - current_total = 列表端现行口径总数（四轮 #14 裁决核心：首页与政策库
    「已收录」必须同数——两接口对同一谓词 status='现行有效' 计数）
  - current_total ≤ total（现行 ⊆ 全量）
  - last_updated 形状 YYYY-MM-DD 或 null
503 错误体形状由 compose dev 形态的 seam-503-meta 编排核对（dev-stack.sh 已删除）
（停 backend 实例后经代理断言，同 004 的 seam_503 模式）。
空数据 null 分支不在本脚本（破坏真实数据）——由 backend policies-meta.test.ts
scratch DB 单测覆盖，本脚本不伪造。

用法（repo 根）：python scripts/contract-diff-005.py
前置：compose dev 形态已起（docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d；PG+backend:3000+frontend:5173）。
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
退出码：0=全部对账通过；1=存在 FAIL。
"""
import json
import re
import sys
import urllib.parse
import urllib.request

# 经 vite 代理（真实消费者路径：FE 同源 → 代理 → backend）
BASE = "http://localhost:5173"

_fail = 0
_ok = 0
_warn = 0

# ---- 消费者假设（FE mock 形状；contracts/policy-library-api.md §4 v1.2） ----
META_BODY = {
    "last_updated": ("str", True),   # 无数据时为 null
    "total": ("number", False),
    "current_total": ("number", False),  # 2026-11-09 用户裁决：首页现行口径
}
ERROR_BODY = {"error": ("str", False)}


def get(path: str, timeout: int = 30):
    try:
        with urllib.request.urlopen(BASE + path, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8"))
        except Exception:
            return e.code, None


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail, _ok
    if cond:
        _ok += 1
        print("[OK] %s" % name)
    else:
        _fail += 1
        print("[FAIL] %s %s" % (name, detail))


def warn(name: str, detail: str) -> None:
    global _warn
    _warn += 1
    print("[WARN] %s %s" % (name, detail))


def type_ok(value, typ: str) -> bool:
    if typ == "str":
        return isinstance(value, str)
    if typ == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    return True


def check_fields(obj: dict, assumption: dict, where: str) -> None:
    global _ok
    for key, (typ, nullable) in assumption.items():
        if key not in obj:
            check("%s.%s present" % (where, key), False,
                  "real response missing field %s" % key)
            continue
        val = obj[key]
        if val is None:
            if not nullable:
                check("%s.%s nullable" % (where, key), False,
                      "contract non-nullable but real is null")
            else:
                _ok += 1
            continue
        check("%s.%s type" % (where, key), type_ok(val, typ),
              "actual=%s" % type(val).__name__)
    for key in obj:
        if key not in assumption:
            warn("%s extra field" % where,
                 "real response has field %s beyond assumption" % key)


def main() -> int:
    # ---- meta：200 + 逐字段 ----
    code, body = get("/policies/meta")
    check("meta status 200", code == 200, "code=%s" % code)
    check_fields(body, META_BODY, "meta")

    # ---- last_updated 形状（FR-007/SC-004：YYYY-MM-DD 或 null） ----
    lu = body.get("last_updated")
    check("meta.last_updated format",
          lu is None or bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", lu)),
          "last_updated=%r" % lu)

    # ---- 行为级对账：现行口径一致（四轮 #14 裁决核心） ----
    _, lib = get("/policies?validity=current&page_size=1")
    check("meta.current_total == list current total",
          isinstance(lib, dict)
          and body.get("current_total") == lib.get("total"),
          "meta=%s list=%s" % (body.get("current_total"),
                               lib.get("total") if isinstance(lib, dict) else lib))
    check("meta.current_total <= meta.total",
          body.get("current_total", 0) <= body.get("total", 0),
          "current=%s total=%s" % (body.get("current_total"), body.get("total")))

    print("RESULT: %d ok / %d fail / %d warn" % (_ok, _fail, _warn))
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
