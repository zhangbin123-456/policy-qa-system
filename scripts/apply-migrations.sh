#!/usr/bin/env bash
# 按文件名顺序应用 rag/migrations/ 下全部 SQL 到 PG 容器
# 用法：bash scripts/apply-migrations.sh
set -euo pipefail
cd "$(dirname "$0")/.."
USER="${POSTGRES_USER:-postgres}"
C="$(docker compose ps -q postgres)"
for f in rag/migrations/*.sql; do
  echo "applying $f"
  docker exec -i "$C" psql -U "$USER" -d postgres -v ON_ERROR_STOP=1 < "$f"
done
echo "✓ 迁移完成"
