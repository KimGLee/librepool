#!/usr/bin/env bash
# daily-rankings.sh — refresh the intelligence index (AA + BenchLM + LLM Stats).
#
# Runs catalog/scripts/fetch-rankings.ts --apply: pulls the three leaderboard
# sources (keys from catalog/.env and/or the repo-root .env), merges scores
# into the seed catalog, and bumps the seed version when anything changed so
# routers re-apply on their next 12h poll. The running feed picks the new
# seed up by itself (CatalogStore reloads on file mtime change).
#
# Installed as a macOS LaunchAgent (com.librepool.rankings-daily, daily
# 04:17, RunAtLoad for catch-up) by `npm run dev:full`; see
# scripts/dev-full.mjs. Safe to run by hand. Log: catalog/data/daily-rankings.log
#
# Guards: an mkdir lock prevents overlapping runs (agent vs manual), and
# agent-invoked runs (DAILY_RANKINGS_AGENT=1, set by the plist) skip when a
# run already succeeded today UTC — RunAtLoad fires on every login/boot,
# and re-running would burn the AA/BenchLM budgets for no new data. Manual
# runs are never skipped by the marker.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/catalog"

LOCK_DIR="$ROOT/catalog/data/.daily-rankings.lock"
if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] another daily rankings run is in progress; skipping"
  exit 0
fi
trap 'rmdir "$LOCK_DIR" 2>/dev/null || true' EXIT

TODAY="$(date -u '+%Y-%m-%d')"
MARKER="$ROOT/catalog/data/.daily-rankings-last-success"
if [ "${DAILY_RANKINGS_AGENT:-}" = "1" ] && [ -f "$MARKER" ] && [ "$(cat "$MARKER")" = "$TODAY" ]; then
  echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] already refreshed today ($TODAY); skipping agent run"
  exit 0
fi

# launchd's PATH knows nothing about nvm; use the node pinned in .nvmrc.
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh" --no-use
  nvm use --silent
fi

echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] daily rankings refresh (node $(node --version))"
node scripts/fetch-rankings.ts --apply
printf '%s\n' "$TODAY" > "$MARKER"
