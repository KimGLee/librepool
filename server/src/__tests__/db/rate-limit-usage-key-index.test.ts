process.env.ENCRYPTION_KEY = '0'.repeat(64);

import { describe, expect, it } from 'vitest';
import { initDb } from '../../db/index.js';

// #30 [T24]: the provider-wide rate-limit counts in services/ratelimit.ts
// (countPersistedProviderRequests) filter (platform, key_id, kind,
// created_at_ms), but the only index on rate_limit_usage leads with model_id.
describe('rate_limit_usage key index (#30)', () => {
  it('uses idx_rate_limit_usage_key for the provider-wide count query', () => {
    const db = initDb(':memory:');
    const plan = db.prepare(`
      EXPLAIN QUERY PLAN
      SELECT COUNT(*) AS used
        FROM rate_limit_usage
       WHERE platform = ?
         AND key_id = ?
         AND kind = 'request'
         AND created_at_ms > ?
    `).all('groq', 1, 0) as { detail: string }[];

    const details = plan.map(row => row.detail).join('\n');
    expect(details).toContain('idx_rate_limit_usage_key');
    db.close();
  });
});
