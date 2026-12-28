'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.1.0: version aligned, plan indexed, v5.0.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[1-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.1.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.1.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.0.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.1\.0"/);
});

test('v5.1.0: Side Panel exposes unified search tab, input, and live renderer', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /id="sp-kb-tab-unified"/);
  assert.match(spHtml, /id="sp-kb-unified-view"/);
  assert.match(spHtml, /id="sp-kb-unified-search"/);
  assert.match(spJs, /function renderKbUnifiedSearch\(\)/);
  assert.match(spJs, /ChatSavorUnifiedSearch/);
  assert.match(spJs, /sub === 'unified'/);
});

test('v5.1.0: core.js wires workflow output actions, customWorkflows, and researchDock toggle', () => {
  const core = read('src/content/core.js');
  assert.match(core, /cachedPrefs\.customWorkflows/);
  assert.match(core, /res\.target === 'academic'/);
  assert.match(core, /res\.target === 'handoff'/);
  assert.match(core, /cs-research-toggle/);
  assert.match(core, /更多工具 ▾/);
});

test('v5.1.0: prefs-store DEFAULTS include customWorkflows', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/v51-wf',
    runScripts: 'outside-only'
  });
  dom.window.eval(read('src/content/prefs-store.js'));
  assert.ok(Array.isArray(dom.window.ChatSavorPrefs.DEFAULTS.customWorkflows));
  dom.window.close();
});
