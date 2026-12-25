'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadLib(rel) {
  const sandbox = { console, Set };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read(rel), sandbox, { filename: rel });
  return sandbox;
}

test('V36-CH-1 splits long conversation on topic shift and renders TOC markdown', () => {
  const api = loadLib('src/lib/chapter-splitter.js').ChatSavorChapters;
  const turns = [
    { role: 'user', markdown: 'Redis 分布式锁如何实现？' },
    { role: 'assistant', markdown: '使用 SET NX PX 和 Lua 脚本释放锁。' },
    { role: 'user', markdown: '换个话题，React 19 有哪些新特性？' },
    { role: 'assistant', markdown: 'React 19 引入了 Actions 和 useOptimistic。' }
  ];

  const chapters = api.splitIntoChapters(turns);
  assert.equal(chapters.length, 2);
  assert.match(chapters[0].title, /Redis/);
  assert.match(chapters[1].title, /React 19/);

  const md = api.renderChapteredMarkdown(chapters);
  assert.match(md, /## 目录/);
  assert.match(md, /## 第 1 章：/);
  assert.match(md, /## 第 2 章：/);
});

test('V36-BL-1 buildBacklinksIndex extracts outgoing and incoming wikilinks skipping code', () => {
  const kg = loadLib('src/lib/knowledge-graph.js').ChatSavorKnowledgeGraph;
  const records = [
    { id: 'a', title: 'Redis 锁原理', markdown: '详见 [[缓存击穿方案]]。\n```\n[[React 指南]]\n```' },
    { id: 'b', title: '缓存击穿方案', markdown: '配合 [[Redis 锁原理|分布式锁]] 使用。' },
    { id: 'c', title: 'React 指南', markdown: '前端内容。' }
  ];

  const idx = kg.buildBacklinksIndex(records);
  assert.deepEqual(JSON.parse(JSON.stringify(idx.outgoing.a)), [{ id: 'b', title: '缓存击穿方案' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(idx.incoming.b)), [{ id: 'a', title: 'Redis 锁原理' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(idx.incoming.a)), [{ id: 'b', title: '缓存击穿方案' }]);
  assert.equal(idx.incoming.c.length, 0, 'wikilink inside code fence must be ignored');
});

test('V36-CH-2 handles empty input gracefully', () => {
  const api = loadLib('src/lib/chapter-splitter.js').ChatSavorChapters;
  assert.deepEqual(JSON.parse(JSON.stringify(api.splitIntoChapters([]))), []);
  assert.equal(api.renderChapteredMarkdown([]), '');
});
