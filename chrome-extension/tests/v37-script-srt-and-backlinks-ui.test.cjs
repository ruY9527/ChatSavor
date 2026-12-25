'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadScriptBuilder() {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/script-builder.js'), sandbox, { filename: 'src/lib/script-builder.js' });
  return sandbox.ChatSavorScriptBuilder;
}

test('V37-SCRIPT-1 converts multi-turn Q&A into clean podcast script', () => {
  const api = loadScriptBuilder();
  const script = api.toPodcastScript([
    { role: 'user', markdown: '**为什么**要保持零构建？' },
    { role: 'assistant', markdown: '因为加载快。\n```js\nconst a = 1;\n```\n而且[零依赖](https://example.com)。' }
  ]);
  assert.match(script, /\*\*主持：\*\* 为什么要保持零构建？/);
  assert.match(script, /\*\*嘉宾：\*\* 因为加载快。/);
  assert.match(script, /此处省略代码示例/);
  assert.equal(script.includes('https://example.com'), false);
});

test('V37-SRT-1 exports valid SRT subtitle blocks with sequential timestamps', () => {
  const api = loadScriptBuilder();
  const srt = api.toSrtSubtitles('第一句很清楚。第二句用来验证字幕切分和时间轴。');
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:/);
  assert.match(srt, /\n2\n00:00:/);
  assert.match(srt, /第一句很清楚。/);
});

test('V37-UI-1 options page wires showBacklinksBtn and script-builder.js', () => {
  assert.match(read('src/options/options.html'), /id="showBacklinksBtn"/);
  assert.match(read('src/options/options.html'), /script-builder\.js/);
  assert.match(read('src/options/options.js'), /buildBacklinksIndex/);
});
