import type { Db } from '../db/types.js';
import { parseOverrides } from './model-state.js';

type Field = 'supportsVision' | 'supportsTools';
type Row = { platform: string; modelId: string; modality?: string; supportsVision?: boolean | null; supportsTools?: boolean | null };

// SQLite stores effective flags as 0/1. Only the original catalog can tell us
// that a flag was unverified. Carry that distinction across export/import,
// without treating an explicitly disabled relay capability as a model default.
export function capabilityExporter(db: Db) {
  const cached = db.prepare("SELECT value FROM settings WHERE key='catalog_applied_json'").get() as { value: string } | undefined;
  const rows = new Map<string, Row>();
  const key = (platform: string, model: string) => JSON.stringify([platform, model]);
  for (const row of cachedModels(cached?.value)) {
    if (row && (!row.modality || row.modality === 'text')) rows.set(key(row.platform, row.modelId), row);
  }
  const overrides = new Map<string, Partial<Record<Field, boolean>>>();
  const edits = db.prepare('SELECT platform, model_id, overrides_json FROM model_overrides').all() as
    { platform: string; model_id: string; overrides_json: string }[];
  for (const row of edits) {
    overrides.set(key(row.platform, row.model_id), parseOverrides(row.overrides_json));
  }
  return (platform: string, model: string, field: Field, effective: number): boolean | null => {
    const id = key(platform, model);
    const override = overrides.get(id)?.[field];
    if (typeof override === 'boolean') return override;
    const source = rows.get(id);
    return source && source[field] == null ? null : effective === 1;
  };
}

function cachedModels(raw: string | undefined): Row[] {
  if (!raw) return [];
  try {
    const catalog = JSON.parse(raw) as { models?: Row[] } | null;
    return Array.isArray(catalog?.models) ? catalog.models : [];
  } catch {
    return [];
  }
}
