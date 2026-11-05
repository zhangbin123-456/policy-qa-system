"""rag 检索服务：backend qa-service 的检索依赖（HTTP POST /retrieve）。

核心纯函数 retrieve_hits（embed_fn/rerank_fn 注入，离线可测）：
embedding → 001 filtered_search（时效过滤）→ hybrid_rerank（双路融合+重排）→
excerpt 条款片段提取 → 002 契约 citations refs 数据源。

FastAPI 路由为薄封装；生产组装（embed_http / rerank_http）在服务启动时注入。
"""
import json
import os
import urllib.error
import urllib.request
from typing import Callable

from fastapi import FastAPI
from pydantic import BaseModel

from rag.retrieve.excerpt import extract_excerpts
from rag.retrieve.filtered_search import filtered_search
from rag.retrieve.hybrid_rerank import hybrid_rerank

CANDIDATE_K = 30  # filtered_search 候选数（rerank 前，001 契约 §2 top_k 默认值）


def retrieve_hits(
    question: str,
    conn,
    embed_fn: Callable[[str], list],
    top_k: int = 5,
    rerank_fn: Callable | None = None,
    include_historical: bool = False,
    include_unconfirmed: bool = False,
) -> list[dict]:
    """检索组装：返回 002 契约 citations refs 数据源形状。"""
    vec = embed_fn(question)
    hits = filtered_search(conn, vec, top_k=CANDIDATE_K,
                           include_historical=include_historical,
                           include_unconfirmed=include_unconfirmed)
    top = hybrid_rerank(question, hits, top_k=top_k, rerank_fn=rerank_fn)
    out = []
    for h in top:
        row = conn.execute(
            "SELECT content_md, source_url FROM policies WHERE id = %s",
            (h["id"],),
        ).fetchone()
        content_md, source_url = row if row else (None, None)
        excerpts = extract_excerpts(content_md, question, top_n=1) if content_md else []
        ex = excerpts[0] if excerpts else {"clause": None, "text": None}
        out.append({
            "doc_no": h["doc_no"],
            "title": h["title"],
            "status": h["status"],
            "score": h["score"],
            "clause": ex["clause"],
            "excerpt": ex["text"],
            "source_url": source_url or "",
            "needs_disclaimer": bool(h.get("needs_disclaimer")),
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
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read())
            return data["data"][0]["embedding"]
        except (urllib.error.URLError, KeyError, IndexError):
            continue  # 切备
    raise RuntimeError("embedding 全部通道失败")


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
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read())
            order = [r["index"] for r in
                     sorted(data["results"], key=lambda r: -r["relevance_score"])]
            return [docs[i] for i in order]
        except (urllib.error.URLError, KeyError, IndexError):
            continue  # 切备
    return docs  # 重排服务不可用：降级回 RRF 原序（不阻塞问答）


class RetrieveRequest(BaseModel):
    question: str
    top_k: int = 5
    include_historical: bool = False
    include_unconfirmed: bool = False


def create_app(conn, embed_fn: Callable | None = None,
               rerank_fn: Callable | None = None) -> FastAPI:
    """FastAPI 应用工厂；依赖注入便于集成测试与生产组装。"""
    app = FastAPI(title="rag-retrieve")
    _embed = embed_fn or embed_http
    _rerank = rerank_fn or rerank_http

    @app.post("/retrieve")
    def retrieve(req: RetrieveRequest) -> dict:
        return {"hits": retrieve_hits(
            req.question, conn, _embed, top_k=req.top_k, rerank_fn=_rerank,
            include_historical=req.include_historical,
            include_unconfirmed=req.include_unconfirmed)}

    @app.get("/health")
    def health() -> dict:
        return {"ok": True}

    return app
