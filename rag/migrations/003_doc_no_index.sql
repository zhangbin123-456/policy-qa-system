-- 003_doc_no_index.sql：文号索引（修订链落库/种子/替代组装均按 doc_no 查询）
CREATE INDEX IF NOT EXISTS policies_doc_no_idx ON policies (doc_no);
