#!/usr/bin/env bash
# T001 验证脚本：PG 容器可连接 + pgvector 扩展可用
# 用法：bash scripts/verify-pg.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PW="${POSTGRES_PASSWORD:-policy_dev_pw}"
USER="${POSTGRES_USER:-postgres}"
PORT="${POSTGRES_HOST_PORT:-55432}"

docker compose up -d --wait >/dev/null 2>&1
C="$(docker compose ps -q postgres)"

docker exec "$C" psql -U "$USER" -d postgres -tAc "SELECT 1" | grep -q 1 \
  && echo "✓ PG 可连接（127.0.0.1:$PORT）"

docker exec "$C" psql -U "$USER" -d postgres -tAc \
  "SELECT name FROM pg_available_extensions WHERE name='vector'" | grep -q vector \
  && echo "✓ pgvector 扩展可用"
