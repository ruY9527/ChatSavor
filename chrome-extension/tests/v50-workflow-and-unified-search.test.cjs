'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.0.0: version aligned, plan indexed, v4.9.0 archived, and release.yml ready', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v5.0.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v5.0.0_规划.md')));
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.9.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan/archive/README.md'), 'utf8'), /v5\.0\.0/);
  const releaseYml = fs.readFileSync(path.join(repoRoot, '.github/workflows/release.yml'), 'utf8');
  assert.match(releaseYml, /pack:release -- --target=all/);
  assert.match(releaseYml, /action-gh-release/);
  assert.match(releaseYml, /-chrome\.zip/);
  assert.match(releaseYml, /-edge\.zip/);
  assert.match(releaseYml, /-firefox\.zip/);
});

test('v5.0.0: workflow-engine runs builtin and custom pipelines cleanly', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/workflow-engine.js'));
  const wf = dom.window.ChatSavorWorkflow;
  const list = wf.listWorkflows([{ id: 'my-flow', name: '自定义流', steps: [{ type: 'redact' }, { type: 'output', target: 'md' }] }]);
  assert.equal(list.length, 5, '4 builtin + 1 custom workflow');
  const res = await wf.runWorkflow('obsidian-daily', { markdown: 'key=sk-123456' }, {
    redact: text => ({ text: text.replace('sk-123456', '[REDACTED]'), count: 1 })
  });
  assert.equal(res.ok, true);
  assert.equal(res.redactedCount, 1);
  assert.equal(res.markdown, 'key=[REDACTED]');
  assert.equal(res.prefsPatch.questionStyle, 'callout');
  assert.equal(res.target, 'obsidian');

  const missing = await wf.runWorkflow('non-existent', { markdown: 'x' }, {});
  assert.equal(missing.ok, false);
  assert.equal(missing.error, 'WORKFLOW_NOT_FOUND');
  dom.window.close();
});

test('v5.0.0: unified-search searches history, highlights, and basket items with ranking', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/unified-search.js'));
  const us = dom.window.ChatSavorUnifiedSearch;
  const out = us.searchAll('redis 锁', {
    history: [
      { id: 'h1', title: 'Redis 分布式锁', platform: 'Claude', markdown: '看门狗机制', tags: ['backend'] },
      { id: 'h2', title: 'CSS Flex', platform: 'ChatGPT', markdown: '布局' }
    ],
    highlights: [
      { id: 'hl1', title: 'Redis 笔记', platform: 'Gemini', quote: 'Redis 锁要设置过期时间', note: '关键点' }
    ],
    basketItems: [
      { id: 'b1', title: '对比报告', platform: 'DeepSeek', markdown: 'Redis 锁续期对比' }
    ]
  });
  assert.equal(out.total, 3);
  assert.equal(out.counts.history, 1);
  assert.equal(out.counts.highlight, 1);
  assert.equal(out.counts.basket, 1);
  assert.ok(out.items[0].score >= out.items[1].score);
  dom.window.close();
});

test('v5.0.0: core.js wires workflow selector and lazy-loader/background stay aligned', () => {
  const core = read('src/content/core.js');
  assert.match(core, /cs-workflow-select/);
  assert.match(core, /ensureLazyGlobal\('workflow',\s*'ChatSavorWorkflow'/);
  const bg = read('src/background.js');
  assert.match(bg, /'src\/lib\/workflow-engine\.js': true/);
  assert.match(bg, /'src\/lib\/unified-search\.js': true/);
});

test('v5.0.0: docs site exposes v5.x major changelog section', () => {
  const docsApp = fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8');
  assert.match(docsApp, /"major":\s*"v5\.x"/);
  assert.match(docsApp, /"version":\s*"v5\.0\.0"/);
});
