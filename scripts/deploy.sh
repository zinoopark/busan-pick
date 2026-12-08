#!/bin/bash
# Vercel 프로덕션 배포. 깃 메타데이터 없이(작업 트리 복사본에서) 올린다.
#   bash scripts/deploy.sh
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# /api/health가 어느 커밋이 떠 있는지 알리도록(깃 메타데이터를 안 올리므로 따로 넘긴다). 커밋 안 한 변경이 있으면 -dirty
COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)$(git -C "$ROOT" diff --quiet HEAD || echo -dirty)"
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
vercel deploy --prod --yes --env BUSANPICK_COMMIT="$COMMIT"
