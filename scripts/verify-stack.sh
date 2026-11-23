#!/usr/bin/env bash
# 008 真栈验证：quickstart §2（全健康）/ §4（端口白名单）/ §5 静态部分（页面直访）
# LLM 问答链路（§5 问题提交）需真实密钥，不在此脚本内（T009 人工 curl 验证）。
# 用法：bash scripts/verify-stack.sh
# 退出码 0 = 全过；非 0 = 存在失败项（打印 FAIL 行）
set -u

FAIL=0

say_ok()  { echo "[OK] $1"; }
say_fail(){ echo "[FAIL] $1"; FAIL=1; }

# ---- §2 健康收敛 ----
echo "== §2 健康状态"
for svc in postgres rag backend frontend; do
  state="$(docker compose ps --format json 2>/dev/null | python -c "
import json,sys
for line in sys.stdin:
    d=json.loads(line)
    if d.get('Service')=='$svc':
        print(d.get('Health','')); break
" 2>/dev/null)"
  if [ "$state" = "healthy" ]; then say_ok "$svc healthy"; else say_fail "$svc health=$state"; fi
done
mig_exit="$(docker compose ps -a --format json 2>/dev/null | python -c "
import json,sys
for line in sys.stdin:
    d=json.loads(line)
    if d.get('Service')=='migrate':
        print(d.get('ExitCode','')); break
" 2>/dev/null)"
if [ "$mig_exit" = "0" ]; then say_ok "migrate exited 0"; else say_fail "migrate exit=$mig_exit"; fi

# ---- §4 端口白名单（仅查 0.0.0.0/[::] 通配绑定；127.0.0.1 回环绑定
#      属本机其他项目/开发服务，不算本栈暴露） ----
echo "== §4 端口白名单"
if netstat -ano 2>/dev/null | grep -E ':(80) ' | grep -q LISTENING; then
  say_ok "host:80 LISTENING (frontend)"
else
  say_fail "host:80 not listening"
fi
for p in 3000 8100 55432; do
  if netstat -ano 2>/dev/null | grep -E "0\.0\.0\.0:$p |\[::\]:$p " | grep -q LISTENING; then
    say_fail "host:$p wildcard-exposed"
  else
    say_ok "host:$p not wildcard-exposed"
  fi
done

# ---- §5 静态部分：页面直访 + API 分流（Accept 语义） ----
echo "== §5 页面/API 分流"
BASE="http://127.0.0.1:80"
html_ok=0
for path in / /qa /policies; do
  first="$(curl -s -m 10 -H 'Accept: text/html' "$BASE$path" | head -c 100 | tr '[:upper:]' '[:lower:]')"
  case "$first" in
    *doctype*) say_ok "SPA html at $path" ;;
    *) say_fail "SPA html at $path: ${first}"; html_ok=1 ;;
  esac
done
api_first="$(curl -s -m 10 "$BASE/policies?keyword=%E5%85%AC%E7%A7%AF%E9%87%91" | head -c 60)"
case "$api_first" in
  '{'*) say_ok "API JSON at /policies (Accept */*)" ;;
  *) say_fail "API JSON at /policies: ${api_first}" ;;
esac
health="$(curl -s -m 10 "$BASE/policy-validity/cards?status=%E7%8E%B0%E8%A1%8C%E6%9C%89%E6%95%88" | head -c 60)"
case "$health" in
  '{'*) say_ok "API JSON at /policy-validity/cards" ;;
  *) say_fail "API JSON at /policy-validity/cards: ${health}" ;;
esac

echo "== RESULT: $([ "$FAIL" -eq 0 ] && echo ALL PASS || echo HAS FAILURES)"
exit "$FAIL"
