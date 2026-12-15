import { afterAll, afterEach, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, initDb, setSetting } from '../../db/index.js';
import { resolveCatalogCapabilities } from '../../lib/model-capabilities.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'export-capabilities-'));
afterEach(() => getDb().close?.());
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

it('exports unchecked, explicitly disabled, locally overridden and uncached routes separately (#2260)', () => {
  const dbPath = path.join(dir, 'test.db');
  initDb(dbPath);
  const db = getDb();
  const ids = ['gpt-4o', 'relay/gpt-4o', 'vendor/gpt-4o', 'unknown'];
  for (const id of ids) {
    db.prepare(`INSERT INTO models(platform,model_id,display_name,intelligence_rank,speed_rank,supports_vision,supports_tools)
      VALUES ('fixture',?,?,50,50,0,0)`).run(id,id);
  }
  setSetting('catalog_applied_json', JSON.stringify({ models: [
    { platform: 'fixture', modelId: ids[0], supportsVision: null },
    { platform: 'fixture', modelId: ids[1], supportsVision: false, supportsTools: false },
    { platform: 'fixture', modelId: ids[2], supportsVision: null, supportsTools: null },
  ] }));
  db.prepare('INSERT INTO model_overrides(platform,model_id,overrides_json) VALUES (?,?,?)')
    .run('fixture', ids[2], JSON.stringify({ supportsTools: false, catalogDefaults: {supportsTools: true} }));
  const cli = fileURLToPath(new URL('../../scripts/export-catalog.ts', import.meta.url));
  const output = execFileSync(process.execPath, ['--import', 'tsx', cli, '--db', dbPath, '--stdout'], { encoding: 'utf8' });
  const doc = JSON.parse(output);
  const rows = ids.map(id => doc.models.find((m: {modelId: string; platform: string}) => m.platform === 'fixture' && m.modelId === id));
  expect(rows.map(r => [r.supportsVision,r.supportsTools])).toEqual([[null,null],[false,false],[null,false],[false,false]]);
  expect(resolveCatalogCapabilities(rows[0])).toMatchObject({ supportsVision: 1, supportsTools: 1 });
  expect(resolveCatalogCapabilities(rows[1])).toMatchObject({ supportsVision: 0, supportsTools: 0 });
});

it.each(['{not json', '{}', 'null'])('exports effective flags when the saved catalog is %s', (cached) => {
  const dbPath = path.join(dir, 'corrupt-catalog.db');
  const db = initDb(dbPath);
  db.prepare(`INSERT OR REPLACE INTO models(platform,model_id,display_name,intelligence_rank,speed_rank,supports_vision,supports_tools)
    VALUES ('fixture','recovery','Recovery',50,50,0,1)`).run();
  setSetting('catalog_applied_json', cached);
  db.prepare(`INSERT OR REPLACE INTO model_overrides(platform,model_id,overrides_json)
    VALUES ('fixture','recovery','{"supportsTools":false}')`).run();

  expect(readCapabilityFixtures(dbPath)).toMatchObject({
    recovery: { supportsVision: false, supportsTools: false },
  });
});

it('ignores invalid overrides without dropping healthy rows or unverified flags', () => {
  const dbPath = path.join(dir, 'corrupt-overrides.db');
  const db = initDb(dbPath);
  const insertModel = db.prepare(`INSERT INTO models(platform,model_id,display_name,intelligence_rank,speed_rank,supports_vision,supports_tools)
    VALUES ('fixture',?,?,50,50,1,1)`);
  const insertOverride = db.prepare(`INSERT INTO model_overrides(platform,model_id,overrides_json)
    VALUES ('fixture',?,?)`);
  for (const [id, blob] of [['broken', '{bad'], ['empty', ''], ['healthy', '{"supportsTools":false}']]) {
    insertModel.run(id, id);
    insertOverride.run(id, blob);
  }
  setSetting('catalog_applied_json', JSON.stringify({ models: [
    { platform: 'fixture', modelId: 'broken', supportsVision: null, supportsTools: true },
    { platform: 'fixture', modelId: 'empty', supportsVision: true, supportsTools: null },
    { platform: 'fixture', modelId: 'healthy', supportsVision: true, supportsTools: null },
  ] }));

  expect(readCapabilityFixtures(dbPath)).toEqual({
    broken: { supportsVision: null, supportsTools: true },
    empty: { supportsVision: true, supportsTools: null },
    healthy: { supportsVision: true, supportsTools: false },
  });
});

function readCapabilityFixtures(dbPath: string) {
  const cli = fileURLToPath(new URL('../../scripts/export-catalog.ts', import.meta.url));
  const output = execFileSync(process.execPath, ['--import', 'tsx', cli, '--db', dbPath, '--stdout'], { encoding: 'utf8' });
  const doc = JSON.parse(output) as { models: { platform: string; modelId: string; supportsVision: boolean | null; supportsTools: boolean | null }[] };
  return Object.fromEntries(doc.models.filter(row => row.platform === 'fixture').map(
    ({ modelId, supportsVision, supportsTools }) => [modelId, { supportsVision, supportsTools }],
  ));
}
