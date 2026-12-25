'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadTimeline() {
  const sandbox = { console, Date };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/timeline-diff.js'), sandbox, { filename: 'src/lib/timeline-diff.js' });
  return sandbox.ChatSavorTimeline;
}

test('V35-TL-1 builds chronological topic evolution timeline with line deltas', () => {
  const tlApi = loadTimeline();
  const records = [
    { id: '2', title: 'Redis 锁方案 v2', platform: 'Claude', timestamp: '2026-12-20T10:00:00Z', markdown: 'SET NX PX\n看门狗自动续期' },
    { id: '1', title: 'Redis 锁方案 v1', platform: 'ChatGPT', timestamp: '2026-12-10T10:00:00Z', markdown: 'SET NX PX\n手动过期时间' },
    { id: '3', title: '无关主题', platform: 'Gemini', timestamp: '2026-12-22T10:00:00Z', markdown: 'CSS 网格布局' }
  ];

  const tl = tlApi.buildEvolutionTimeline('Redis', records);
  assert.equal(tl.count, 2);
  assert.equal(tl.entries[0].id, '1');
  assert.equal(tl.entries[1].id, '2');
  assert.equal(tl.entries[1].addedCount, 1);
  assert.equal(tl.entries[1].removedCount, 1);

  const md = tlApi.formatTimelineMarkdown(tl);
  assert.match(md, /对话演进时间线：Redis/);
  assert.match(md, /看门狗自动续期/);
});

test('V35-UI-1 options page wires readStatus filter, buildTimelineBtn and rule share button', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="ragReadStatusFilter"/);
  assert.match(html, /id="buildTimelineBtn"/);
  assert.match(html, /timeline-diff\.js/);
  assert.match(js, /ChatSavorTimeline/);
  assert.match(js, /readStatus:\s*statusFilter/);
  assert.match(js, /shareBtn\.textContent\s*=\s*'分享'/);
});

test('V35-EMPTY-1 timeline handles empty matches gracefully', () => {
  const tlApi = loadTimeline();
  const tl = tlApi.buildEvolutionTimeline('不存在的主题', []);
  assert.equal(tl.count, 0);
  assert.match(tlApi.formatTimelineMarkdown(tl), /未找到匹配的历史对话/);
});
