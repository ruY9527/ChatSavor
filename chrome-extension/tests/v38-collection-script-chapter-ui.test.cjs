'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadLib(rel, globalName) {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read(rel), sandbox, { filename: rel });
  return sandbox[globalName];
}

test('V38-VTT-1 exports valid WebVTT header and dot-millisecond timestamps', () => {
  const api = loadLib('src/lib/script-builder.js', 'ChatSavorScriptBuilder');
  assert.equal(api.formatVttTime(65.25), '00:01:05.250');
  const vtt = api.toVttSubtitles('第一句很清楚。第二句用来验证 WebVTT 输出。');
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:/);
  assert.equal(vtt.includes(','), false);
  assert.match(vtt, /第一句很清楚。/);
  assert.equal(api.toVttSubtitles(''), 'WEBVTT');
});

test('V38-UI-1 options collection bar wires chapter, podcast, SRT, and VTT exports', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /chapter-splitter\.js/);
  assert.match(html, /script-builder\.js/);
  ['collectionChapterMd', 'collectionPodcast', 'collectionSrt', 'collectionVtt'].forEach((id) => {
    assert.match(html, new RegExp(`id="${id}"`));
    assert.match(js, new RegExp(id));
  });
  assert.match(js, /function recordsToTurns\(/);
  assert.match(js, /splitIntoChapters\(recordsToTurns\(picked\)\)/);
  assert.match(js, /toPodcastScript\(recordsToTurns\(picked\)\)/);
  assert.match(js, /toVttSubtitles\(joined\)/);
});

test('V38-CHAPTER-1 chapter splitter turns records into TOC markdown', () => {
  const cs = loadLib('src/lib/chapter-splitter.js', 'ChatSavorChapters');
  const chapters = cs.splitIntoChapters([
    { role: 'user', markdown: 'Redis 分布式锁如何续期' },
    { role: 'assistant', markdown: '使用 Watchdog 定时续期即可。' },
    { role: 'user', markdown: '换个话题：如何配置 Docker 网络' },
    { role: 'assistant', markdown: '推荐使用自定义 bridge 网络。' }
  ]);
  const md = cs.renderChapteredMarkdown(chapters);
  assert.equal(chapters.length, 2);
  assert.match(md, /## 目录/);
  assert.match(md, /## 第 1 章：/);
  assert.match(md, /## 第 2 章：/);
});
