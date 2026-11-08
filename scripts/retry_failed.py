"""补抓 collect 日志中的 FAIL 条目（长延迟 4s + 5 次重试，应对站点限流）。

用法：python scripts/retry_failed.py <log_file> <channel>
"""
import io
import os
import re
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from scripts.collect_policies import collect_one, fetch  # noqa: E402

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"


def main():
    log_path = sys.argv[1]
    channel = sys.argv[2] if len(sys.argv) > 2 else "public"
    urls = []
    for line in io.open(log_path, encoding="utf-8"):
        m = re.search(r"FAIL (\S+):", line)
        if m:
            urls.append(m.group(1))
    urls = list(dict.fromkeys(urls))  # 去重保序
    ok = 0
    for u in urls:
        # 幂等跳过已抓
        mid = re.search(r"/(\d+)\.jhtml", u)
        if mid:
            meta_path = os.path.join("data", "raw", channel, mid.group(1), "meta.json")
            if os.path.exists(meta_path):
                continue
        for attempt in range(5):
            try:
                m = collect_one(channel, {"url": u, "title": "", "date": ""})
                ok += 1
                print("ok %s doc_no_len=%d body=%d" % (
                    u[-18:], len(m["doc_no"]), m["body_len"]), flush=True)
                break
            except Exception as ex:
                if attempt == 4:
                    print("STILL FAIL %s: %s" % (u[-20:], type(ex).__name__), flush=True)
                time.sleep(4)
        time.sleep(4)
    print("retried=%d ok=%d" % (len(urls), ok), flush=True)


if __name__ == "__main__":
    main()
