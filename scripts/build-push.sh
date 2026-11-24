#!/usr/bin/env bash
# 008 T015: 一键构建 → 体积门 → 密钥门 → 推送 ACR（FR-012 一条命令契约）
# 契约：specs/008-dockerize-and-deploy/contracts/build-and-publish.md §1-§3
#
# 用法：bash scripts/build-push.sh [IMAGE_TAG]
#   IMAGE_TAG 默认 git describe --tags --dirty，空安全回退 git rev-parse --short HEAD
#   推送需 docker login ${ACR_REGISTRY}；SKIP_PUSH=1 跳过推送（本地验证模式）
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TAG="${1:-}"
if [ -z "$TAG" ]; then
  TAG="$(git describe --tags --dirty 2>/dev/null || true)"
  if [ -z "$TAG" ]; then
    TAG="$(git rev-parse --short HEAD)"
  fi
fi
echo "==> IMAGE_TAG=$TAG"

# 体积门：实测体积（uncompressed Size）≤ 分级上限；超限/不可测均中止
# （code-review：inspect 失败曾回落 0MB 假绿——改为 fail-closed）
check_size() {
  local name="$1" image="$2" limit_mb="$3"
  local bytes mb
  if ! bytes="$(docker image inspect "$image" --format '{{.Size}}' 2>/dev/null)"; then
    echo "FAILED: cannot inspect ${image} — 体积门 fail-closed" >&2
    return 1
  fi
  mb=$((bytes / 1024 / 1024))
  echo "==> size gate: ${name} = ${mb}MB (limit ${limit_mb}MB)"
  if [ "$mb" -gt "$limit_mb" ]; then
    echo "FAILED: ${name} exceeds ${limit_mb}MB (actual ${mb}MB)" >&2
    return 1
  fi
}

# 1) 构建（Dockerfile 位于各服务目录；migrate 用根上下文）
# --provenance=false：BuildKit 默认附加 attestation 清单（OCI empty config），
# ACR 个人版拒收该 manifest class（实测推送报 unknown manifest class）——禁用后
# 单平台清单直推
docker build --provenance=false -f backend/Dockerfile  -t "policy-backend:${TAG}"  backend/
docker build --provenance=false -f rag/Dockerfile      -t "policy-rag:${TAG}"      rag/
docker build --provenance=false -f frontend/Dockerfile -t "policy-frontend:${TAG}" frontend/
docker build --provenance=false -f docker/migrate/Dockerfile -t "policy-migrate:${TAG}" .

# 2) 体积门（SC-007 机器化）
check_size frontend "policy-frontend:${TAG}" 100
check_size backend  "policy-backend:${TAG}"  300
check_size rag      "policy-rag:${TAG}"      500

# 3) 密钥门（SC-003 零命中；扫描模式=本机 .env.local/.env 密钥值 + 私有文件名）
for img in "policy-frontend:${TAG}" "policy-backend:${TAG}" "policy-rag:${TAG}" "policy-migrate:${TAG}"; do
  echo "==> secret gate: ${img}"
  bash scripts/check-image-secrets.sh "$img" || exit 1
done

# 4) 推送 ACR（同名 tag 覆盖推送幂等）
if [ "${SKIP_PUSH:-0}" = "1" ]; then
  echo "==> SKIP_PUSH=1：跳过推送（本地验证模式）"
  exit 0
fi
REG="${ACR_REGISTRY:?推送需在 .env 或环境变量提供 ACR_REGISTRY}"
NS="${ACR_NAMESPACE:?推送需在 .env 或环境变量提供 ACR_NAMESPACE}"
for svc in frontend backend rag migrate; do
  docker tag "policy-${svc}:${TAG}" "${REG}/${NS}/policy-${svc}:${TAG}"
  docker push "${REG}/${NS}/policy-${svc}:${TAG}"
done
echo "==> pushed: ${REG}/${NS}/policy-{frontend,backend,rag,migrate}:${TAG}"
