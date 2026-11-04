#!/usr/bin/env bash
# I4 验证：Tailwind 产物中必须存在 ValidityBadge 用到的全部工具类定义
# 用法：bash scripts/check-badge-css.sh
set -euo pipefail
cd "$(dirname "$0")/.."
cd frontend
bunx @tailwindcss/cli -i src/style.css -o dist/badge-check.css 2>/dev/null
# 固定字符串匹配编译产物中的 CSS 选择器（含转义形式）
REQUIRED=(".text-emerald-700" ".text-amber-700" ".text-red-700" ".text-slate-600"
          ".bg-emerald-50" ".bg-amber-50" ".bg-red-50" ".bg-slate-50"
          ".border-emerald-200" ".border-amber-200" ".border-red-200" ".border-slate-200"
          ".h-1\.5" ".w-1\.5" ".gap-1\.5" ".rounded {")
MISSING=0
for cls in "${REQUIRED[@]}"; do
  if ! grep -qF "$cls" dist/badge-check.css; then
    echo "✗ 缺失类定义: $cls"
    MISSING=1
  fi
done
if [ "$MISSING" -eq 0 ]; then
  echo "✓ Tailwind 产物含全部角标工具类（${#REQUIRED[@]} 个）"
else
  exit 1
fi
