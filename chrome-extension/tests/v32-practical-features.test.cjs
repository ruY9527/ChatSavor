'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadCleanCopy() {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/clean-copy.js'), sandbox, { filename: 'src/lib/clean-copy.js' });
  return sandbox.ChatSavorCleanCopy;
}

test('V32-CLEAN-1 strips leading and trailing AI fluff while preserving fenced code', () => {
  const api = loadCleanCopy();
  const raw = [
    '好问题！',
    '以下是详细说明：',
    '',
    '核心结论是保持零构建。',
    '',
    '',
    '',
    '```js',
    '// 希望这对你有帮助',
    'console.log("hi");',
    '```',
    '',
    '希望这对你有帮助！'
  ].join('\n');

  const res = api.stripFluff(raw);
  assert.equal(res.text.includes('好问题！'), false);
  assert.equal(res.text.includes('以下是详细说明：'), false);
  assert.equal(res.text.includes('核心结论是保持零构建。'), true);
  assert.equal(res.text.includes('// 希望这对你有帮助'), true, 'must keep code block comments');
  assert.equal(res.text.endsWith('希望这对你有帮助！'), false);
  assert.ok(res.removedLines >= 3);
});

test('V32-CLEAN-2 adapts Markdown for Notion, Feishu and Yuque presets', () => {
  const api = loadCleanCopy();
  const md = '> [!question] 提问\n> 内容\n\n行内 \\(x^2\\) 与 \\[a+b\\]';

  const notion = api.formatForNoteApp(md, 'notion');
  assert.match(notion, /\$x\^2\$/);
  assert.match(notion, /\$\$\na\+b\n\$\$/);
  assert.equal(notion.includes('[!question]'), false);

  const feishu = api.formatForNoteApp(md, 'feishu');
  assert.match(feishu, /> \*\*提问\*\*/);

  const yuque = api.formatForNoteApp(md, 'yuque');
  assert.match(yuque, /\*\*提问：\*\*/);
});

test('V32-WIRE-1 core.js, bridge.js, background.js and sidepanel wire all 4 practical features', () => {
  assert.match(read('src/content/core.js'), /ChatSavorCleanCopy/);
  assert.match(read('src/content/core.js'), /纯净复制/);
  assert.match(read('src/content/bridge.js'), /command === 'EXPORT_STARRED'/);
  assert.match(read('src/background.js'), /CHATSAVOR_BASKET_CAPTURE_ALL/);
  assert.match(read('src/sidepanel/sidepanel.html'), /id="sp-capture-all-tabs"/);
  assert.match(read('src/sidepanel/sidepanel.js'), /CHATSAVOR_BASKET_CAPTURE_ALL/);
});

test('V32-MANIFEST-1 registers clean-copy.js in content_scripts', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.content_scripts[0].js.includes('src/lib/clean-copy.js'));
});
