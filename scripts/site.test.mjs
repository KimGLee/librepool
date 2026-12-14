import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { motionAllowed, passage, progress } from '../site/main.js';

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

test('passage runs 0 to 1 while a block crosses the screen', () => {
  assert.equal(passage(1000, 500, 1000), 0);
  assert.equal(passage(250, 500, 1000), 0.5);
  assert.equal(passage(-500, 500, 1000), 1);
  assert.equal(passage(3000, 500, 1000), 0);
});

test('numbers on the page match the README', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const page = readFileSync(new URL('index.html', site), 'utf8').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
  for (const claim of ['108 models', '15 providers', '129 providers']) {
    assert.ok(readme.includes(claim), `README: ${claim}`);
    assert.ok(page.includes(claim), `page: ${claim}`);
  }
});

test('every local image exists and stays under 400 KB', () => {
  const images = [...readFileSync(new URL('index.html', site), 'utf8').matchAll(/(?:src|srcset)="(img\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(images.length >= 10, `only ${images.length} images`);
  for (const image of images) assert.ok(statSync(new URL(image, site)).size < 400_000, image);
});

test('the page works under the Content-Security-Policy it is served with', () => {
  assert.match(readFileSync(new URL('_headers', site), 'utf8'), /Content-Security-Policy: default-src 'self'/);
  const page = readFileSync(new URL('index.html', site), 'utf8');
  assert.doesNotMatch(page, /\sstyle=|<style|\son\w+=/, 'inline styles and handlers are blocked');
  assert.doesNotMatch(page, /<script(?![^>]*\ssrc=)/, 'inline scripts are blocked');
});

test('quick start repeats every hero command, so step 1 works on its own', () => {
  const page = readFileSync(new URL('index.html', site), 'utf8');
  const [hero, step] = [...page.matchAll(/<code data-commands>([\s\S]*?)<\/code>/g)].map(m => m[1].trim());
  assert.ok(step, 'step 1 has no copyable commands');
  assert.equal(step, hero);
});

test('phones get their own readable screenshots', () => {
  const page = readFileSync(new URL('index.html', site), 'utf8');
  assert.equal([...page.matchAll(/<source media="\(max-width: 600px\)" srcset="img\//g)].length, 4);
});

test('the route-line background is local art that stays behind the page', () => {
  const css = readFileSync(new URL('styles.css', site), 'utf8');
  const art = [...css.matchAll(/url\("(img\/[^"]+)"\)/g)].map(m => m[1]);
  assert.ok(art.includes('img/routes.svg'), 'no route art');
  for (const file of art) assert.ok(statSync(new URL(file, site)).size < 20_000, file);
  // Sized from the margin beside the 1120px column, so it can never run behind the text.
  assert.match(css, /mask-size: min\(200px, calc\(\(100% - 1120px\) \/ 2 - 10px\)\)/);
  assert.match(css, /@media \(min-width: 1260px\)/, 'thinner margins turn the art into scratches');
  assert.match(css, /@supports \(mask-repeat:/, 'without mask support the layer would tint the whole page');
  assert.match(css, /body::before\s*\{[^}]*z-index:\s*-1[^}]*pointer-events:\s*none/s);
});
