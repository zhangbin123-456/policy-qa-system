# -*- coding: utf-8 -*-
"""004 T001 · classify_domain 空格清洗测试（RED→GREEN）。

背景：清单 PDF 抽取的标题含换行空格（"基本医疗 保险费"），
"医疗保险"关键词被拆开 → 域外误跳过，277 失效清单只命中 4 条。
修复：匹配前去除半角/全角空格。
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))
from scripts.ingest_policies import classify_domain  # noqa: E402


def test_keyword_split_by_halfwidth_space():
    assert classify_domain("用人单位缴纳过渡性基本医疗 保险费有关问题的补充通知") == "医保"


def test_keyword_split_by_fullwidth_space():
    assert classify_domain("郑州市城镇职工基本医疗　保险转诊急诊管理办法") == "医保"


def test_normal_titles_still_match():
    assert classify_domain("郑州市住房公积金管理条例") == "公积金"
    assert classify_domain("郑州市人才落户政策实施办法") == "落户"


def test_unrelated_titles_still_skip():
    assert classify_domain("郑州市医疗器械经营监督管理办法") == ""
    assert classify_domain("郑州市城市道路交通管理办法") == ""
