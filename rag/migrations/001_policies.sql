-- 001_policies.sql：policies 表
-- 字段与约束按 specs/001-policy-expiry-filtering/data-model.md 逐字落实
-- DB 层约束对应验证规则 1-3（其余规则在 filtered_search / annotate 层实现）
CREATE TABLE IF NOT EXISTS policies (
  id BIGSERIAL PRIMARY KEY,                          -- 整数/自增，主键
  title TEXT NOT NULL,                               -- 必填
  doc_no TEXT NOT NULL,                              -- 文号，必填
  issuing_org TEXT NOT NULL,                         -- 发文机关，必填
  publish_date DATE NOT NULL,                        -- 必填
  effective_date DATE,                               -- 可空
  repeal_date DATE,                                  -- 可空
  status TEXT NOT NULL
    CHECK (status IN ('现行有效', '已废止', '已修订', '未确认')),  -- 四值枚举（FR-001）
  validity_note TEXT,                                -- 可空；判定依据（FR-010）
  supersedes_id BIGINT REFERENCES policies(id),      -- 可空外键（FR-009）
  source_url TEXT NOT NULL,                          -- 官方来源链接（宪法 III）
  content_md TEXT,                                   -- 条款切分后的正文
  content_hash TEXT,                                 -- 变更追踪
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),     -- 自动更新
  -- 规则 2：status=已废止 且 repeal_date 空 → validity_note 必填（FR-010）
  CONSTRAINT chk_repeal_note CHECK (
    NOT (status = '已废止' AND repeal_date IS NULL AND validity_note IS NULL)
  ),
  -- 规则 3：supersedes_id 非空 → status 必须为 已修订（FR-009）
  CONSTRAINT chk_supersedes_status CHECK (
    NOT (supersedes_id IS NOT NULL AND status <> '已修订')
  )
);
