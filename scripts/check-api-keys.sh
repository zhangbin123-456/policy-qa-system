#!/usr/bin/env bash
# API 密钥自检脚本：200=有效，401=无效，其他=异常；密钥不会回显
# 用法：bash scripts/check-api-keys.sh
set -u
cd "$(dirname "$0")/.."
if [ ! -f .env.local ]; then
  echo "缺少 .env.local"
  exit 1
fi
source .env.local

check() {
  name="$1"; key="$2"; url="$3"
  if [ -z "$key" ] || [[ "$key" == *"<你的>"* ]]; then
    echo "$name: 未填写，跳过"
    return
  fi
  code=$(curl -sS -o /dev/null -w "%{http_code}" --max-time 15 "$url" -H "Authorization: Bearer $key" 2>/dev/null)
  case "$code" in
    200) echo "$name: $code ✓ 有效" ;;
    401) echo "$name: $code ✗ 无效（需更换）" ;;
    *)   echo "$name: $code ✗ 异常（网络或服务端问题）" ;;
  esac
}

check DeepSeek    "${DEEPSEEK_API_KEY:-}"    https://api.deepseek.com/models
check Zhipu       "${ZHIPU_API_KEY:-}"       https://open.bigmodel.cn/api/paas/v4/models
check DashScope   "${DASHSCOPE_API_KEY:-}"   https://dashscope.aliyuncs.com/compatible-mode/v1/models
check SiliconFlow "${SILICONFLOW_API_KEY:-}" https://api.siliconflow.cn/v1/models
