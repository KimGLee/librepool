#!/usr/bin/env bash
# daily-rankings.sh — refresh the intelligence index (AA + BenchLM + LLM Stats).
#
# Runs catalog/scripts/fetch-rankings.ts --apply: pulls the three leaderboard
# sources (keys from catalog/.env or the repo-root .env), merges scores into
# the seed catalog, and bumps the seed version when anything changed so
# routers re-apply on their next 12h poll. The running feed picks the new
# seed up by itself (CatalogStore reloads on file mtime change).
#
# Installed as a macOS LaunchAgent (com.librepool.rankings-daily, daily
# 04:17, RunAtLoad for catch-up) by `npm run dev:full`; see
# scripts/dev-full.mjs. Safe to run by hand. Log: catalog/data/daily-rankings.log
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/catalog"

# launchd's PATH knows nothing about nvm; use the node pinned in .nvmrc.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh" --no-use
  nvm use --silent
fi

echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] daily rankings refresh (node $(node --version))"
exec node scripts/fetch-rankings.ts --apply
