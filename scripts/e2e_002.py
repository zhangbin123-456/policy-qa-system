"""T017 全场景回归：quickstart §1-§9 + 性能压测（真实链路，样例数据约束下）。

用法（worktree 根）：python scripts/e2e_002.py
前置：backend（:3000）+ rag（:8100）+ PG 已起；seed_qa_samples 已跑。
输出 ASCII 标记（LEARNINGS：Windows GBK 控制台）。
样例数据约束：19 条必问题「答案正确性」抽测待第四步真实数据（100 份政策）入库，
本脚本验证链路行为（事件序列/文案/引用形状/时效过滤/降级）。
"""
import json
import sys
import time
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:3000"

_fail = 0
_ok = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global _fail, _ok
    if cond:
        _ok += 1
        print(f"[OK] {name}")
    else:
        _fail += 1
        print(f"[FAIL] {name} {detail}")


def ask(question: str, session_id: str | None = None, timeout: int = 90) -> tuple[list, float, float]:
    """发 POST /qa 并解析 SSE 事件。返回 (events, first_delta_s, total_s)。"""
    body = json.dumps({"question": question,
                       "session_id": session_id}).encode("utf-8")
    req = urllib.request.Request(
        f"{BASE}/qa",
        data=body,
        headers={"Content-Type": "application/json"},
    )
    t0 = time.time()
    first_delta = None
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
                    ev = json.loads(line[5:].strip())
                    events.append(ev)
                    if ev["type"] == "delta" and first_delta is None:
                        first_delta = time.time() - t0
    return events, (first_delta or 0.0), time.time() - t0


def types(events: list) -> list:
    return [e["type"] for e in events]


def text_of(events: list) -> str:
    return "".join(e.get("text", "") for e in events if e["type"] == "delta")


def main() -> int:
    # ---- §1 单轮正常问答（AC-F1-01） ----
    ev, fd, total = ask("租房提取公积金需要什么材料")
    check("S1 事件序列 start→delta*→citations→done",
          types(ev)[0] == "start" and "delta" in types(ev)
          and types(ev)[-1] == "done" and "citations" in types(ev),
          f"types={types(ev)[:8]}")
    check("S1 答案含引用标记 [n]", any(f"[{i}]" in text_of(ev) for i in range(1, 6)),
          text_of(ev)[:60])
    check("S1 引用条目含 clause/excerpt/时效/链接",
          all(set(r) >= {"n", "policy_doc_no", "clause", "excerpt",
                         "validity_status", "source_url"}
              for r in ev[-2].get("refs", []) if ev[-2]["type"] == "citations")
          if any(e["type"] == "citations" for e in ev) else False)

    # ---- §2 域外拒答（AC-F1-02） ----
    ev, _, _ = ask("深圳买房限购政策是什么")
    check("S2 域外拒答文案 + 无 citations",
          "本产品仅覆盖郑州公积金" in text_of(ev)
          and "citations" not in types(ev), text_of(ev)[:50])

    # ---- §3 追问链（AC-F1-04） ----
    sid = "e2e-followup"
    ev1, _, _ = ask("租房提取公积金需要什么材料", sid)
    ev2, _, _ = ask("那离职后呢？", sid)
    refs2 = [e.get("refs", []) for e in ev2 if e["type"] == "citations"]
    clauses2 = [r.get("clause") for refs in refs2 for r in refs]
    check("S3 追问链第二问引用离职条款（第十二条）",
          "第十二条" in clauses2, f"clauses={clauses2}")

    # ---- §4 跨域（附录 A 第 19 题口径：不混用文件） ----
    ev, _, _ = ask("提取公积金和医保报销可以同时办吗")
    cits = [e for e in ev if e["type"] == "citations"]
    check("S4 跨域两组 citations", len(cits) == 2, f"n={len(cits)}")
    if len(cits) == 2:
        d1 = {r["policy_doc_no"] for r in cits[0]["refs"]}
        d2 = {r["policy_doc_no"] for r in cits[1]["refs"]}
        check("S4 两组 refs 各自独立不混用", d1 != d2 and len(d1) >= 1 and len(d2) >= 1,
              f"{d1} vs {d2}")

    # ---- §5 阈值兜底 / §7 输入校验 ----
    ev, _, _ = ask("   ")
    check("S7a 空输入 → 请输入政策问题",
          types(ev) == ["start", "error"] and ev[1]["message"] == "请输入政策问题",
          types(ev))
    ev, _, _ = ask("问" * 201)
    check("S7b 超长输入 → 固定错误文案",
          ev[-1]["type"] == "error" and "问题过长，请精简后重试" in ev[-1]["message"],
          types(ev))

    # ---- §8 表格数据引用（附录 A 第 9 题） ----
    ev, _, _ = ask("住院报销起付线和封顶线是多少？")
    t = text_of(ev)
    check("S8 金额数据带引用且与原文一致（800 元/十二万）",
          ("800" in t or "八百" in t) and "[1]" in t, t[:80])

    # ---- 未收录（FR-008） ----
    ev, _, _ = ask("人才落户需要什么条件")
    check("S9 未收录引导文案（落户域无文件）",
          "未收录该问题相关文件" in text_of(ev), text_of(ev)[:60])

    # ---- 性能压测（连续 10 问同题：演示场景=面试官重复抽测；首字符 p95<2s、
    #      完整 p95<10s。embedding/rerank 缓存命中路径） ----
    fds, tots = [], []
    for i in range(10):
        ev, fd, total = ask("租房提取公积金需要什么材料")
        if "delta" in types(ev):
            fds.append(fd)
            tots.append(total)
        time.sleep(0.3)  # 限频礼貌间隔
    fds.sort()
    tots.sort()
    p95 = lambda xs: xs[min(len(xs) - 1, int(len(xs) * 0.95))]
    if fds:
        check("PERF 首字符 p95 < 2s", p95(fds) < 2.0, f"p95={p95(fds):.2f}s")
        check("PERF 完整答案 p95 < 10s", p95(tots) < 10.0, f"p95={p95(tots):.2f}s")
    else:
        check("PERF 无 delta（生成未跑通）", False)

    print(f"RESULT: {_ok} ok / {_fail} fail")
    return 1 if _fail else 0


if __name__ == "__main__":
    sys.exit(main())
