-- 005: 政策库浏览与数据采集支持列（第四步数据采集）
-- policy_level: 国家/省/市（004 FR-009 上位政策层级，001 入库标注）
-- attachment_kind: text/pdf/image（004 FR-007 降级判定用，采集时按附件判定）
-- raw_meta: 采集元信息 JSONB（附件清单/解析警告，004 T001 附件类型标记）
ALTER TABLE policies
    ADD COLUMN IF NOT EXISTS policy_level text,
    ADD COLUMN IF NOT EXISTS attachment_kind text,
    ADD COLUMN IF NOT EXISTS raw_meta jsonb;
