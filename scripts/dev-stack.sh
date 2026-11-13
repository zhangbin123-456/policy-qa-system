#!/usr/bin/env bash
# dev-stack.sh — 002 问答流切片真栈编排（局部前后端① 环境编排，2026-11-06）
#
# 一键起/拆 002 接缝真栈：PG(pgvector) → rag(:8100) → backend(:3000) → frontend(:5173)
# 健康检查全部 poll-retry 有界等待（禁固定 sleep 等 ready）；输出纯 ASCII（LEARNINGS 第 5 条）。
#
# 用法：bash scripts/dev-stack.sh {up|down|status|selftest}
#   up        一键起栈（含 Docker Desktop 自动启动 + 迁移 + seed + 冒烟请求）
#   down      一键拆栈（按端口强杀三服务 + 停 PG）
#   status    各组件状态
#   selftest  起栈 → 冒烟断言 → 拆栈（回归验证，全绿退出 0）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

LOG_DIR="$ROOT/.devstack"
PY="D:/BINBIN-PROJECT/AlphaProject/rag/.venv/Scripts/python.exe"
RAG_PORT=8100
BACKEND_PORT=3000
FRONTEND_PORT=5173
PG_PORT=55432

mkdir -p "$LOG_DIR"

_ok()   { echo "[OK] $1"; }
_fail() { echo "[FAIL] $1"; }

# ---- 端口工具（LEARNINGS 第 5 条：netstat + taskkill 强杀） ----

port_pid() { # port_pid <port> -> pid（空=无监听）
  netstat -ano | grep -E "[:.]$1[ .]" | grep LISTENING | awk '{print $NF}' | head -1 || true
}

kill_port() { # kill_port <port> <name>
  local pid
  pid="$(port_pid "$1")"
  if [ -n "$pid" ]; then
    taskkill //F //T //PID "$pid" >/dev/null 2>&1 || true
    echo "stopped $2 (pid $pid, port $1)"
  else
    echo "$2 not listening (port $1)"
  fi
}

# ---- 健康等待（poll-retry 有界，禁固定 sleep） ----

wait_http() { # wait_http <url> <name> <tries>
  local i
  for i in $(seq 1 "$3"); do
    if curl -s -m 2 "$1" >/dev/null 2>&1; then
      _ok "$2 ready ($1)"
      return 0
    fi
    sleep 1
  done
  _fail "$2 not ready after $3 tries ($1)"
  return 1
}

wait_docker() { # Docker Desktop 未运行则启动并等待 daemon
  local i
  if docker info >/dev/null 2>&1; then
    return 0
  fi
  echo "docker daemon not running — starting Docker Desktop..."
  powershell.exe -Command "Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'" >/dev/null 2>&1 || true
  for i in $(seq 1 60); do
    if docker info >/dev/null 2>&1; then
      _ok "docker daemon ready"
      return 0
    fi
    sleep 1
  done
  _fail "docker daemon not ready after 60s"
  return 1
}

# ---- up ----

up_pg() {
  wait_docker
  docker compose up -d --wait >/dev/null 2>&1
  # 迁移（幂等）
  for f in rag/migrations/*.sql; do
    docker exec -i "$(docker compose ps -q postgres)" psql -U postgres -d postgres -v ON_ERROR_STOP=1 < "$f" >/dev/null
  done
  # seed 真实语义样例（含真实 embedding；幂等）
  "$PY" scripts/seed_qa_samples.py >/dev/null 2>&1
  _ok "PG ready (127.0.0.1:$PG_PORT) + migrations + seed"
}

up_rag() {
  kill_port "$RAG_PORT" "rag(stale)"
  nohup "$PY" -m uvicorn rag.serve:create_app --factory --host 127.0.0.1 --port "$RAG_PORT" \
    > "$LOG_DIR/rag.log" 2>&1 &
  wait_http "http://127.0.0.1:$RAG_PORT/health" "rag" 30
}

up_backend() {
  kill_port "$BACKEND_PORT" "backend(stale)"
  (cd backend && nohup bun --env-file=../.env --env-file=../.env.local src/index.ts \
    > "$LOG_DIR/backend.log" 2>&1 &)
  wait_http "http://127.0.0.1:$BACKEND_PORT/policy-validity/cards" "backend" 30
}

up_frontend() {
  kill_port "$FRONTEND_PORT" "frontend(stale)"
  (cd frontend && nohup bunx vite --port "$FRONTEND_PORT" \
    > "$LOG_DIR/frontend.log" 2>&1 &)
  wait_http "http://localhost:$FRONTEND_PORT/" "frontend" 30
}

smoke() {
  # 真实消费者路径冒烟：vite 代理 → backend → rag → PG（SSE 流）
  local out first
  out="$(curl -s -N -m 90 -X POST "http://localhost:$FRONTEND_PORT/qa" \
    -H "Content-Type: application/json" \
    --data-binary '{"question":"租房提取公积金需要什么材料"}' | head -5)"
  first="$(echo "$out" | grep -o '"type":"start"' | head -1)"
  if [ -n "$first" ]; then
    _ok "smoke: /qa SSE start event received via frontend proxy"
    return 0
  fi
  _fail "smoke: no start event (got: ${out:0:120})"
  return 1
}

cmd_up() {
  echo "=== dev-stack up ==="
  up_pg
  up_rag
  up_backend
  up_frontend
  smoke
  echo "=== stack up: rag:$RAG_PORT backend:$BACKEND_PORT frontend:$FRONTEND_PORT ==="
  echo "logs: $LOG_DIR/{rag,backend,frontend}.log | teardown: bash scripts/dev-stack.sh down"
}

# ---- down ----

cmd_down() {
  echo "=== dev-stack down ==="
  kill_port "$FRONTEND_PORT" "frontend"
  kill_port "$BACKEND_PORT" "backend"
  kill_port "$RAG_PORT" "rag"
  if [ "${1:-}" != "--keep-pg" ] && docker info >/dev/null 2>&1; then
    docker compose down >/dev/null 2>&1 || true
    echo "stopped PG"
  fi
  _ok "stack down"
}

# ---- status ----

cmd_status() {
  echo "=== dev-stack status ==="
  for spec in "$RAG_PORT rag" "$BACKEND_PORT backend" "$FRONTEND_PORT frontend" "$PG_PORT postgres"; do
    set -- $spec
    pid="$(port_pid "$1")"
    if [ -n "$pid" ]; then
      echo "UP   $2 (port $1, pid $pid)"
    else
      echo "DOWN $2 (port $1)"
    fi
  done
}

# ---- selftest（RED→GREEN 回归载体） ----

cmd_selftest() {
  echo "=== dev-stack selftest ==="
  cmd_up || { _fail "selftest: up failed"; cmd_down; exit 1; }
  # 契约真实性对账（局部前后端②，2026-11-07）：前端 mock 假设 ↔ 后端真实响应字段级 diff
  # 追加断言：降级路径也走真实栈（停 LLM 通道的 backend 实例不在此起——以契约单测覆盖，见 e2e_002.py）
  "$PY" scripts/contract-diff.py || { _fail "selftest: contract-diff failed"; cmd_down; exit 1; }
  _ok "selftest: contract-diff green"
  cmd_down
  _ok "selftest: up + smoke + contract-diff + down all green"
}

# ---- selftest-004（004 政策库切片：起真栈 → 代理冒烟 → 契约对账 → 503 接缝 → 拆栈） ----

smoke_004() {
  # 真实消费者路径冒烟：vite 代理 → backend → PG（列表接口经代理）
  local code body
  code="$(curl -s -m 15 -o /tmp/smoke-004.json -w '%{http_code}' "http://localhost:$FRONTEND_PORT/policies")"
  body="$(head -c 60 /tmp/smoke-004.json 2>/dev/null || true)"
  if [ "$code" = "200" ] && echo "$body" | grep -q '"items"'; then
    _ok "smoke-004: /policies via proxy ($code)"
    return 0
  fi
  _fail "smoke-004: code=$code body=${body}"
  return 1
}

seam_503() {
  # ③ 接缝粘合：真实 503（backend 连不上 DB）经代理透出错误体
  echo "=== seam-503 ==="
  kill_port "$BACKEND_PORT" "backend(real)"
  (cd backend && POSTGRES_HOST_PORT=1 bun --env-file=../.env src/index.ts \
    > "$LOG_DIR/backend-broken.log" 2>&1 &)
  wait_http "http://127.0.0.1:$BACKEND_PORT/policies" "backend(broken)" 15 || {
    _fail "seam-503: broken backend not up"; return 1
  }
  local code body
  code="$(curl -s -m 20 -o /tmp/seam-503.json -w '%{http_code}' "http://localhost:$FRONTEND_PORT/policies")"
  body="$(cat /tmp/seam-503.json 2>/dev/null || true)"
  if [ "$code" = "503" ] && echo "$body" | grep -q "服务暂时不可用"; then
    _ok "seam-503: proxy 透出 503 + 错误体"
  else
    _fail "seam-503: code=$code body=${body:0:80}"
    kill_port "$BACKEND_PORT" "backend(broken)"
    return 1
  fi
  kill_port "$BACKEND_PORT" "backend(broken)"
  (cd backend && bun --env-file=../.env --env-file=../.env.local src/index.ts \
    > "$LOG_DIR/backend.log" 2>&1 &)
  wait_http "http://127.0.0.1:$BACKEND_PORT/policy-validity/cards" "backend(real restore)" 30 || {
    _fail "seam-503: real backend restore failed"; return 1
  }
  _ok "seam-503: real backend restored"
}

cmd_selftest_004() {
  echo "=== dev-stack selftest-004 ==="
  cmd_up || { _fail "selftest-004: up failed"; cmd_down; exit 1; }
  smoke_004 || { _fail "selftest-004: smoke failed"; cmd_down; exit 1; }
  "$PY" scripts/contract-diff-004.py || { _fail "selftest-004: contract-diff-004 failed"; cmd_down; exit 1; }
  _ok "selftest-004: contract-diff-004 green"
  seam_503 || { _fail "selftest-004: seam-503 failed"; cmd_down; exit 1; }
  cmd_down
  _ok "selftest-004: up + smoke + contract-diff-004 + seam-503 + down all green"
}

# ---- selftest-005（005 meta 切片：起真栈 → 代理冒烟 → 契约对账 → 503 接缝 → 拆栈） ----

smoke_005() {
  # 真实消费者路径冒烟：vite 代理 → backend → PG（meta 端点经代理）
  local code body
  code="$(curl -s -m 15 -o /tmp/smoke-005.json -w '%{http_code}' "http://localhost:$FRONTEND_PORT/policies/meta")"
  body="$(head -c 120 /tmp/smoke-005.json 2>/dev/null || true)"
  if [ "$code" = "200" ] && echo "$body" | grep -q '"current_total"'; then
    _ok "smoke-005: /policies/meta via proxy ($code)"
    return 0
  fi
  _fail "smoke-005: code=$code body=${body}"
  return 1
}

seam_503_meta() {
  # ③ 接缝粘合：真实 503（backend 连不上 DB）经代理透出错误体——
  # HomePage「暂无数据」渲染源上游（meta 端点与列表端点同错误形状）
  echo "=== seam-503-meta ==="
  kill_port "$BACKEND_PORT" "backend(real)"
  (cd backend && POSTGRES_HOST_PORT=1 bun --env-file=../.env src/index.ts \
    > "$LOG_DIR/backend-broken.log" 2>&1 &)
  wait_http "http://127.0.0.1:$BACKEND_PORT/policies" "backend(broken)" 15 || {
    _fail "seam-503-meta: broken backend not up"; return 1
  }
  local code body
  code="$(curl -s -m 20 -o /tmp/seam-503-meta.json -w '%{http_code}' "http://localhost:$FRONTEND_PORT/policies/meta")"
  body="$(cat /tmp/seam-503-meta.json 2>/dev/null || true)"
  if [ "$code" = "503" ] && echo "$body" | grep -q "服务暂时不可用"; then
    _ok "seam-503-meta: proxy 透出 503 + 错误体"
  else
    _fail "seam-503-meta: code=$code body=${body:0:80}"
    kill_port "$BACKEND_PORT" "backend(broken)"
    return 1
  fi
  kill_port "$BACKEND_PORT" "backend(broken)"
  (cd backend && bun --env-file=../.env --env-file=../.env.local src/index.ts \
    > "$LOG_DIR/backend.log" 2>&1 &)
  wait_http "http://127.0.0.1:$BACKEND_PORT/policy-validity/cards" "backend(real restore)" 30 || {
    _fail "seam-503-meta: real backend restore failed"; return 1
  }
  _ok "seam-503-meta: real backend restored"
}

cmd_selftest_005() {
  echo "=== dev-stack selftest-005 ==="
  cmd_up || { _fail "selftest-005: up failed"; cmd_down; exit 1; }
  smoke_005 || { _fail "selftest-005: smoke failed"; cmd_down; exit 1; }
  "$PY" scripts/contract-diff-005.py || { _fail "selftest-005: contract-diff-005 failed"; cmd_down; exit 1; }
  _ok "selftest-005: contract-diff-005 green"
  seam_503_meta || { _fail "selftest-005: seam-503-meta failed"; cmd_down; exit 1; }
  cmd_down
  _ok "selftest-005: up + smoke + contract-diff-005 + seam-503-meta + down all green"
}

# ---- selftest-006（006 政策库 org 切片：起真栈 → 契约对账 → 拆栈；视觉回归由 e2e 承担） ----
cmd_selftest_006() {
  echo "=== dev-stack selftest-006 ==="
  cmd_up || { _fail "selftest-006: up failed"; cmd_down; exit 1; }
  "$PY" scripts/contract-diff-006.py || { _fail "selftest-006: contract-diff-006 failed"; cmd_down; exit 1; }
  _ok "selftest-006: contract-diff-006 green"
  cmd_down
  _ok "selftest-006: up + contract-diff-006 + down all green"
}

case "${1:-}" in
  up)       cmd_up ;;
  down)     cmd_down "${2:-}" ;;
  status)   cmd_status ;;
  selftest) cmd_selftest ;;
  selftest-004) cmd_selftest_004 ;;
  selftest-005) cmd_selftest_005 ;;
  selftest-006) cmd_selftest_006 ;;
  *)
    echo "usage: bash scripts/dev-stack.sh {up|down|status|selftest|selftest-004|selftest-005|selftest-006}"
    exit 1
    ;;
esac
