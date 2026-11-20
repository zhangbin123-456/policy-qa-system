# -*- coding: utf-8 -*-
"""demo_rehearsal.py - 演示路径真栈演练（2026-11-19 阶段 B）

按 docs/interview/demo-script.md 剧本逐题实问 POST /qa（SSE 流），记录：
  - 首字符耗时（第一个 delta 事件）
  - 完成耗时（done.latency_ms）
  - 事件序列（citations / temporal_guard / disclaimer 出现与否）
  - 答案全文（保存 JSONL 供人工判定）

用法: python scripts/demo_rehearsal.py
输出: 控制台 ASCII 摘要 + .devstack/rehearsal-2026-11-19.jsonl
"""
import json
import os
import sys
import time
import urllib.request

BACKEND = "http://localhost:3000/qa"
OUT = os.path.join(os.path.dirname(__file__), "..", ".devstack", "rehearsal-2026-11-19.jsonl")

# (镜头, 问题, session_key)  session_key 相同 = 复用同一 session（追问链）
QUESTIONS = [
    ("L1", "租房提取公积金需要什么材料、能提多少？", "s1"),
    ("L3", "那离职后呢？", "s1"),
    ("L4", "2021 年郑州公积金租房提取每月最高多少？", "s2"),
    ("L4b", "郑州公积金贷款最高额度是多少？", "s3"),
    ("L0b", "深圳买房限购政策是什么？", "s4"),
    ("L5b", "门诊看病医保能报销吗，比例多少？", "s5"),
]


def ask(question: str, session_id: str | None) -> dict:
    body = json.dumps({"question": question, **({"session_id": session_id} if session_id else {})}).encode("utf-8")
    req = urllib.request.Request(BACKEND, data=body, headers={"Content-Type": "application/json"})
    t0 = time.time()
    events, text_parts, first_char = [], [], None
    session_id_out = None
    with urllib.request.urlopen(req, timeout=90) as resp:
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
                session_id_out = ev.get("session_id")
            if ev["type"] == "delta" and ev.get("text"):
                if first_char is None:
                    first_char = time.time() - t0
                text_parts.append(ev["text"])
            if ev["type"] == "done":
                done_ms = ev.get("latency_ms")
    return {
        "session_id": session_id_out,
        "first_char_s": round(first_char, 2) if first_char is not None else None,
        "done_ms": done_ms,
        "events": events,
        "answer": "".join(text_parts),
    }


def main() -> None:
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    sessions: dict[str, str] = {}
    with open(OUT, "w", encoding="utf-8") as f:
        for tag, q, skey in QUESTIONS:
            sid = sessions.get(skey)
            print(f"\n== {tag}: {q}")
            rec = ask(q, sid)
            if rec["session_id"]:
                sessions.setdefault(skey, rec["session_id"])
            print(f"   first_char: {rec['first_char_s']}s  done: {rec['done_ms']}ms")
            print(f"   events: {' > '.join(rec['events'])}")
            guard = any(e == "temporal_guard" for e in rec["events"])
            print(f"   temporal_guard: {'YES' if guard else 'no'}")
            answer_preview = rec["answer"].replace("\n", " ")[:120]
            print(f"   answer: {answer_preview}")
            f.write(json.dumps({"tag": tag, "question": q, **rec}, ensure_ascii=False) + "\n")
    print(f"\nSaved: {OUT}")


if __name__ == "__main__":
    sys.exit(main())
