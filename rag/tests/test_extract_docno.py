# -*- coding: utf-8 -*-
"""004 T001 · doc_no 提取优先级测试（RED→GREEN）。

背景：public 新模板页（D0105Y）文号在 pubinfo-card（title="文号"），
正文首段含"政补助按照郑政办〔2023〕26号有关规定执行"——正文回退正则
在 pubinfo 解析前先命中错误片段，导致入库文号破碎。
修复：正文回退必须排在 pubinfo 文号之后（pubinfo 是官网信息细览区，权威）。
"""
import io
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from scripts.extract_jhtml import extract  # noqa: E402

BODY_PREFIX = '<div class="news_content_content">'
BODY_SUFFIX = '</div><div class="news_content_attachments"></div>'

HTML_WITH_PUBINFO = """<!DOCTYPE HTML><html><head>
<title>关于进一步做好城乡居民基本医疗保障有关工作的通知-政务公开</title>
</head><body>
%s政补助按照郑政办〔2023〕26号有关规定执行。
第二条 其他内容。%s
<ul class="pubinfo-card">
  <li><i icon="G" title="成文日期"></i><em>2026-10-30</em></li>
  <li><i icon="1" title="发布日期"></i><em>2026-10-30</em></li>
  <li><i icon="&#xe98d;" title="文号"></i><em>郑医保办〔2026〕37号</em></li>
  <li><i icon="V" title="发布机构"></i><em>郑州市医疗保障局</em></li>
</ul>
</body></html>""" % (BODY_PREFIX, BODY_SUFFIX)

HTML_NO_PUBINFO = """<!DOCTYPE HTML><html><head>
<title>旧模板通知-政务公开</title>
</head><body>
%s郑政办〔2023〕26号 关于印发某办法的通知。
第二条 其他内容。%s
</body></html>""" % (BODY_PREFIX, BODY_SUFFIX)


def run_extract(html: str, name: str) -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        hp = os.path.join(tmp, name + ".html")
        with io.open(hp, "w", encoding="utf-8") as f:
            f.write(html)
        extract(hp, tmp)
        with io.open(os.path.join(tmp, name + ".meta.json"),
                     encoding="utf-8") as f:
            return json.load(f)


def test_pubinfo_docno_wins_over_body_fallback():
    meta = run_extract(HTML_WITH_PUBINFO, "pub")
    assert meta["doc_no"] == "郑医保办〔2026〕37号", \
        "pubinfo 文号是权威来源，正文回退不得先抢占"


def test_body_fallback_still_works_without_pubinfo():
    meta = run_extract(HTML_NO_PUBINFO, "nopub")
    assert meta["doc_no"] == "郑政办〔2023〕26号"


# chs 旧模板：second-title 是副标题（"居民医保缴费延长至3月27日"），
# 不是文号——提取器必须校验文号形态，不合格时清空继续回退
HTML_CHS_SUBTITLE = """<!DOCTYPE HTML><html><head>
<title>2022年度城乡居民医保缴费延长！</title>
</head><body>
<div class="second-title">居民医保缴费延长至3月27日</div>
%s郑政办〔2023〕26号 关于印发某办法的通知。%s
</body></html>""" % (BODY_PREFIX, BODY_SUFFIX)


def test_second_title_not_docno_shaped_is_rejected():
    meta = run_extract(HTML_CHS_SUBTITLE, "chs")
    assert meta["doc_no"] != "居民医保缴费延长至3月27日", \
        "副标题不是文号，不得入库为 doc_no"


# 文号含空格（页面渲染断行）→ 清洗后入库
HTML_SPACED_DOCNO = """<!DOCTYPE HTML><html><head>
<title>某通知-政务公开</title>
</head><body>
<div class="second-title">郑医保办〔2022〕65 号</div>
%s正文。%s
</body></html>""" % (BODY_PREFIX, BODY_SUFFIX)


def test_docno_whitespace_stripped():
    meta = run_extract(HTML_SPACED_DOCNO, "spaced")
    assert meta["doc_no"] == "郑医保办〔2022〕65号"
