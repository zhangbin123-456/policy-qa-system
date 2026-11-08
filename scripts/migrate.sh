#!/usr/bin/env bash
# 迁移工具（up/down）：按文件名顺序应用 rag/migrations/；down = DROP 重建（dev 库语义）
# 用法：bash scripts/migrate.sh [up|down]
# down 仅限 dev 使用：DROP SCHEMA public CASCADE 后重新 up 到最新（数据重灌依赖采集脚本幂等）
set -euo pipefail
cd "$(dirname "$0")/.."
ACTION="${1:-up}"
USER="${POSTGRES_USER:-postgres}"
C="$(docker compose ps -q postgres)"
if [ -z "$C" ]; then
  echo "postgres 容器未运行：docker compose up -d"
  exit 1
fi

if [ "$ACTION" = "down" ]; then
  echo "down: DROP SCHEMA public CASCADE（dev 数据将删除）"
  docker exec -i "$C" psql -U "$USER" -d postgres -v ON_ERROR_STOP=1 \
    -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
fi

for f in rag/migrations/*.sql; do
  echo "applying $f"
  docker exec -i "$C" psql -U "$USER" -d postgres -v ON_ERROR_STOP=1 < "$f"
done
echo "migrate done ($ACTION)"
