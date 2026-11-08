"""样本试跑：分析 jhtml 文章页结构（ASCII-only 输出，避免 GBK 控制台问题）。"""
import io
import re
import sys

path = sys.argv[1]
html = io.open(path, encoding="utf-8", errors="ignore").read()

print("== title tag ==")
m = re.search(r"<title>([^<]+)</title>", html)
print(m.group(1) if m else "NONE")

print("== content-ish classes ==")
for m in re.finditer(r'class="([^"]*(?:content|article|TRS_Editor|main)[^"]*)"', html):
    print("CLASS:", m.group(1))

print("== attachment-ish links ==")
for m in re.finditer(r'href="([^"]+)"', html):
    u = m.group(1)
    if re.search(r"\.(pdf|docx?|wps|ofd|xlsx?|zip)|attachment", u, re.I):
        print(u)

print("== meta (date/org) hints ==")
for m in re.finditer(r'(发布[^<]{0,40}|成文[^<]{0,40}|20\d\d-\d\d-\d\d)', html):
    print(m.group(0))
