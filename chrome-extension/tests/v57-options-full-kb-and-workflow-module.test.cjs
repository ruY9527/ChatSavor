'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.7.0: version aligned, plan indexed, v5.6.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[7-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.7.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.7.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.6.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.7\.0"/);
});

test('v5.7.0: options-workflows.js works independently for move, merge, and basket flattening', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-workflows.js'));
  const mod = dom.window.ChatSavorOptionsWorkflows;

  const moved = mod.moveWorkflow([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 1, -1);
  assert.deepEqual(Array.from(moved, x => x.id), ['b', 'a', 'c']);

  const merged = mod.mergeIncomingWorkflows(
    [{ id: 'w1', name: 'Existing', steps: [{ type: 'redact' }] }],
    [{ id: 'w1', name: 'Dup', steps: [{ type: 'redact' }] }, { id: 'w2', name: 'New', steps: [{ type: 'output', target: 'obsidian' }] }]
  );
  assert.equal(merged.added, 1);
  assert.equal(merged.workflows.length, 2);

  const flat = mod.flattenBasketItems(JSON.stringify({ baskets: [{ items: [{ id: 'i1' }, { id: 'i2' }] }] }));
  assert.equal(flat.length, 2);
  dom.window.close();
});

test('v5.7.0: Options unified search includes baskets, export button, and callout copy', () => {
  const optsHtml = read('src/options/options.html');
  const optsJs = read('src/options/options.js');
  assert.match(optsHtml, /id="kbUnifiedExportBtn"/);
  assert.match(optsHtml, /<script src="options-workflows\.js"><\/script>/);
  assert.match(optsJs, /loadBasketItemsForSearch/);
  assert.match(optsJs, /basketItems:\s*triple\[2\]/);
  assert.match(optsJs, /kb-unified-callout/);
});
