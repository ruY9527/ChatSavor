'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.3.0: version aligned, plan indexed, v5.2.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[3-9]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.3.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.3.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.2.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.3\.0"/);
});

test('v5.3.0: command palette registers workflow options and backup summary counts customWorkflows', () => {
  const actions = read('src/content/modal-actions.js');
  assert.match(actions, /\.cs-workflow-select/);
  assert.match(actions, /工作流：/);

  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-storage.js'));
  const summary = dom.window.ChatSavorOptionsStorage.summarizeBackupPayload({
    history: [{}],
    highlights: [{}, {}],
    prefs: JSON.stringify({ customWorkflows: [{ id: 'w1' }, { id: 'w2' }] })
  }, 'merge');
  assert.match(summary, /自定义工作流：2 个/);
  dom.window.close();
});

test('v5.3.0: unified-search exports structured markdown and Side Panel wires export button', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/unified-search.js'));
  const us = dom.window.ChatSavorUnifiedSearch;
  const out = us.searchAll('redis', {
    history: [{ id: 'h1', title: 'Redis 指南', platform: 'Claude', markdown: 'Redis 缓存' }],
    highlights: [{ id: 'hl1', title: 'Redis 金句', platform: 'Gemini', quote: 'Redis 过期策略' }],
    basketItems: []
  });
  const md = us.formatUnifiedMarkdown(out, '');
  assert.match(md, /# ChatSavor 全库检索专题：redis/);
  assert.match(md, /\[历史笔记\] Redis 指南/);
  assert.match(md, /\[划词高亮\] Redis 金句/);

  const onlyHl = us.formatUnifiedMarkdown(out, 'highlight');
  assert.ok(!onlyHl.includes('[历史笔记]'));
  assert.ok(onlyHl.includes('[划词高亮]'));

  assert.match(read('src/sidepanel/sidepanel.html'), /id="sp-kb-unified-export"/);
  assert.match(read('src/sidepanel/sidepanel.js'), /formatUnifiedMarkdown/);
  dom.window.close();
});
