'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.6.0: version aligned, plan indexed, v5.5.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[6-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.6.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.6.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.5.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.6\.0"/);
});

test('v5.6.0: Options loads unified-search & workflow-engine and exposes unified search UI', () => {
  const optsHtml = read('src/options/options.html');
  const optsJs = read('src/options/options.js');
  assert.match(optsHtml, /src="\.\.\/lib\/workflow-engine\.js"/);
  assert.match(optsHtml, /src="\.\.\/lib\/unified-search\.js"/);
  assert.match(optsHtml, /id="kbUnifiedSearch"/);
  assert.match(optsHtml, /id="kbUnifiedStats"/);
  assert.match(optsHtml, /id="kbUnifiedResults"/);
  assert.match(optsJs, /ChatSavorUnifiedSearch/);
});

test('v5.6.0: Options custom workflows support one-click edit and overwrite save', () => {
  const optsJs = read('src/options/options.js');
  assert.match(optsJs, /wf-btn-edit/);
  assert.match(optsJs, /editingWorkflowId/);
  assert.match(optsJs, /保存修改/);
  assert.ok(!/chrome\.storage\.local\.set\(\{\s*prefs:\s*prefs\s*\}/.test(optsJs));
});
