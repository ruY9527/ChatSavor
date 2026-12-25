'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = { console, Set };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

const SAMPLE_RECORDS = [
  { id: 'r1', title: 'Redis 分布式锁原理', platform: 'ChatGPT', tags: ['redis', 'backend'], markdown: 'Redlock 分布式锁超时续期机制与最佳实践。' },
  { id: 'r2', title: 'Redis 缓存穿透解决方案', platform: 'Claude', tags: ['redis', 'cache'], markdown: '布隆过滤器结合分布式锁避免缓存击穿。' },
  { id: 'r3', title: 'React 状态管理对比', platform: 'DeepSeek', tags: ['frontend', 'react'], markdown: 'Zustand 与 Redux Toolkit 的适用场景。' }
];

test('V30-KG-1 findRelatedNotes ranks relevant records and excludes self', () => {
  const ctx = loadIntoSandbox('src/lib/knowledge-graph.js');
  const kg = ctx.ChatSavorKnowledgeGraph;

  const related = kg.findRelatedNotes(SAMPLE_RECORDS[0], SAMPLE_RECORDS, { limit: 3 });
  assert.ok(related.length >= 1);
  assert.equal(related.some(x => x.id === 'r1'), false, 'must exclude self');
  assert.equal(related[0].id, 'r2');
});

test('V30-KG-2 suggestWikilinks skips code blocks and existing wikilinks', () => {
  const ctx = loadIntoSandbox('src/lib/knowledge-graph.js');
  const kg = ctx.ChatSavorKnowledgeGraph;

  const md = [
    '本文讨论 Redis 分布式锁原理 的落地。',
    '已经链接过 [[React 状态管理对比]] 不应重复提示。',
    '```md',
    'Redis 缓存穿透解决方案',
    '```'
  ].join('\n');

  const suggestions = kg.suggestWikilinks(md, SAMPLE_RECORDS);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].wikilink, '[[Redis 分布式锁原理]]');
});

test('V30-KG-3 buildGraphData and renderGraphSvg produce safe native SVG', () => {
  const ctx = loadIntoSandbox('src/lib/knowledge-graph.js');
  const kg = ctx.ChatSavorKnowledgeGraph;

  const data = kg.buildGraphData([
    ...SAMPLE_RECORDS,
    { id: 'xss', title: '<script>alert(1)</script>', platform: 'ChatGPT', tags: ['sec'], markdown: '' }
  ]);
  assert.ok(data.nodes.length >= 6);
  assert.ok(data.edges.length >= 6);

  const svg = kg.renderGraphSvg(data, { width: 640, height: 360 });
  assert.match(svg, /^<svg /);
  assert.match(svg, /<\/svg>$/);
  assert.equal(svg.includes('<script>alert(1)</script>'), false, 'must escape XML labels');
  assert.match(svg, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});
