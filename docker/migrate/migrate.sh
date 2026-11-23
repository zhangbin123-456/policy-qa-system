#!/bin/sh
# migrate.sh - 按文件名字典序应用 /migrations 下全部 SQL（008 T003）
# 契约：specs/008-dockerize-and-deploy/contracts/migrations.md
#   - 连接重试 <=30 次 x 2s（PG 冷启动缓冲）；SQL 本体错误不重试
#   - ON_ERROR_STOP=1：单文件失败即退出码非 0，阻止下游启动
#   - 幂等由迁移文件自身保证（001-005 全部 IF NOT EXISTS 风格）
set -u

MIGRATIONS_DIR="${MIGRATIONS_DIR:-/migrations}"
DB_HOST="${POSTGRES_HOST:-postgres}"
DB_PORT="${POSTGRES_HOST_PORT:-5432}"
DB_USER="${POSTGRES_USER:-postgres}"
DB_NAME="${POSTGRES_DB:-postgres}"
RETRY_MAX="${MIGRATE_RETRY_MAX:-30}"
RETRY_INTERVAL="${MIGRATE_RETRY_INTERVAL:-2}"

export PGPASSWORD="${POSTGRES_PASSWORD:-}"

# 1) 等待 PG 可连接（依赖链已有 depends_on healthy，此处兜底重试）
attempt=0
until psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
    -v ON_ERROR_STOP=1 -c "SELECT 1" >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge "$RETRY_MAX" ]; then
    echo "migrate: postgres unreachable after ${attempt} attempts (${DB_HOST}:${DB_PORT})" >&2
    exit 1
  fi
  sleep "$RETRY_INTERVAL"
done

# 2) 按字典序逐文件应用
fail=0
for f in "$MIGRATIONS_DIR"/*.sql; do
  [ -e "$f" ] || continue
  echo "applying $(basename "$f")"
  if ! psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME" \
      -v ON_ERROR_STOP=1 -f "$f"; then
    echo "migrate: FAILED at $(basename "$f")" >&2
    fail=1
    break
  fi
done

if [ "$fail" -eq 0 ]; then
  echo "migrate: all migrations applied"
fi
exit "$fail"
