"""样本试跑：从 jhtml 文章页提取标题/文号/来源/日期/正文/附件，写入 UTF-8 文件。

用法: python scripts/extract_jhtml.py <input.html> <out_dir>
输出: <out_dir>/<name>.meta.json + <name>.content.txt
字段: title / doc_no / issuing_org / publish_date / attachments / body
"""
import html as html_mod
import io
import json
import os
import re
import sys


def _clean(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text)
    text = html_mod.unescape(text)
    return re.sub(r"[ \t　]+", " ", text).strip()


def read_html(path: str) -> str:
    """读 HTML 并嗅探编码：按「CJK 汉字占比」在 UTF-8 与 GBK 间选择。

    public 平台部分栏目（如 D0103X）实际 GBK 编码却声明 charset=utf-8；
    GBK 中文字节大多恰好是合法 UTF-8 多字节序列（解码出无意义字符而非报错），
    故不能用 strict 成败判断，只能按解码产物的中文可读性打分。"""
    data = io.open(path, "rb").read()
    best, best_score = "", -1
    for enc in ("utf-8", "gbk"):
        try:
            t = data.decode(enc, errors="strict")
        except UnicodeDecodeError:
            continue
        cjk = sum(1 for ch in t if "一" <= ch <= "鿿")
        score = cjk / max(len(t), 1)
        if score > best_score:
            best, best_score = t, score
    if best:
        return best
    return data.decode("utf-8", errors="ignore")


def extract(path: str, out_dir: str) -> dict:
    raw = read_html(path)

    def grab(cls, limit=1):
        ms = re.findall(r'class="%s"[^>]*>(.*?)</div>' % cls, raw, re.S)
        return [_clean(m) for m in ms[:limit]]

    title = ""
    for cls in ("big-title", "content-small-title"):
        t = grab(cls)
        if t and t[0]:
            title = t[0]
            break
    if not title:
        mt = re.search(r'class="multiline-title"[^>]*>(.*?)</div>', raw, re.S)
        if mt:
            title = _clean(mt.group(1)).replace("\n", "")
    if not title:
        # 004 T001：<title> 标签回退（public 旧模板/规章库页面），
        # 剥离平台后缀（-政务公开 / - 郑州市人民政府规章库）
        tt = re.search(r"<title[^>]*>([^<]+)</title>", raw, re.S)
        if tt:
            title = _clean(tt.group(1))
            title = re.split(r"-\s*政务公开|-\s*郑州市人民政府规章库", title)[0]
            title = title.strip()
    doc_no = ""
    for cls in ("second-title", "content-docnum"):
        d = grab(cls)
        if d and d[0]:
            doc_no = d[0]
            break
    # 004 T001：second-title 在 chs 旧模板是副标题不是文号——
    # 非文号形态（无 〔YYYY〕N号 / 令第N号）的抓取值清空，走后续回退。
    # 校验前先剔空白（页面渲染断行"65 号"是同一文号）
    if doc_no and not re.search(
            r"[一-鿿]{1,12}(?:〔\d{4}〕\d+号|令第\d+号)$",
            re.sub(r"\s+", "", doc_no)):
        doc_no = ""

    # 正文区（doc_no 回退需要，提前提取；支持 zzgjj/chs 与 public 两套类名）
    body = ""
    m = re.search(r'news_content_content[^>]*>(.*?)(?:news_content_attachments|<div class="\s*$)', raw, re.S)
    if not m:
        m = re.search(r'content-txt[^>]*>(.*?)(?:content-relative|table_additional_reminder|main-foot|<div class="\s*$)', raw, re.S)
    if m:
        body = re.sub(r"<[^>]+>", "", m.group(1))
        body = html_mod.unescape(body)
        body = re.sub(r"[ \t　]+", " ", body)
        body = re.sub(r" *\n *", "\n", body)
        body = re.sub(r"\n{3,}", "\n\n", body).strip()

    small = grab("content-small-title") or [""]
    org, date = "", ""
    m = re.search(r"来源[:：]\s*([^\s&]+)", small[0])
    if m:
        org = m.group(1)
    m = re.search(r"时间[:：]\s*(20\d{2}-\d{2}-\d{2})", small[0])
    if not m:
        m = re.search(r"(20\d{2}-\d{2}-\d{2})", small[0])
    if m:
        date = m.group(1)

    # public 平台信息细览区（官方结构化元信息，含有效性字段）
    pubinfo = {}
    mi = re.search(r'pubinfo-card(.*?)</ul>', raw, re.S)
    if mi:
        for pm in re.finditer(r'<i icon="[^"]*" title="([^"]+)"></i>\s*<em>([^<]*)</em>', mi.group(1)):
            pubinfo[pm.group(1)] = pm.group(2).strip()
    if pubinfo:
        if not org and pubinfo.get("发布机构"):
            org = pubinfo["发布机构"]
        if not date and pubinfo.get("发布日期"):
            date = pubinfo["发布日期"]
        if not doc_no and pubinfo.get("文号"):
            doc_no = pubinfo["文号"]

    # 文号回退（最后手段）：second-title/pubinfo 均无 → 正文开头找「XX〔YYYY〕N号」。
    # 004 T001：必须在 pubinfo 之后——pubinfo 是官网信息细览区（权威），
    # 正文引用片段（"政补助按照郑政办〔2023〕26号"）不得先抢占
    if not doc_no:
        m = re.search(r"[一-鿿]{2,8}〔\d{4}〕\d+号", body)
        if m:
            doc_no = m.group(0)

    atts = []
    m = re.search(r"news_content_attachments(.*?)(?:news_content_other|<div class=\"\s*$)", raw, re.S)
    if m:
        for a in re.finditer(r'href="([^"]+)"[^>]*>([^<]*)<', m.group(1)):
            atts.append({"url": a.group(1), "name": _clean(a.group(2))})
    if not atts:
        # fallback：全页扫描附件类链接
        seen = set()
        for a in re.finditer(r'href="([^"]+)"[^>]*>([^<]{0,60})<', raw):
            if re.search(r"\.(pdf|docx?|wps|ofd|xlsx?|zip|jpe?g|png)(\?|$)", a.group(1), re.I):
                if a.group(1) not in seen:
                    seen.add(a.group(1))
                    atts.append({"url": a.group(1), "name": _clean(a.group(2))})

    # 004 T001：文号清洗——页面渲染断行会带空格（"郑医保办〔2022〕65 号"），
    # 文号语义上不含空白，统一剔除
    doc_no = re.sub(r"\s+", "", doc_no)

    meta = {"title": title, "doc_no": doc_no, "issuing_org": org,
            "publish_date": date, "attachments": atts, "body_len": len(body),
            "pubinfo": pubinfo}
    base = os.path.splitext(os.path.basename(path))[0]
    with io.open(os.path.join(out_dir, base + ".meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    with io.open(os.path.join(out_dir, base + ".content.txt"), "w", encoding="utf-8") as f:
        f.write(title + "\n" + doc_no + "\n" + org + " " + date + "\n\n" + body)
    return meta


if __name__ == "__main__":
    m = extract(sys.argv[1], sys.argv[2])
    print("title_len=%d doc_no_len=%d org_len=%d date=%s body_len=%d attachments=%d" % (
        len(m["title"]), len(m["doc_no"]), len(m["issuing_org"]),
        m["publish_date"], m["body_len"], len(m["attachments"])))
