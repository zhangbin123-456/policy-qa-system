"""临时：拼接 SSE delta 查看完整答案（用完即删）。"""
import json
import sys

path = sys.argv[1]
text = ""
for line in open(path, encoding="utf-8"):
    line = line.strip()
    if line.startswith('data: {"type":"delta"'):
        text += json.loads(line[6:])["text"]
print(text[:900])
