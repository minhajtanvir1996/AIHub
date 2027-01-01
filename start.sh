#!/bin/sh
# For Linux and macOS. On Windows use start.bat.
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "AI Hub needs Node.js 22.13 or newer: https://nodejs.org/en/download"; exit 1; }
[ -f node_modules/playwright-core/package.json ] || npm ci --omit=dev --no-fund --no-audit || exit 1
exec node --disable-warning=ExperimentalWarning server/index.js --open
