'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.8.0: version aligned, plan indexed, and docs changelog includes v4.8.0', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:[8-9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v4.8.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.8.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan/archive/README.md'), 'utf8'), /v4\.8\.0/);
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v4\.8\.0"/);
});

test('v4.8.0: ChatSavorMinimap exposes filterMinimapTurns for keyword and starred filtering', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/minimap-v48',
    runScripts: 'outside-only'
  });
  dom.window.eval(read('src/content/chat-minimap.js'));
  const mm = dom.window.ChatSavorMinimap;
  assert.equal(typeof mm.filterMinimapTurns, 'function');
  const turns = [
    { id: 't1', starHash: 'h1', question: 'Redis 锁续期怎么做', answerPreview: '看门狗' },
    { id: 't2', starHash: 'h2', question: 'CSS Flex 布局', answerPreview: 'justify-content' },
    { id: 't3', starHash: 'h3', question: 'Redis 缓存穿透', answerPreview: '布隆过滤器' }
  ];
  const byQuery = mm.filterMinimapTurns(turns, { query: 'redis' });
  assert.equal(byQuery.length, 2);
  const byStar = mm.filterMinimapTurns(turns, { query: 'redis', onlyStarred: true, starredMap: { h3: true } });
  assert.equal(byStar.length, 1);
  assert.equal(byStar[0].id, 't3');
  dom.window.close();
});

test('v4.8.0: sidepanel and options highlight modules provide Obsidian callout formatter', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/sidepanel/sidepanel-highlights.js'));
  dom.window.eval(read('src/options/options-highlights.js'));
  const item = {
    title: '架构思考',
    platform: 'Claude',
    quote: '第一行\n第二行',
    note: '值得深挖',
    sourceUrl: 'https://claude.ai/chat/123'
  };
  const spOut = dom.window.ChatSavorSidePanelHighlights.formatHighlightCallout(item);
  const optOut = dom.window.ChatSavorOptionsHighlights.formatHighlightCallout(item);
  assert.equal(spOut, optOut, 'sidepanel and options callout output must match');
  assert.match(spOut, /^> \[!quote\] 架构思考 · Claude/);
  assert.match(spOut, /> \*\*批注\*\*：值得深挖/);
  assert.match(spOut, /> 来源：https:\/\/claude\.ai\/chat\/123/);
  assert.match(read('src/sidepanel/sidepanel.js'), /sp-kb-hl-callout/);
  dom.window.close();
});

test('v4.8.0: options.js actively delegates to historyUiMod and ecoAiMod', () => {
  const opts = read('src/options/options.js') + '\n' + read('src/options/options-ai.js');
  assert.match(opts, /historyUiMod\.sortHistoryItems\(/);
  assert.match(opts, /ecoAiMod\.isSafeLoopbackUrl\(/);
});

test('v4.8.0: options-history-ui supports legacy time/longest/title sort keys', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-history-ui.js'));
  const hui = dom.window.ChatSavorOptionsHistoryUI;
  const rows = [
    { id: '1', time: '2026-01-01', title: 'B', markdown: 'short' },
    { id: '2', time: '2026-02-01', title: 'A', markdown: 'much longer body' }
  ];
  assert.equal(hui.sortHistoryItems(rows, 'oldest')[0].id, '1');
  assert.equal(hui.sortHistoryItems(rows, 'longest')[0].id, '2');
  assert.equal(hui.sortHistoryItems(rows, 'title')[0].id, '2');
  dom.window.close();
});
