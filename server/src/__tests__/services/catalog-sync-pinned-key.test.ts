import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { PINNED_CATALOG_PUBKEY } from '../../services/catalog-sync.js';

// The router trusts exactly one catalog signing key. This test stops a merge from upstream (which
// pins its own key) or a bad conflict resolution from quietly restoring another one, because then
// every install would reject the LibrePool feed. To rotate the key, follow catalog/docs/key-rotation.md
// and change the fingerprint here together with the key.
describe('pinned catalog key', () => {
  it('is the production key generated on the catalog host', () => {
    const key = crypto.createPublicKey(PINNED_CATALOG_PUBKEY);
    expect(key.asymmetricKeyType).toBe('ed25519');
    const der = key.export({ type: 'spki', format: 'der' });
    const fingerprint = crypto.createHash('sha256').update(der).digest('hex').slice(0, 16);
    expect(fingerprint).toBe('e25af001a9f98a27');
  });
});
