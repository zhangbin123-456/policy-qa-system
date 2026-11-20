# -*- coding: utf-8 -*-
"""demo_rehearsal3.py - 追问链修复复测（2026-11-20）

验证 2026-11-20 修复：追问「那离职后呢？」检索词增强后不再走阈值兜底，
能生成带引用的答案（AC-F1-04 真栈验证）。
"""
import json
import os
import sys
import time
import urllib.request

BACKEND = "http://localhost:3000/qa"
OUT = os.path.join(os.path.dirname(__file__), "..", ".devstack", "rehearsal3-2026-11-20.jsonl")


def ask(question: str, session_id: str | None) -> dict:
    body = json.dumps({"question": question, **({"session_id": session_id} if session_id else {})}).encode("utf-8")
    req = urllib.request.Request(BACKEND, data=body, headers={"Content-Type": "application/json"})
    t0 = time.time()
    events, text_parts, first_char, sid_out, cites = [], [], None, None, None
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
            if ev["type"] == "start":
                sid_out = ev.get("session_id")
            if ev["type"] == "delta" and ev.get("text"):
                if first_char is None:
                    first_char = time.time() - t0
                text_parts.append(ev["text"])
            if ev["type"] == "citations":
                cites = [r["policy_doc_no"] for r in ev.get("refs", [])]
            if ev["type"] == "done":
                done_ms = ev.get("latency_ms")
    return {
        "session_id": sid_out,
        "first_char_s": round(first_char, 2) if first_char is not None else None,
        "done_ms": done_ms,
        "events": events,
        "citations": cites,
        "answer": "".join(text_parts),
    }


def main() -> None:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        rec1 = ask("租房提取公积金需要什么材料、能提多少？", None)
        print(f"== L1 first_char={rec1['first_char_s']}s done={rec1['done_ms']}ms events_ok={'citations' in rec1['events']}")
        rec2 = ask("那离职后呢？", rec1["session_id"])
        print(f"== L3 first_char={rec2['first_char_s']}s done={rec2['done_ms']}ms")
        print(f"   events: {' > '.join(rec2['events'])}")
        print(f"   has_answer: {len(rec2['answer']) > 50}")
        print(f"   citations: {rec2['citations']}")
        for r in (rec1, rec2):
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"Saved: {OUT}")


if __name__ == "__main__":
    sys.exit(main())
