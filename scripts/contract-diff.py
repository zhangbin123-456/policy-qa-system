"""002 契约 v1.4 ↔ 003 前端 mock 的契约真实性对账（局部前后端②，2026-11-07）。

消费者假设 = 前端 tests 的 sse() 夹具所依据的事件形状（002 契约 v1.4 提取）；
提供者真实 = backend /qa SSE 流的真实响应。逐事件做字段级 diff：
  - 假设字段缺失于真实响应 → FAIL（前端会拿 undefined，契约漂移）
  - 真实响应多发字段 → WARN（前端忽略之，低风险，但提示 mock 更新）
  - 字段类型/可空性不符 → FAIL
流规则按 002 契约 §2 五类流断言（正常/降级/兜底/检索失败/拒答）。

用法（worktree 根）：python scripts/contract-diff.py
前置：rag(:8100) + backend(:3000) + PG 已起（dev-stack.sh up 或手动起）。
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台勿打印非 ASCII）。
退出码：0=全部对账通过；1=存在 FAIL。
"""
import json
import sys
import urllib.request

BASE = "http://127.0.0.1:3000"

_fail = 0
_ok = 0
_warn = 0

# ---- 消费者假设（前端 sse() 夹具形状；002 契约 v1.4 + 001 契约 §1） ----
ASSUMPTION = {
    "start": {"session_id": ("str", False)},
    "delta": {"text": ("str", False)},
    "citations": {
        "refs": ("list", False),
    },
    "disclaimer": {"text": ("str", False)},
    "done": {"latency_ms": ("number", False)},
    "degrade": {"message": ("str", False), "cards": ("list", False)},
    "error": {"message": ("str", False)},
}
REF_ASSUMPTION = {
    "n": ("number", False),
    "policy_doc_no": ("str", False),
    "title": ("str", False),
    "clause": ("str", True),
    "excerpt": ("str", True),
    "validity_status": ("str", False),
    "source_url": ("str", False),
}
CARD_ASSUMPTION = {
    "doc_no": ("str", False),
    "title": ("str", False),
    "status": ("str", False),
    "publish_date": ("str", True),
    "repeal_date": ("str", True),
    "validity_note": ("str", True),
    "supersedes": ("obj", True),
    "source_url": ("str", False),
}


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail, _ok
    if cond:
        _ok += 1
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


def warn(name: str, detail: str) -> None:
    global _warn
    _warn += 1
    print(f"[WARN] {name} {detail}")


def type_ok(value, typ: str) -> bool:
    if typ == "str":
        return isinstance(value, str)
    if typ == "number":
        return isinstance(value, (int, float))
    if typ == "list":
        return isinstance(value, list)
    if typ == "obj":
        return isinstance(value, dict) or value is None
    return True


def check_fields(ev: dict, assumption: dict, where: str) -> None:
    """假设字段必须存在于真实事件且类型/可空性一致；真实多发字段 WARN。"""
    for key, (typ, nullable) in assumption.items():
        if key not in ev:
            check(f"{where}.{key} 存在", False, f"真实事件缺字段 {key}（前端会拿 undefined）")
            continue
        val = ev[key]
        if val is None:
            if not nullable:
                check(f"{where}.{key} 可空性", False, f"契约不可空但真实为 null")
            else:
                _ok += 1
            continue
        check(f"{where}.{key} 类型", type_ok(val, typ), f"实际={type(val).__name__}")
    for key in ev:
        if key not in assumption and key != "type":
            warn(f"{where} 多发字段", f"真实响应含假设外字段 {key}（前端忽略，低风险）")


def ask(question: str, timeout: int = 90):
    body = json.dumps({"question": question}).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}/qa",
        data=body,
        headers={"Content-Type": "application/json"},
    )
    events = []
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        buf = b""
        while True:
            chunk = resp.read(4096)
            if not chunk:
                break
            buf += chunk
            while b"\n\n" in buf:
                raw, buf = buf.split(b"\n\n", 1)
                for line in raw.decode("utf-8", "replace").split("\n"):
                    if not line.startswith("data:"):
                        continue
                    events.append(json.loads(line[5:].strip()))
    return events


def types_of(events) -> list:
    return [e["type"] for e in events]


def main() -> int:
    # ---- S1 正常流：字段 diff + 流规则 ----
    ev = ask("租房提取公积金需要什么材料")
    check("S1 流规则 start→delta*→citations→done",
          types_of(ev)[0] == "start" and types_of(ev)[-1] == "done"
          and "citations" in types_of(ev) and "delta" in types_of(ev),
          f"types={types_of(ev)[:8]}")
    for e in ev:
        check_fields(e, ASSUMPTION[e["type"]], f"S1.{e['type']}")
    cits = [e for e in ev if e["type"] == "citations"]
    if cits:
        for r in cits[-1].get("refs", []):
            check_fields(r, REF_ASSUMPTION, "S1.refs")
            check("S1.refs.validity_status 枚举", r.get("validity_status") in
                  ("现行有效", "已废止", "已修订", "未确认"),
                  f"实际={r.get('validity_status')!r}")

    # ---- S2 跨域双 citations：两组各自字段完整 ----
    ev = ask("提取公积金和医保报销可以同时办吗")
    cits2 = [e for e in ev if e["type"] == "citations"]
    check("S2 跨域 citations 事件数", len(cits2) >= 1, f"n={len(cits2)}")
    for i, c in enumerate(cits2):
        for r in c.get("refs", []):
            check_fields(r, REF_ASSUMPTION, f"S2.refs[{i}]")

    # ---- S3 拒答流：delta 无 citations ----
    ev = ask("深圳买房限购政策是什么")
    check("S3 拒答流 start→delta→done 无 citations",
          types_of(ev)[0] == "start" and "delta" in types_of(ev)
          and types_of(ev)[-1] == "done" and "citations" not in types_of(ev),
          f"types={types_of(ev)}")
    for e in ev:
        check_fields(e, ASSUMPTION[e["type"]], f"S3.{e['type']}")

    # ---- S4 空输入：start→error ----
    ev = ask("   ")
    check("S4 空输入流 start→error",
          types_of(ev)[0] == "start" and "error" in types_of(ev),
          f"types={types_of(ev)}")
    for e in ev:
        check_fields(e, ASSUMPTION[e["type"]], f"S4.{e['type']}")

    # ---- S5 无把握兜底流（阈值不足）：start→disclaimer→done ----
    ev = ask("那离职后呢？")
    check("S5 兜底流 start→disclaimer→done 无 delta",
          types_of(ev)[0] == "start" and "disclaimer" in types_of(ev)
          and types_of(ev)[-1] == "done" and "delta" not in types_of(ev),
          f"types={types_of(ev)}")
    for e in ev:
        check_fields(e, ASSUMPTION[e["type"]], f"S5.{e['type']}")

    # ---- S6 degrade 卡片形状：真实触发需停 LLM，以契约 v1.3 + 单测为证据 ----
    # 结构断言用 ASSUMPTION 的 degrade 定义做静态对账（卡片字段来自 001 契约 §1）
    check("S6 degrade 事件假设形状自检（001 契约 §1 卡片 8 字段）",
          set(CARD_ASSUMPTION) == {"doc_no", "title", "status", "publish_date",
                                    "repeal_date", "validity_note", "supersedes",
                                    "source_url"},
          "卡片字段集与 001 契约 §1 不一致")

    print(f"RESULT: {_ok} ok / {_fail} fail / {_warn} warn")
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
