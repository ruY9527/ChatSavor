'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.9.0: version aligned, changelog updated, and plan directory cleanly archived', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:[9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  const rootPlans = fs.readdirSync(path.join(repoRoot, 'plan')).filter(f => f.endsWith('.md'));
  assert.ok(rootPlans.includes('README.md'), 'plan/README.md should exist');
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v4.9.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.9.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.8.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v4\.9\.0"/);
});

test('v4.9.0: chat-minimap visibleItems reuses filterMinimapTurns as single source of truth', () => {
  const mm = read('src/content/chat-minimap.js');
  const fnMatch = /function visibleItems\(\)\s*\{[\s\S]*?\n  \}/.exec(mm);
  assert.ok(fnMatch, 'visibleItems function should exist');
  assert.match(fnMatch[0], /filterMinimapTurns\(/, 'visibleItems must call filterMinimapTurns');
});

test('v4.9.0: options.js actively integrates ChatSavorOptionsHighlights and callout copy', () => {
  const opts = read('src/options/options.js');
  assert.match(opts, /highlightsMod = globalThis\.ChatSavorOptionsHighlights/);
  assert.match(opts, /highlightsMod\.filterHighlights\(/);
  assert.match(opts, /highlightsMod\.summarizeHighlightStats\(/);
  assert.match(opts, /highlightsMod\.formatHighlightCallout\(/);
  assert.match(opts, /hl-btn-callout/);
});

test('v4.9.0: sidepanel highlights includes one-click clear selection button', () => {
  const sp = read('src/sidepanel/sidepanel.js');
  assert.match(sp, /sp-kb-hl-clear-selection/);
  assert.match(sp, /取消勾选/);
});
