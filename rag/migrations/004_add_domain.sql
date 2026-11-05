-- 004_add_domain.sql：policies 增加领域列（002 实现）
-- 001 契约 §2：domain 检索过滤参数「由 F1 实现，本 feature 不落库」→ 002 落库。
-- 取值：公积金 / 医保 / 落户 / NULL（未分类，默认不参与域过滤召回）
ALTER TABLE policies ADD COLUMN IF NOT EXISTS domain text;
