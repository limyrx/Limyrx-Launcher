#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if [[ ! -f out/main/index.js || ! -f out/renderer/index.html ]]; then
  npm run build
fi

exec ./node_modules/.bin/electron . "$@"
