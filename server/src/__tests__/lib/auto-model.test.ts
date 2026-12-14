import { describe, it, expect } from 'vitest';
import { AUTO_MODEL_ID, isAutoModel } from '../../lib/auto-model.js';

describe('isAutoModel', () => {
  it('matches the virtual auto model and its aliases', () => {
    expect(AUTO_MODEL_ID).toBe('auto');
    for (const id of [undefined, '', 'AUTO', 'Auto:smart', 'auto', 'auto:work']) {
      expect(isAutoModel(id), String(id)).toBe(true);
    }
  });

  it('does not match model ids that merely start with the letters', () => {
    for (const id of ['automatic', 'auto-foo', 'automated-model', 'autoo']) {
      expect(isAutoModel(id), id).toBe(false);
    }
  });
});
