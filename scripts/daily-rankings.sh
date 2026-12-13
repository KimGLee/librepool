#!/usr/bin/env bash
# daily-rankings.sh — refresh the intelligence index (AA + BenchLM + LLM Stats).
#
# Runs catalog/scripts/fetch-rankings.ts --apply: pulls the three leaderboard
# sources (keys from catalog/.env and/or the repo-root .env), merges scores
# into the seed catalog, and bumps the seed version when anything changed so
# routers re-apply on their next 12h poll. The running feed picks the new
# seed up by itself (CatalogStore reloads on file change).
#
# Installed as a macOS LaunchAgent (com.librepool.rankings-daily, daily
# 04:17, RunAtLoad for catch-up) by `npm run dev:full`; see
# scripts/dev-full.mjs. Safe to run by hand. Log: catalog/data/daily-rankings.log
#
# Guards:
#  - mkdir lock with owner PID+timestamp: a lock whose owner is dead or
#    older than 2h is stolen (SIGKILL/power loss can't wedge future runs).
#  - Agent-invoked runs (DAILY_RANKINGS_AGENT=1, set by the plist) skip when
#    a run already merged today UTC — RunAtLoad fires on every login/boot,
#    and re-running would burn AA/LLM Stats quota for no new data. The
#    marker is written when the seed changed (merge happened), even if a
#    source failed and the job exits 1. Manual runs are never skipped.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/catalog"

LOCK_DIR="$ROOT/catalog/data/.daily-rankings.lock"
LOCK_OWNER="$LOCK_DIR/owner"
try_lock() { mkdir "$LOCK_DIR" 2>/dev/null; }
if ! try_lock; then
  OWNER_PID=""; OWNER_TS=""
  if [ -f "$LOCK_OWNER" ]; then
    read -r OWNER_PID OWNER_TS < "$LOCK_OWNER" || true
  fi
  NOW="$(date +%s)"
  STALE=0
  if [ -z "${OWNER_TS:-}" ] || ! [ "$OWNER_TS" -eq "$OWNER_TS" ] 2>/dev/null; then
    # Missing/garbled owner: stale only if the lock DIR is also old — a
    # fresh lock may simply not have written its owner file yet.
    LOCK_AGE=$((NOW - $(date -r "$LOCK_DIR" +%s 2>/dev/null || echo "$NOW")))
    [ "$LOCK_AGE" -gt 10 ] && STALE=1
  elif [ $((NOW - OWNER_TS)) -gt 7200 ]; then
    STALE=1
  elif [ -n "${OWNER_PID:-}" ] && ! kill -0 "$OWNER_PID" 2>/dev/null; then
    STALE=1
  fi
  if [ "$STALE" = "1" ]; then
    echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] stealing stale daily rankings lock (owner: ${OWNER_PID:-unknown})"
    rm -rf "$LOCK_DIR"
    try_lock || { echo "lost the lock race; skipping"; exit 0; }
  else
    echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] another daily rankings run is in progress (pid ${OWNER_PID:-unknown}); skipping"
    exit 0
  fi
fi
MY_OWNER="$$ $(date +%s)"
printf '%s\n' "$MY_OWNER" > "$LOCK_OWNER"
# Remove the lock on exit only if it is still OURS: if a stealer took it
# over mid-run, deleting it here would admit a third concurrent run.
trap 'CUR_PID=""; [ -f "$LOCK_OWNER" ] && read -r CUR_PID _ < "$LOCK_OWNER" || true; [ "$CUR_PID" = "$$" ] && rm -rf "$LOCK_DIR"; true' EXIT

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

SEED="$ROOT/catalog/data/seed-catalog.json"
seed_mtime() { date -r "$SEED" +%s 2>/dev/null || echo 0; } # date -r = file mtime on BSD and GNU
SEED_BEFORE="$(seed_mtime)"

echo "[$(date -u '+%Y-%m-%dT%H:%M:%SZ')] daily rankings refresh (node $(node --version))"
set +e
node scripts/fetch-rankings.ts --apply
RC=$?
set -e
# Marker-worthy when the seed was rewritten (a merge landed), even if a
# source failed — otherwise today's remaining agent triggers re-fetch all.
if [ "$RC" -eq 0 ] || [ "$(seed_mtime)" != "$SEED_BEFORE" ]; then
  printf '%s\n' "$TODAY" > "$MARKER"
fi
exit "$RC"
