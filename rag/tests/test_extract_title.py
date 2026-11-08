# -*- coding: utf-8 -*-
"""004 T001 · extract_jhtml 标题回退测试（RED→GREEN）。

背景：public 旧模板页面标题在 <title role="document"> 标签内
（"郑州市人民政府关于印发郑州市居住证管理暂行办法的通知-政务公开"），
抽取器仅认 big-title/content-small-title/multiline-title 类 → title 空
→ ingest 域外误跳过。修复：<title> 标签回退 + 平台后缀剥离。
"""
import io
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from scripts.extract_jhtml import extract  # noqa: E402

HTML_PUB = """<!DOCTYPE HTML><html><head>
<title role="document" aria-description="x">郑州市人民政府关于印发郑州市居住证管理暂行办法的通知-政务公开</title>
</head><body><div class="content">正文</div></body></html>"""

HTML_GUIZHANG = """<!DOCTYPE HTML><html><head>
<title role="document">郑州市城市道路交通安全设施管理办法 - 郑州市人民政府规章库</title>
</head><body><div class="content">正文</div></body></html>"""


def run_extract(html: str, name: str) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        hp = os.path.join(tmp, name + ".html")
        with io.open(hp, "w", encoding="utf-8") as f:
            f.write(html)
        extract(hp, tmp)
        with io.open(os.path.join(tmp, name + ".meta.json"),
                     encoding="utf-8") as f:
            return json.load(f)


def test_title_fallback_from_title_tag_public():
    meta = run_extract(HTML_PUB, "pub")
    assert meta["title"] == "郑州市人民政府关于印发郑州市居住证管理暂行办法的通知"


def test_title_fallback_from_title_tag_guizhang():
    meta = run_extract(HTML_GUIZHANG, "gz")
    assert meta["title"] == "郑州市城市道路交通安全设施管理办法"
