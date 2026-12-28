'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.5.0: version aligned, plan indexed, v5.4.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[5-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.5.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.5.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.4.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.5\.0"/);
});

test('v5.5.0: Side Panel unified search includes handoff capability badge and clear button', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /id="sp-kb-unified-clear"/);
  assert.match(spHtml, /id="sp-kb-unified-handoff-badge"/);
  assert.match(spJs, /updateUnifiedHandoffBadge/);
  assert.match(spJs, /sp-kb-unified-clear/);
});

test('v5.5.0: popup controller provides actionable guidance when reply count is zero', () => {
  const ctrl = read('src/popup/controller.js');
  assert.match(ctrl, /采样结构/);
  assert.match(ctrl, /站点规则拾取/);
});
