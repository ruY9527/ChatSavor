'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.2.0: version aligned, plan indexed, v5.1.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[2-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.2.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.2.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.1.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.2\.0"/);
});

test('v5.2.0: Options exposes custom workflow manager and serializes via save("prefs", prefs)', () => {
  const optsHtml = read('src/options/options.html');
  const optsJs = read('src/options/options.js');
  assert.match(optsHtml, /id="customWorkflowForm"/);
  assert.match(optsHtml, /id="wfName"/);
  assert.match(optsHtml, /id="wfTarget"/);
  assert.match(optsHtml, /id="addCustomWorkflowBtn"/);
  assert.match(optsHtml, /id="customWorkflowList"/);
  assert.match(optsJs, /function renderCustomWorkflowsList\(\)/);
  assert.ok(!/chrome\.storage\.local\.set\(\{\s*prefs:\s*prefs\s*\}/.test(optsJs), 'must never write raw prefs object');
});

test('v5.2.0: Side Panel unified search includes type chips, safe highlight marking, and callout button', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /id="sp-kb-unified-chips"/);
  assert.match(spJs, /data-unified-type/);
  assert.match(spJs, /appendHighlightedText\(excerpt,\s*hit\.snippet,\s*firstTerm\)/);
  assert.match(spJs, /hit\.type === 'highlight'/);
  assert.match(spJs, /formatHighlightCallout/);
});

test('v5.2.0: prefs-store and core.js persist researchDockCompact preference', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/v52-compact',
    runScripts: 'outside-only'
  });
  dom.window.eval(read('src/content/prefs-store.js'));
  assert.equal(dom.window.ChatSavorPrefs.DEFAULTS.researchDockCompact, false);
  dom.window.close();
  assert.match(read('src/content/core.js'), /persistPref\('researchDockCompact'/);
});
