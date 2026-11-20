# -*- coding: utf-8 -*-
"""demo_rehearsal2.py - 陷阱题配方复测（增量演练，2026-11-19）

验证 LEARNINGS 2026-11-16 真栈配方：陷阱题「2025年度缴存基数现在还有效吗？」
触发 temporal_guard（对比卡），现行题反证不触发。
"""
import json
import os
import sys
import time
import urllib.request

BACKEND = "http://localhost:3000/qa"
OUT = os.path.join(os.path.dirname(__file__), "..", ".devstack", "rehearsal2-2026-11-19.jsonl")

QUESTIONS = [
    ("TRAP", "2025年度缴存基数现在还有效吗？"),
    ("CTRL", "郑州公积金贷款最高额度是多少？"),
]


def ask(question: str) -> dict:
    body = json.dumps({"question": question}).encode("utf-8")
    req = urllib.request.Request(BACKEND, data=body, headers={"Content-Type": "application/json"})
    t0 = time.time()
    events, text_parts, first_char, guard_data = [], [], None, None
    with urllib.request.urlopen(req, timeout=120) as resp:
        for raw in resp:
            line = raw.decode("utf-8", errors="replace").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if not payload:
                continue
            ev = json.loads(payload)
            events.append(ev["type"])
            if ev["type"] == "delta" and ev.get("text"):
                if first_char is None:
                    first_char = time.time() - t0
                text_parts.append(ev["text"])
            if ev["type"] == "temporal_guard":
                guard_data = ev.get("expired")
            if ev["type"] == "done":
                done_ms = ev.get("latency_ms")
    return {
        "first_char_s": round(first_char, 2) if first_char is not None else None,
        "done_ms": done_ms,
        "events": events,
        "guard": guard_data,
        "answer": "".join(text_parts),
    }


def main() -> None:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        for tag, q in QUESTIONS:
            print(f"\n== {tag}: {q}")
            rec = ask(q)
            print(f"   first_char: {rec['first_char_s']}s  done: {rec['done_ms']}ms")
            print(f"   temporal_guard: {'YES' if rec['guard'] else 'no'}")
            if rec["guard"]:
                for g in rec["guard"]:
                    print(f"     expired: {g['doc_no']} [{g['status']}] supersedes={g.get('supersedes')}")
            f.write(json.dumps({"tag": tag, "question": q, **rec}, ensure_ascii=False) + "\n")
    print(f"\nSaved: {OUT}")


if __name__ == "__main__":
    sys.exit(main())
