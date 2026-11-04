-- 002_embedding.sql：policies 增加向量列（2026-11-04 用户裁决：方案 A）
-- 一个 chunk = 一条条款 → 一条 policy 一行，向量+元数据+时效同表同查询
CREATE EXTENSION IF NOT EXISTS vector;
ALTER TABLE policies ADD COLUMN IF NOT EXISTS embedding vector(1024);
CREATE INDEX IF NOT EXISTS policies_embedding_hnsw
  ON policies USING hnsw (embedding vector_cosine_ops);
