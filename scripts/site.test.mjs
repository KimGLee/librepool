import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { motionAllowed, progress } from '../site/main.js';

const site = new URL('../site/', import.meta.url);

test('progress runs 0 to 1 while a tall scene scrolls past', () => {
  assert.equal(progress(0, 3000, 1000), 0);
  assert.equal(progress(-1000, 3000, 1000), 0.5);
  assert.equal(progress(-9999, 3000, 1000), 1);
  assert.equal(progress(500, 3000, 1000), 0);
  assert.equal(progress(0, 800, 1000), 1);
});

test('motion needs room and permission', () => {
  assert.equal(motionAllowed({ width: 1280, height: 800, reduce: false }), true);
  assert.equal(motionAllowed({ width: 767, height: 800, reduce: false }), false);
  assert.equal(motionAllowed({ width: 1280, height: 639, reduce: false }), false);
  assert.equal(motionAllowed({ width: 1280, height: 800, reduce: true }), false);
});

test('the page loads nothing from another origin', () => {
  const remote = /(?:\bsrc=|<link\b[^>]*\bhref=)["']?(?:https?:)?\/\/|url\(\s*["']?(?:https?:)?\/\/|\bfetch\(|@import/;
  for (const name of readdirSync(site).filter(n => /\.(html|css|js)$/.test(n))) {
    assert.doesNotMatch(readFileSync(new URL(name, site), 'utf8'), remote, name);
  }
});
