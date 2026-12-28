'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.8.0: version aligned, roadmap present, v5.7.0 archived, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:[89]|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.8.0-v6.0.0_路线图.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.7.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.8\.0"/);
});

test('v5.8.0 contract: both Options and Side Panel pass all 3 asset types to unified search', () => {
  const optsJs = read('src/options/options.js');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(optsJs, /us\.searchAll\(q,\s*\{\s*history:/);
  assert.match(optsJs, /highlights:/);
  assert.match(optsJs, /basketItems:\s*triple\[2\]/);
  assert.match(spJs, /us\.searchAll\(q,\s*\{[\s\S]*?history:[\s\S]*?highlights:[\s\S]*?basketItems:/);

  const optsHtml = read('src/options/options.html');
  assert.match(optsHtml, /id="kbUnifiedChips"/);
  assert.match(optsHtml, /id="kbUnifiedClear"/);
  assert.match(optsJs, /kb-search-hit/);
});

test('v5.8.0: custom workflow supports cancel edit, duplicate clone, and optional format field', () => {
  const optsHtml = read('src/options/options.html');
  const optsJs = read('src/options/options.js');
  assert.match(optsHtml, /id="cancelCustomWorkflowBtn"/);
  assert.match(optsHtml, /id="wfFormat"/);
  assert.match(optsJs, /wf-btn-dup/);

  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/workflow-engine.js'));
  const norm = dom.window.ChatSavorWorkflow.normalizeWorkflow({
    id: 'paper', name: '论文流', format: 'tex', steps: [{ type: 'output', target: 'academic' }]
  });
  assert.equal(norm.format, 'tex');
  const bad = dom.window.ChatSavorWorkflow.normalizeWorkflow({
    id: 'bad', name: '坏格式', format: 'exe', steps: [{ type: 'output', target: 'academic' }]
  });
  assert.equal(bad.format, undefined);
  dom.window.close();
});

test('v5.8.0: options-history-ui findDuplicateRecords groups duplicate URLs and fingerprints', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-history-ui.js'));
  const res = dom.window.ChatSavorOptionsHistoryUI.findDuplicateRecords([
    { id: '1', url: 'https://chatgpt.com/c/abc#top', title: 'A', markdown: 'one' },
    { id: '2', url: 'https://chatgpt.com/c/abc', title: 'A2', markdown: 'two' },
    { id: '3', title: 'Same Title', markdown: 'same body text' },
    { id: '4', title: 'same title', markdown: 'same body text' },
    { id: '5', title: 'Unique', markdown: 'unique content' }
  ]);
  assert.equal(res.groupCount, 2);
  assert.equal(res.duplicateCount, 2);
  dom.window.close();
});
