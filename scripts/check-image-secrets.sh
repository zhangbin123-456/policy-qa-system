#!/usr/bin/env bash
# 008 T012: 镜像逐层密钥扫描（build-push.sh 的密钥门）
# 契约：specs/008-dockerize-and-deploy/contracts/build-and-publish.md §5
#
# 用法：bash scripts/check-image-secrets.sh <image> [env-file ...]
#   env-file 缺省为本目录 .env.local 与 .env（存在才读）。
#   密钥值只用于构造检索模式，不打印不落盘（模式文件在 mktemp 目录，退出即删）。
#   零命中 exit 0；命中打印「pattern 序号 + 所在层 blob」并 exit 1。
#
# 防护（code-review 2026-11-24 修复）：
#   - docker save 失败 fail-closed（曾假绿：save 失败 → grep 扫空 tar → clean）
#   - env 文件 CRLF 行尾剥 \r（曾致密钥模式带 \r 永不命中，静默漏扫）
#   - 命中时逐层归因：定位密钥所在 layer blob（契约 §5「层号+模式」承诺）
set -u

IMAGE="${1:-}"
if [ -z "$IMAGE" ]; then
  echo "usage: bash scripts/check-image-secrets.sh <image> [env-file ...]" >&2
  exit 2
fi
shift
ENV_FILES=("$@")
if [ "${#ENV_FILES[@]}" -eq 0 ]; then
  for f in .env.local .env; do
    if [ -f "$f" ]; then ENV_FILES+=("$f"); fi
  done
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# 1) 构造检索模式：env 文件中「密钥类变量」的非空值
#    （只扫 *API_KEY*/*PASSWORD*/*TOKEN*/*SECRET*，避免普通路由配置误伤）
PATTERNS="$TMP/patterns.txt"
: > "$PATTERNS"
for f in "${ENV_FILES[@]}"; do
  while IFS= read -r line; do
    case "$line" in
      ""|\#*) continue ;;
    esac
    key="${line%%=*}"
    val="${line#*=}"
    val="${val%% #*}"
    val="${val#\"}"; val="${val%\"}"
    val="${val#\'}"; val="${val%\'}"
    val="${val%$'\r'}"   # CRLF 行尾剥除（Windows 保存的 env 文件）
    case "$key" in
      *API_KEY*|*PASSWORD*|*TOKEN*|*SECRET*) ;;
      *) continue ;;
    esac
    # 长度门：≥16 字符才作为模式（短值在任意镜像中都会巧合命中——实测
    # 主 .env 的 10 字符占位值命中 nginx 官方基座 1 次；本项目真密钥均
    # ≥35 字符、夹具 26 字符，全部保留；<16 的弱口令类值接受漏扫）
    if [ "${#val}" -ge 16 ]; then printf '%s\n' "$val" >> "$PATTERNS"; fi
  done < "$f"
done
# 私有配置文件名模式（防未来新增私有配置文件进镜像；永远参与扫描）
printf '%s\n' '.env.local' '.env.production' '.credentials.yaml' >> "$PATTERNS"

# 2) docker save（失败 fail-closed）→ 整包原文扫描
#    （层 tar 未压缩：文件内容、路径名、config 的 Env 字段均以明文出现）
#    失败重试 1 次：与镜像删改/重建并发时 docker save 可能读到中间态
#    （实测假阳性一例）；确定性命中重试后仍 FAILED
attempt=0
saved=0
while [ "$attempt" -lt 2 ]; do
  attempt=$((attempt + 1))
  if docker save "$IMAGE" -o "$TMP/image.tar" 2>/dev/null && [ -s "$TMP/image.tar" ]; then
    saved=1
    break
  fi
  echo "check-image-secrets: docker save failed on attempt ${attempt} (${IMAGE})"
done
if [ "$saved" -ne 1 ]; then
  echo "check-image-secrets: FAILED (cannot docker save ${IMAGE} — fail closed, 不得假绿)"
  exit 1
fi

# 3) 命中扫描（逐 pattern；命中时解包逐层归因）
idx=0
while IFS= read -r p; do
  idx=$((idx + 1))
  if grep -rqlF -- "$p" "$TMP/image.tar" 2>/dev/null; then
    mkdir -p "$TMP/layers"
    tar -xf "$TMP/image.tar" -C "$TMP/layers" 2>/dev/null
    layer="$(grep -rlF -- "$p" "$TMP/layers" 2>/dev/null | head -1)"
    echo "HIT: pattern #${idx} of $(wc -l < "$PATTERNS") patterns, layer $(basename "$layer" 2>/dev/null || echo unknown)"
    echo "check-image-secrets: FAILED (matched secret value or private env filename)"
    exit 1
  fi
done < "$PATTERNS"

echo "check-image-secrets: clean (0 hits)"
exit 0
