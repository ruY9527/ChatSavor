'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.4.0: version aligned, plan indexed, v5.3.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[4-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.4.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.4.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.3.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.4\.0"/);
});

test('v5.4.0: Side Panel unified search wires direct handoff and Ctrl/Cmd+Shift+F shortcut', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /id="sp-kb-unified-handoff-target"/);
  assert.match(spHtml, /id="sp-kb-unified-handoff"/);
  assert.match(spJs, /sp-kb-unified-handoff/);
  assert.match(spJs, /handoffApi\.startHandoff\(/);
  assert.match(spJs, /ev\.shiftKey && String\(ev\.key \|\| ''\)\.toLowerCase\(\) === 'f'/);
});

test('v5.4.0: Options custom workflows support up/down sorting and JSON export/import', () => {
  const optsHtml = read('src/options/options.html');
  const optsJs = read('src/options/options.js');
  assert.match(optsHtml, /id="exportWorkflowsBtn"/);
  assert.match(optsHtml, /id="importWorkflowsBtn"/);
  assert.match(optsHtml, /id="importWorkflowsFile"/);
  assert.match(optsJs, /wf-btn-up/);
  assert.match(optsJs, /wf-btn-down/);
  assert.match(optsJs, /chatsavor-workflows-/);
  assert.ok(!/chrome\.storage\.local\.set\(\{\s*prefs:\s*prefs\s*\}/.test(optsJs));
});
