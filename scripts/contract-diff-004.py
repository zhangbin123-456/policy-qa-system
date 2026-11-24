"""004 契约 v1.1 ↔ 前端 mock 的契约真实性对账（局部前后端②，2026-11-08）。

消费者假设 = frontend tests 的 installFetch 参数感知 mock 与 DETAIL 夹具
（contracts/policy-library-api.md §1/§2 逐字段）；
提供者真实 = backend /policies 真实响应（经 vite 代理，走真实消费者路径）。
逐字段 diff：
  - 假设字段缺失于真实响应 → FAIL（前端会拿 undefined，契约漂移）
  - 真实响应多发字段 → WARN（前端忽略之，低风险，但提示 mock 更新）
  - 字段类型/可空性不符 → FAIL
另做行为级对账：参数语义（category/validity/page/keyword/越界）与
错误体（404「政策文件不存在」）按 FE 假设逐项验证。

用法（repo 根）：python scripts/contract-diff-004.py
前置：compose dev 形态已起（docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d；PG+backend:3000+frontend:5173）。
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
退出码：0=全部对账通过；1=存在 FAIL。
"""
import json
import sys
import urllib.parse
import urllib.request

# 经 vite 代理（真实消费者路径：FE 同源 → 代理 → backend）
BASE = "http://localhost:5173"

_fail = 0
_ok = 0
_warn = 0

# ---- 消费者假设（FE mock 形状；contracts/policy-library-api.md §1/§2） ----
LIST_ITEM = {
    "doc_no": ("str", False),
    "title": ("str", False),
    "issuing_org": ("str", False),
    "publish_date": ("str", False),
    "validity_status": ("str", False),
    "policy_level": ("str", False),
}
LIST_BODY = {
    "items": ("list", False),
    "total": ("number", False),
    "page": ("number", False),
    "page_size": ("number", False),
    "out_of_range": ("bool", False),
}
DETAIL = {
    "doc_no": ("str", False),
    "title": ("str", False),
    "issuing_org": ("str", False),
    "publish_date": ("str", False),
    "effective_date": ("str", True),
    "repeal_date": ("str", True),
    "validity_status": ("str", False),
    "policy_level": ("str", False),
    "content": ("str", False),
    "attachment_kind": ("str", False),
    "supersedes": ("obj", True),
    "source_url": ("str", False),
    "parse_warning": ("bool", False),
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
    if typ == "list":
        return isinstance(value, list)
    if typ == "obj":
        return isinstance(value, dict) or value is None
    if typ == "bool":
        return isinstance(value, bool)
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
    # ---- 列表：默认口径 + 逐字段 ----
    code, body = get("/policies")
    check("list status 200", code == 200, "code=%s" % code)
    check_fields(body, LIST_BODY, "list")
    if body.get("items"):
        check_fields(body["items"][0], LIST_ITEM, "list.items[0]")
    check("list default=current-only", all(
        i["validity_status"] == "现行有效" for i in body.get("items", [])),
        "FE 假设默认只回现行有效")

    # ---- 参数语义对账（FE mock 的过滤语义 vs 真后端） ----
    _, b2 = get("/policies?validity=" + urllib.parse.quote("repealed"))
    check("validity=repealed all-repealed",
          b2.get("total", 0) > 0 and all(
              i["validity_status"] == "已废止" for i in b2.get("items", [])),
          "total=%s" % b2.get("total"))
    _, b3 = get("/policies?validity=all&page_size=100")
    check("validity=all count >= default",
          b3.get("total", 0) >= body.get("total", 0),
          "all=%s current=%s" % (b3.get("total"), body.get("total")))
    kw = "郑政〔2025〕14号"
    _, b4 = get("/policies?keyword=" + urllib.parse.quote(kw) + "&validity=all")
    check("keyword doc_no unique hit",
          b4.get("total") == 1 and b4["items"][0]["doc_no"] == kw,
          "total=%s" % b4.get("total"))
    _, b5 = get("/policies?validity=all&page=999&page_size=20")
    check("out-of-range last page",
          b5.get("out_of_range") is True and len(b5.get("items", [])) > 0,
          "items=%s" % len(b5.get("items", [])))
    _, b6 = get("/policies?category=" + urllib.parse.quote("医保")
                + "&validity=all&page_size=100")
    check("category subset semantics",
          b6.get("total", 0) <= b3.get("total", 0),
          "yb=%s all=%s" % (b6.get("total"), b3.get("total")))

    # ---- 详情：URL 编码往返 + 逐字段 + 修订链 + 降级 ----
    doc = "郑政办〔2023〕26号"
    code, d = get("/policies/" + urllib.parse.quote(doc))
    check("detail status 200 (encoded doc_no)", code == 200, "code=%s" % code)
    check_fields(d, DETAIL, "detail")
    check("detail.doc_no echo", d.get("doc_no") == doc, d.get("doc_no"))
    doc2 = "郑公积金〔2025〕11号"
    _, d2 = get("/policies/" + urllib.parse.quote(doc2))
    check("revised supersedes present",
          isinstance(d2.get("supersedes"), dict)
          and "doc_no" in d2.get("supersedes", {}),
          "supersedes=%r" % (d2.get("supersedes"),))
    doc3 = "豫医保办〔2024〕91号"
    _, d3 = get("/policies/" + urllib.parse.quote(doc3))
    check("parse_warning surfaced",
          d3.get("parse_warning") is True, "pw=%r" % d3.get("parse_warning"))

    # ---- 错误体对账：404 文案（FE「政策文件不存在」渲染源） ----
    code, e = get("/policies/" + urllib.parse.quote("不存在的文号"))
    check("404 status", code == 404, "code=%s" % code)
    if isinstance(e, dict):
        check_fields(e, ERROR_BODY, "404")
        check("404 error text", e.get("error") == "政策文件不存在", e.get("error"))

    # ---- 非法参数 400（FE 防御假设） ----
    code, e2 = get("/policies?category=abc")
    check("invalid category 400", code == 400, "code=%s" % code)

    print("RESULT: %d ok / %d fail / %d warn" % (_ok, _fail, _warn))
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
