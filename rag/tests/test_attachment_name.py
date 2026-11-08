# -*- coding: utf-8 -*-
"""004 T001 · collect_policies.attachment_name 单元测试（RED→GREEN）。

背景（LEARNINGS 004 补充）：附件 URL 的 %-编码长中文名 + worktree 长路径
超过 Windows MAX_PATH(260) → open() 报 OSError 22，采集静默失败
（曾被误判为站点限流）。命名助手负责：URL 解码 + 截断 + 非法字符替换 +
同页重名追加序号 + 旧编码名复用（幂等）。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from scripts.collect_policies import attachment_name  # noqa: E402

LONG_URL = ("https://public.zhengzhou.gov.cn/upload/%E9%83%91%E5%B7%9E%E5%B8%82"
            "%E4%BA%BA%E6%B0%91%E6%94%BF%E5%BA%9C%E5%85%B3%E4%BA%8E%E9%83%91"
            "%E5%B7%9E%E5%B8%82%E5%BB%BA%E8%AE%BE%E4%B8%AD%E5%9B%BD%E5%88%B6"
            "%E9%80%A0%E5%BC%BA%E5%B8%82%E8%8B%A5%E5%B9%B2%E6%94%BF%E7%AD%96"
            "%E7%9A%84%E8%A1%A5%E5%85%85%E6%84%8F%E8%A7%81.pdf")


def test_long_encoded_name_is_decoded_and_truncated():
    name = attachment_name(LONG_URL, set())
    assert name.endswith(".pdf")
    assert len(name) <= 44, "base40+ext 上限，防 MAX_PATH"
    assert name.startswith("郑州市人民政府关于郑州")
    assert "%" not in name


def test_short_ascii_name_unchanged():
    assert attachment_name("https://x.com/upload/2025-01.pdf", set()) == "2025-01.pdf"


def test_invalid_windows_chars_sanitized():
    name = attachment_name("https://x.com/a%3Cb%3Ec%3A%22d.pdf", set())
    assert name == "a_b_c__d.pdf"


def test_empty_basename_fallback():
    assert attachment_name("https://x.com/upload/", set()) == "attachment"


def test_collision_gets_numeric_suffix():
    # enc（%编码）与解码后文件名不同，才可能发生"不同 URL 同名"冲突
    enc = "".join("%%%02X" % b for b in "医保.pdf".encode("utf-8"))
    existing = {"医保.pdf"}
    assert attachment_name("https://x.com/upload/" + enc, existing) == "医保_2.pdf"
    existing.add("医保_2.pdf")
    assert attachment_name("https://x.com/upload/" + enc, existing) == "医保_3.pdf"


def test_old_encoded_name_reused_for_idempotency():
    enc = "郑政文2015--224.pdf".encode("utf-8")
    quoted = "".join("%%%02X" % b for b in enc)
    existing = {quoted}
    name = attachment_name("https://x.com/upload/" + quoted, existing)
    assert name == quoted, "旧归档 %-编码名存在时直接复用，不重复下载"
