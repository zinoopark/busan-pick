#!/bin/bash
# Vercel 프로덕션 배포. 깃 메타데이터 없이(작업 트리 복사본에서) 올린다.
#   bash scripts/deploy.sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${TMPDIR:-/tmp}/busanpick-deploy"
rm -rf "$OUT"
mkdir -p "$OUT"
rsync -a \
  --exclude .git --exclude .claude --exclude node_modules --exclude build \
  --exclude .react-router --exclude 'anchor/target' --exclude 'anchor/programs' \
  --exclude '.env*' \
  "$ROOT/" "$OUT/"
mkdir -p "$OUT/.vercel"
cp "$ROOT/.vercel/project.json" "$OUT/.vercel/project.json"
cd "$OUT"
vercel deploy --prod --yes
