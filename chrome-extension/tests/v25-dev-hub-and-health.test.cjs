'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = { console, URL, Int32Array };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V25-HEALTH-1 inspects healthy, degraded and empty snapshots without leaking URL query or prose', () => {
  const ctx = loadIntoSandbox('src/lib/platform-health.js');
  const health = ctx.ChatSavorPlatformHealth;

  const healthy = health.inspect({
    url: 'https://chatgpt.com/c/secret-id?token=abc123',
    adapterId: 'chatgpt',
    adapterName: 'ChatGPT',
    replyCount: 4,
    userCount: 4
  });
  assert.equal(healthy.status, 'healthy');
  assert.equal(healthy.host, 'chatgpt.com');
  const md = health.formatReport(healthy);
  assert.equal(md.includes('secret-id'), false);
  assert.equal(md.includes('token=abc123'), false);

  const degraded = health.inspect({
    url: 'https://claude.ai/chat/123',
    adapterId: 'claude',
    adapterName: 'Claude',
    replyCount: 2,
    userCount: 0
  });
  assert.equal(degraded.status, 'degraded');
  assert.ok(degraded.warnings.length > 0);

  const empty = health.inspect({
    url: 'https://deepseek.com/',
    adapterId: 'deepseek',
    adapterName: 'DeepSeek',
    replyCount: 0,
    userCount: 0
  });
  assert.equal(empty.status, 'empty');
});

test('V25-DEVHUB-1 merges multi-turn code evolution and renders project tree', () => {
  const ctx = loadIntoSandbox('src/lib/dev-hub.js');
  const dev = ctx.ChatSavorDevHub;

  const turns = [
    { markdown: '```js title="src/app.js"\nconst a = 1;\n```\n```python:utils/calc.py\ndef add(x,y): return x+y\n```' },
    { markdown: '```js\n// src/app.js\nconst a = 1;\nconst b = 2;\n```' }
  ];
  const evo = dev.mergeCodeEvolution(turns);
  assert.equal(evo.files.length, 2);

  const appFile = evo.files.find((f) => f.filename === 'src/app.js');
  assert.ok(appFile);
  assert.equal(appFile.revisionCount, 2);
  assert.equal(appFile.changed, true);
  assert.match(appFile.latestCode, /const b = 2;/);
  assert.match(evo.tree, /src\//);
  assert.match(evo.tree, /app\.js/);
  assert.match(evo.tree, /utils\//);
});

test('V25-DEVHUB-2 generates unified diff between revisions and empty string when unchanged', () => {
  const ctx = loadIntoSandbox('src/lib/dev-hub.js');
  const dev = ctx.ChatSavorDevHub;

  assert.equal(dev.unifiedDiff('a\nb', 'a\nb', 'src/a.js'), '');
  const patch = dev.unifiedDiff('line1\nold\nline3', 'line1\nnew\nline3', 'src/a.js');
  assert.match(patch, /^--- a\/src\/a\.js/m);
  assert.match(patch, /^\+\+\+ b\/src\/a\.js/m);
  assert.match(patch, /^-old$/m);
  assert.match(patch, /^\+new$/m);
});

test('V25-DEVHUB-3 estimates token breakdown across prose, code, math, cot and question', () => {
  const ctx = loadIntoSandbox('src/lib/dev-hub.js');
  const dev = ctx.ChatSavorDevHub;

  const breakdown = dev.estimateTokenBreakdown({
    question: '如何实现快速排序？',
    thinking: '先考虑分区策略',
    markdown: '这是说明文字 $O(n \\log n)$。\n```js\nfunction sort(arr) { return arr.sort(); }\n```'
  });
  assert.ok(breakdown.total > 0);
  assert.ok(breakdown.prose > 0);
  assert.ok(breakdown.code > 0);
  assert.ok(breakdown.math > 0);
  assert.ok(breakdown.cot > 0);
  assert.ok(breakdown.question > 0);
  assert.equal(breakdown.total, breakdown.prose + breakdown.code + breakdown.math + breakdown.cot + breakdown.question);
});

test('V25-DEVHUB-4 builds ADR, ISSUE, PR_SUMMARY and CONTEXT documents', () => {
  const ctx = loadIntoSandbox('src/lib/dev-hub.js');
  const dev = ctx.ChatSavorDevHub;
  const payload = {
    title: '迁移存储层到 IndexedDB',
    platform: 'Claude',
    date: '2026-12-19',
    question: '如何避免 localStorage 5MB 上限？',
    markdown: '使用 IndexedDB 异步事务。\n```js title="src/db.js"\nexport const openDb = () => {};\n```'
  };

  assert.match(dev.buildEngineeringDoc('adr', payload), /# ADR: 迁移存储层到 IndexedDB/);
  assert.match(dev.buildEngineeringDoc('issue', payload), /## 验收清单/);
  assert.match(dev.buildEngineeringDoc('pr', payload), /## Test Plan/);
  assert.match(dev.buildEngineeringDoc('context', payload), /# CONTEXT: 迁移存储层到 IndexedDB/);
  assert.match(dev.buildEngineeringDoc('context', payload), /src\/db\.js/);
});
