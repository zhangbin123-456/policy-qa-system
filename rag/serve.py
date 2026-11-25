"""rag 检索服务：backend qa-service 的检索依赖（HTTP POST /retrieve）。

核心纯函数 retrieve_hits（embed_fn/rerank_fn 注入，离线可测）：
embedding → 001 filtered_search（时效过滤）→ hybrid_rerank（双路融合+重排）→
excerpt 条款片段提取 → 002 契约 citations refs 数据源。

FastAPI 路由为薄封装；生产组装（embed_http / rerank_http）在服务启动时注入。
"""
import functools
import json
import os
import re
import threading
import urllib.request
from typing import Callable

import psycopg
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from rag.retrieve.excerpt import clip_sentence, extract_excerpts
from rag.retrieve.filtered_search import filtered_search
from rag.retrieve.historical_intent import detect_historical_intent
from rag.retrieve.hybrid_rerank import hybrid_rerank

CANDIDATE_K = 30  # filtered_search 候选数（rerank 前，001 契约 §2 top_k 默认值）


def db_health(conn) -> bool:
    """/health 就绪探测（008 T007，契约 health.md）：DB SELECT 1 成功即健康。

    连接已关闭/不可达/查询失败一律 False——依赖不可达即不健康（就绪语义）。
    conn 为 psycopg3 连接（autocommit 只读连接，无悬空事务）。
    """
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
        return True
    except Exception:
        return False


def load_env_file(path: str) -> None:
    """最小 .env 加载（等价 bun --env-file）：KEY=VALUE 逐行解析，
    忽略空行与 # 注释（含行内 " #" 注释）；后加载覆盖先加载
    （.env.local 覆盖 .env 模板）；文件不存在则静默跳过。
    密钥只进 os.environ，不打印不落盘。"""
    try:
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, _, value = line.partition("=")
                key = key.strip()
                value = value.split(" #", 1)[0].strip()
                if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
                    value = value[1:-1]  # 引号包裹（bash source 同语义）
                if key:
                    os.environ[key] = value
    except FileNotFoundError:
        pass


def _default_env_files() -> list[str]:
    """env 加载顺序：.env 模板（路由配置）→ .env.local（真值密钥，覆盖）。"""
    root = os.path.join(os.path.dirname(__file__), "..")
    return [
        os.environ.get("RAG_ENV_FILE", os.path.join(root, ".env")),
        os.environ.get("RAG_ENV_LOCAL_FILE", os.path.join(root, ".env.local")),
    ]


def retrieve_hits(
    question: str,
    conn,
    embed_fn: Callable[[str], list],
    top_k: int = 5,
    rerank_fn: Callable | None = None,
    include_historical: bool = False,
    include_unconfirmed: bool = False,
    domain: str | None = None,
) -> list[dict]:
    """检索组装：返回 002 契约 citations refs 数据源形状。

    domain（FR-002 域过滤）：仅召回该域文件；跨域问题由调用方按域分别调用。
    历史询问自动接线（审查 I-5）：001 detect_historical_intent 命中时
    自动 include_historical（FR-005 历史询问按 001 规则，调用方无需传参）。
    """
    if detect_historical_intent(question):
        include_historical = True
    vec = embed_fn(question)
    hints = []
    for m in re.finditer(r"(\d{4})\s*年\s*(\d+)\s*号", question):
        rows = conn.execute(
            "SELECT doc_no FROM policies WHERE doc_no LIKE %s LIMIT 5",
            ("%〔" + m.group(1) + "〕" + m.group(2) + "号",)).fetchall()
        hints.extend(r[0] for r in rows)
    hits = filtered_search(conn, vec, top_k=CANDIDATE_K,
                           include_historical=include_historical,
                           include_unconfirmed=include_unconfirmed,
                           hint_doc_nos=hints or None)
    if domain:
        ids = [h["id"] for h in hits]
        if ids:
            rows = conn.execute(
                "SELECT id, domain FROM policies WHERE id = ANY(%s)",
                (ids,),
            ).fetchall()
            dmap = {r[0]: r[1] for r in rows}
            hits = [h for h in hits if dmap.get(h["id"]) == domain]
    top = hybrid_rerank(question, hits, top_k=top_k, rerank_fn=rerank_fn)
    out = []
    for h in top:
        row = conn.execute(
            "SELECT p.content_md, p.source_url,"
            " to_char(p.publish_date, 'YYYY-MM-DD'),"
            " to_char(p.repeal_date, 'YYYY-MM-DD'), p.validity_note,"
            " p.issuing_org,"
            " s.doc_no, s.title"
            " FROM policies p LEFT JOIN policies s ON s.id = p.supersedes_id"
            " WHERE p.id = %s",
            (h["id"],),
        ).fetchone()
        content_md, source_url, pub, repeal, note, org, s_doc, s_title = (
            row if row else (None, None, None, None, None, None, None, None))
        excerpts = extract_excerpts(content_md, question, top_n=5) if content_md else []
        ex = excerpts[0] if excerpts else {"clause": None, "text": None}
        clause = next((e["clause"] for e in excerpts if e["clause"]), ex["clause"])
        # 句子粒度（2026-11-25 修复）：excerpts 已是单句；clip 超限回退句界
        # 保整句（原 [:200] 硬截会把 chunk 中部关键句截掉，见 excerpt.py 头注）
        text = (" ".join(clip_sentence(e["text"] or "", 200)
                         for e in excerpts) if excerpts else None)
        out.append({
            "doc_no": h["doc_no"],
            "title": h["title"],
            "status": h["status"],
            "score": h["score"],
            "clause": clause,
            "excerpt": text,
            "source_url": source_url or "",
            "needs_disclaimer": bool(h.get("needs_disclaimer")),
            # PolicyValidityCard 字段（001 契约 §1，degrade 卡片组装用）
            "publish_date": pub,
            "repeal_date": repeal,
            "validity_note": note,
            # 002 契约 v1.5（2026-11-12）：CitationEntry 元信息行（发文机关）
            "issuing_org": org,
            "supersedes": {"doc_no": s_doc, "title": s_title} if s_doc else None,
        })
    return out


# ---- 生产组装：外部服务 HTTP 调用（T017 集成实测；单测走注入 fake） ----

def embed_http(question: str) -> list:
    """OpenAI 兼容 /embeddings 调用（EMBEDDING_PRIMARY 主 / BACKUP 备）。"""
    for env_name in ("EMBEDDING_PRIMARY", "EMBEDDING_BACKUP"):
        spec = os.environ.get(env_name, "")
        if not spec:
            continue
        account, model, base_url = spec.split(":", 2)
        api_key = os.environ.get({
            "dashscope": "DASHSCOPE_API_KEY",
            "siliconflow": "SILICONFLOW_API_KEY",
        }.get(account, ""), "")
        if not api_key:
            continue
        req = urllib.request.Request(
            f"{base_url}/embeddings",
            data=json.dumps({"model": model, "input": question}).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": f"Bearer {api_key}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read())
            return data["data"][0]["embedding"]
        except Exception:
            # 审查 I-3：read 阶段超时抛 TimeoutError（OSError 非 URLError）、
            # JSON 解析抛 ValueError——均须捕获切备，不得裸抛 500
            continue  # 切备
    raise RuntimeError("embedding 全部通道失败")


# ---- 外部调用缓存（T017 性能：同题多问命中缓存，绕开 embedding 免费档限频） ----

@functools.lru_cache(maxsize=256)
def embed_cached(question: str) -> tuple:
    """问题 → 向量缓存（确定性输出，同题必命中）。"""
    return tuple(embed_http(question))


@functools.lru_cache(maxsize=256)
def _rerank_cached(question: str, titles: tuple) -> tuple:
    """(问题, 标题序列) → 重排后标题序列缓存（同题同候选必命中）。"""
    docs = [{"title": t} for t in titles]
    return tuple(d["title"] for d in rerank_http(question, docs))


def rerank_cached(question: str, docs: list[dict]) -> list[dict]:
    """带缓存的重排：按标题序列命中；结果映射回原 docs 顺序。"""
    titles = tuple(d["title"] for d in docs)
    ordered = _rerank_cached(question, titles)
    by_title = {d["title"]: d for d in docs}
    return [by_title[t] for t in ordered if t in by_title]


def rerank_http(question: str, docs: list[dict]) -> list[dict]:
    """OpenAI 兼容 /rerank 调用（RERANK_PRIMARY 主 / BACKUP 备）。"""
    for env_name in ("RERANK_PRIMARY", "RERANK_BACKUP"):
        spec = os.environ.get(env_name, "")
        if not spec:
            continue
        account, model, base_url = spec.split(":", 2)
        api_key = os.environ.get({
            "dashscope": "DASHSCOPE_API_KEY",
            "siliconflow": "SILICONFLOW_API_KEY",
        }.get(account, ""), "")
        if not api_key:
            continue
        req = urllib.request.Request(
            f"{base_url}/rerank",
            data=json.dumps({
                "model": model,
                "query": question,
                "documents": [d["title"] for d in docs],
            }).encode(),
            headers={"Content-Type": "application/json",
                     "Authorization": f"Bearer {api_key}"},
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read())
            order = [r["index"] for r in
                     sorted(data["results"], key=lambda r: -r["relevance_score"])]
            return [docs[i] for i in order]
        except Exception:
            # 审查 I-3：读超时/JSON 错误均须降级回 RRF 原序，不得裸抛 500
            continue  # 切备
    return docs  # 重排服务不可用：降级回 RRF 原序（不阻塞问答）


def ensure_live(conn, connect_fn):
    """连接存活保障（code-review 2026-11-24）：SELECT 1 探活，失败则关旧连、
    用 connect_fn 重建——postgres 重启后本容器无需重启即自动恢复
    （contracts/health.md §4「恢复后自动转回 healthy」）。

    探活失败的原因（连接关闭/服务重启/网络抖动）统一按「旧连已死」处理。
    """
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1")
        return conn
    except Exception:
        try:
            conn.close()
        except Exception:
            pass
        return connect_fn()


class RetrieveRequest(BaseModel):
    question: str
    top_k: int = 5
    include_historical: bool = False
    include_unconfirmed: bool = False
    domain: str | None = None


def create_app(conn=None, embed_fn: Callable | None = None,
               rerank_fn: Callable | None = None) -> FastAPI:
    """FastAPI 应用工厂；依赖注入便于集成测试与生产组装。

    conn=None 时按环境变量自建 PG 连接（uvicorn --factory 启动用）。
    路由为同步 def（FastAPI 线程池并发）——单连接共享须持锁串行化
    （code-review 2026-11-24：曾与 /health 并发交错致连接竞态）。
    """
    for env_file in _default_env_files():
        load_env_file(env_file)

    def _connect():
        return psycopg.connect(
            host=os.environ.get("POSTGRES_HOST", "127.0.0.1"),
            port=int(os.environ.get("POSTGRES_HOST_PORT", "55432")),
            user=os.environ.get("POSTGRES_USER", "postgres"),
            # 生产无默认口令（code-review：与 backend 对齐，缺配即失败，
            # 不再静默回退 policy_dev_pw；开发口令由 compose dev 叠加注入）
            password=os.environ.get("POSTGRES_PASSWORD", ""),
            dbname=os.environ.get("POSTGRES_DB", "postgres"),
            autocommit=True)  # 检索只读连接：防 idle-in-transaction 悬空事务

    if conn is None:
        conn = _connect()

    _lock = threading.Lock()

    def _live():
        nonlocal conn
        conn = ensure_live(conn, _connect)
        return conn

    app = FastAPI(title="rag-retrieve")
    _embed = embed_fn or (lambda q: list(embed_cached(q)))
    _rerank = rerank_fn or rerank_cached

    @app.post("/retrieve")
    def retrieve(req: RetrieveRequest) -> dict:
        with _lock:
            return {"hits": retrieve_hits(
                req.question, _live(), _embed, top_k=req.top_k,
                rerank_fn=_rerank,
                include_historical=req.include_historical,
                include_unconfirmed=req.include_unconfirmed,
                domain=req.domain)}

    @app.get("/health")
    def health():
        with _lock:
            if db_health(_live()):
                return {"ok": True}
            return JSONResponse(status_code=503, content={"ok": False})

    return app
