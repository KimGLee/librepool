// Migration: index for provider-wide rate-limit counts (#30 / [T24]).
// Created: 2026-12-13
//
// DOWN: reversible (DROP INDEX).
//
// services/ratelimit.ts' countPersistedProviderRequests (used by
// providerDailyRequestCount and providerMinuteRequestCount) filters
// (platform, key_id, kind, created_at_ms), but the only index on
// rate_limit_usage leads with model_id
// (idx_rate_limit_usage_lookup(platform, model_id, key_id, kind,
// created_at_ms)), so the planner can only use its leading platform column.
// This index matches the provider-wide predicates exactly.

import type { Db } from '../types.js';

export function up(db: Db): void {
  db.prepare(`
    CREATE INDEX IF NOT EXISTS idx_rate_limit_usage_key
      ON rate_limit_usage(platform, key_id, kind, created_at_ms)
  `).run();
}

export function down(db: Db): void {
  db.prepare('DROP INDEX IF EXISTS idx_rate_limit_usage_key').run();
}
