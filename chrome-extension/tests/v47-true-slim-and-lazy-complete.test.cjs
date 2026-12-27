'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.7.0: version aligned, plan indexed, and docs changelog includes v4.5/v4.6/v4.7', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:[7-9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v4.7.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.7.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan/archive/README.md'), 'utf8'), /v4\.7\.0/);
  const docsApp = fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8');
  assert.match(docsApp, /"version":\s*"v4\.7\.0"/);
  assert.match(docsApp, /"version":\s*"v4\.6\.0"/);
  assert.match(docsApp, /"version":\s*"v4\.5\.0"/);
});

test('v4.7.0: all 6 moved content modules in core.js/picker use lazy-loading closures', () => {
  const core = read('src/content/core.js');
  assert.match(core, /ensureLazyGlobal\('research',\s*'ChatSavorResearch'/);
  assert.match(core, /ensureLazyGlobal\('logseq',\s*'ChatSavorLogseq'/);
  assert.match(core, /ensureLazyGlobal\('scholar',\s*'ChatSavorScholar'/);
  assert.match(core, /ensureLazyGlobal\('local-ai',\s*'ChatSavorLocalAI'/);
  assert.match(core, /ensureLazyGlobal\('knowledge-graph',\s*'ChatSavorKnowledgeGraph'/);
  assert.match(read('src/content/multi-qa-picker.js'), /ensureLoaded\('dev-hub'\)/);
});

test('v4.7.0: core.js and options.js truly delegate to split modules without duplicate bodies', () => {
  const core = read('src/content/core.js');
  assert.match(core, /ChatSavorModalThread\.renderThreadPreview/);
  assert.ok(!core.includes("var summary = document.createElement('strong');\n      summary.textContent = 'X Thread"), 'core.js should not keep duplicate X Thread renderer');
  assert.match(core, /ChatSavorModalTabs\.renderFormulaPreviewHtml/);

  const opts = read('src/options/options.js');
  assert.match(opts, /historyUiMod = globalThis\.ChatSavorOptionsHistoryUI/);
  assert.match(opts, /ecoAiMod = globalThis\.ChatSavorOptionsEcoAI/);
  assert.ok(!opts.includes('var QUOTA = 10 * 1024 * 1024;'), 'options.js should delegate storage quota bar cleanly');
});

test('v4.7.0: sidepanel highlights includes one-click clear filters button', () => {
  const sp = read('src/sidepanel/sidepanel.js');
  assert.match(sp, /sp-kb-hl-reset-filter/);
  assert.match(sp, /清空筛选/);
});

test('v4.7.0: handoff fallback copy clearly guides drag-and-drop continuation', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/handoff-builder.js'));
  const sup = dom.window.ChatSavorHandoff.getFileUploadSupport('perplexity');
  assert.equal(sup.level, 'fallback');
  assert.equal(sup.autoUpload, false);
  assert.match(sup.label, /自动下载 \.md/);
  dom.window.close();
});
