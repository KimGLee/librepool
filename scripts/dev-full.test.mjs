import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  ensureDevLicense,
  ensureKeypair,
  isLocalCatalogUrl,
  maskLicenseKey,
  mergeLicenseIntoConfig,
  nodeSupportsCatalog,
} from './dev-full.mjs';

test('nodeSupportsCatalog gates on the catalog floor (22.13)', () => {
  assert.equal(nodeSupportsCatalog('20.18.0'), false);
  assert.equal(nodeSupportsCatalog('22.12.0'), false);
  assert.equal(nodeSupportsCatalog('22.13.0'), true);
  assert.equal(nodeSupportsCatalog('24.22.1'), true);
  assert.equal(nodeSupportsCatalog('garbage'), false);
});

test('maskLicenseKey never reveals the whole key', () => {
  const key = 'lp_abcdefghijklmnopqrstuvwxyz0123456789ABCD';
  const masked = maskLicenseKey(key);
  assert.ok(!masked.includes(key.slice(6, -4)));
  assert.equal(maskLicenseKey('short'), '(unset)');
  assert.equal(maskLicenseKey(''), '(unset)');
});

test('ensureKeypair generates once and never overwrites', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'librepool-devfull-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const privatePath = join(dir, 'dev-keys', 'signing-private.pem');

  const first = ensureKeypair(privatePath);
  assert.equal(first.generated, true);
  const privatePem = await readFile(privatePath, 'utf8');
  assert.match(privatePem, /BEGIN PRIVATE KEY/);
  if (process.platform !== 'win32') {
    assert.equal((await stat(privatePath)).mode & 0o777, 0o600);
  }
  // Public half really matches the private half.
  const derived = crypto.createPublicKey(
    crypto.createPrivateKey({ key: privatePem, format: 'pem' }),
  ).export({ type: 'spki', format: 'pem' }).toString();
  assert.equal(first.publicPem, derived);
  assert.equal(await readFile(join(dir, 'dev-keys', 'signing-public.pem'), 'utf8'), derived);

  const second = ensureKeypair(privatePath);
  assert.equal(second.generated, false);
  assert.equal(second.publicPem, first.publicPem);
  assert.equal(await readFile(privatePath, 'utf8'), privatePem);
});

test('ensureDevLicense issues, persists 0600, reuses, and reissues when invalid', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'librepool-devfull-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const licenseFile = join(dir, 'dev-keys', 'dev-license-key.txt');
  const valid = new Set();
  let issued = 0;
  const openStore = () => ({
    activate: (key) => ({ valid: valid.has(key) }),
    issue: () => {
      issued += 1;
      const key = `lp_test-key-${issued}-0123456789abcdef`;
      valid.add(key);
      return { key };
    },
    close: () => {},
  });

  const first = ensureDevLicense({ licenseFile, openStore });
  assert.equal(first.issued, true);
  assert.equal((await readFile(licenseFile, 'utf8')).trim(), first.key);
  if (process.platform !== 'win32') {
    assert.equal((await stat(licenseFile)).mode & 0o777, 0o600);
  }

  const second = ensureDevLicense({ licenseFile, openStore });
  assert.deepEqual(second, { key: first.key, issued: false });

  // DB reset / revocation: stored key no longer validates -> reissue.
  valid.clear();
  const third = ensureDevLicense({ licenseFile, openStore });
  assert.equal(third.issued, true);
  assert.notEqual(third.key, first.key);
  assert.equal((await readFile(licenseFile, 'utf8')).trim(), third.key);
});

test('mergeLicenseIntoConfig injects into a clean env', () => {
  const result = mergeLicenseIntoConfig({}, 'lp_dev');
  assert.equal(result.liveTier, true);
  assert.deepEqual(JSON.parse(result.envAdditions.FREEAPI_CONFIG_JSON), { license: 'lp_dev' });
  assert.deepEqual(result.warnings, []);
});

test('mergeLicenseIntoConfig merges around user config without clobbering it', () => {
  const env = { FREEAPI_CONFIG_JSON: JSON.stringify({ admin: { email: 'a@b.c' } }) };
  const result = mergeLicenseIntoConfig(env, 'lp_dev');
  assert.equal(result.liveTier, true);
  assert.deepEqual(JSON.parse(result.envAdditions.FREEAPI_CONFIG_JSON), {
    admin: { email: 'a@b.c' },
    license: 'lp_dev',
  });
});

test('mergeLicenseIntoConfig lets a user license win', () => {
  const env = { LIBREPOOL_CONFIG_JSON: JSON.stringify({ license: 'lp_user' }) };
  const result = mergeLicenseIntoConfig(env, 'lp_dev');
  assert.equal(result.liveTier, false);
  // Surfaced under the name the router actually reads.
  assert.deepEqual(JSON.parse(result.envAdditions.FREEAPI_CONFIG_JSON), { license: 'lp_user' });
  assert.match(result.warnings[0], /already has a license/);
});

test('mergeLicenseIntoConfig warns instead of merging into broken JSON', () => {
  const result = mergeLicenseIntoConfig({ FREEAPI_CONFIG_JSON: '{nope' }, 'lp_dev');
  assert.equal(result.liveTier, false);
  assert.deepEqual(result.envAdditions, {});
  assert.match(result.warnings[0], /not valid JSON/);
});

test('mergeLicenseIntoConfig never rewrites a user config file', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'librepool-devfull-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const configPath = join(dir, 'config.json');
  await writeFile(configPath, '{"admin":{"email":"a@b.c"}}\n');
  const result = mergeLicenseIntoConfig({ FREEAPI_CONFIG_PATH: configPath }, 'lp_dev');
  assert.equal(result.liveTier, false);
  assert.deepEqual(result.envAdditions, {});
  assert.match(result.warnings[0], /left untouched/);
  assert.equal(await readFile(configPath, 'utf8'), '{"admin":{"email":"a@b.c"}}\n');
});

test('isLocalCatalogUrl recognises only this feed', () => {
  assert.equal(isLocalCatalogUrl('http://127.0.0.1:8080', 8080), true);
  assert.equal(isLocalCatalogUrl('http://localhost:8080/', 8080), true);
  assert.equal(isLocalCatalogUrl('http://127.0.0.1:9999', 8080), false);
  assert.equal(isLocalCatalogUrl('https://api.librepool.com', 8080), false);
  assert.equal(isLocalCatalogUrl('not a url', 8080), false);
});

test('generated dev files are gitignored', () => {
  const gitignore = fs.readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  // catalog/dev-keys/ covers signing-*.pem and dev-license-key.txt;
  // *.db covers catalog/data/licenses.db (+ -wal/-shm sidecars).
  assert.match(gitignore, /^catalog\/dev-keys\/$/m);
  assert.match(gitignore, /^\*\.db$/m);
  assert.match(gitignore, /^\*\.db-wal$/m);
  assert.match(gitignore, /^\*\.db-shm$/m);
});
