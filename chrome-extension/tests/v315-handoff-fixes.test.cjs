'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('HANDOFF-FIX-1 core.js no longer references undefined questionMd or redactEnabled and adds clipboard fallback', () => {
  const core = read('src/content/core.js');
  assert.equal(/\bquestionMd\b/.test(core.replace(/pair\.questionMd/g, '')), false);
  assert.equal(/\bredactEnabled\b/.test(core), false);
  assert.match(core, /redact:\s*!!redactionEnabled\(\)/);
  assert.match(core, /question:\s*includeQuestion \? \(question \|\| ''\) : ''/);
  assert.match(core, /已为您复制到剪贴板/);
});

test('HANDOFF-FIX-2 background.js writes session token before navigating away from about:blank', () => {
  const bg = read('src/background.js');
  assert.match(bg, /about:blank/);
  assert.match(bg, /storeArea\.set\(obj, function\(\)/);
  assert.match(bg, /chrome\.tabs\.update\(tab\.id, \{ url: targetUrl \}/);
  assert.match(bg, /waitingForTarget: true/);
});

test('HANDOFF-FIX-3 handoff-builder uses latest qianwen.com and includes domestic AI targets', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/handoff-builder.js'), sandbox, { filename: 'src/lib/handoff-builder.js' });
  const qwen = sandbox.ChatSavorHandoff.findTarget('www.qianwen.com');
  assert.ok(qwen);
  assert.equal(qwen.url, 'https://www.qianwen.com/');
  ['chatglm', 'yuanbao', 'metaso', 'yiyan'].forEach((id) => {
    assert.ok(sandbox.ChatSavorHandoff.findTarget(id), 'missing target: ' + id);
  });
});

test('HANDOFF-FIX-4 handoff-receiver skips hidden inputs and passes current host', () => {
  const receiver = read('src/content/handoff-receiver.js');
  assert.match(receiver, /function isInputCandidateUsable\(/);
  assert.match(receiver, /cs\.display === 'none'/);
  assert.match(receiver, /hasNonZeroBox\(el\)/);
  assert.match(receiver, /type: 'CHATSAVOR_CONSUME_HANDOFF', host: host/);
});

test('HANDOFF-FIX-5 handoff-receiver extracts non-decorative images and offers manual upload button', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/content/handoff-receiver.js'), sandbox, { filename: 'src/content/handoff-receiver.js' });
  const urls = sandbox.ChatSavorHandoffReceiver.extractImageUrls([
    '![logo](https://cdn.sm.cn/static/logo.png)',
    '![架构图](https://example.com/arch.png)',
    '![实验曲线](https://example.com/curve.webp)',
    '![dup](https://example.com/arch.png)'
  ].join('\n'));
  assert.deepEqual(JSON.parse(JSON.stringify(urls)), [
    'https://example.com/arch.png',
    'https://example.com/curve.webp'
  ]);
  assert.match(read('src/content/handoff-receiver.js'), /cs-handoff-upload-images/);
});

test('HANDOFF-FIX-6 buildPrompt strips decorative logo images and formats clean structured prompt', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/handoff-builder.js'), sandbox, { filename: 'src/lib/handoff-builder.js' });
  const built = sandbox.ChatSavorHandoff.buildPrompt({
    sourcePlatform: '千问',
    title: 'TextOVSR 论文解读',
    question: '总结核心创新点',
    answer: '创新点如下。\n\n![logo](https://cdn.sm.cn/static/logo.png)\n\n\n\n```js\nconst keep = "![logo](https://x/a.png)";\n```'
  }, { strategy: 'all' });
  assert.match(built.text, /### 跨平台接力上下文/);
  assert.match(built.text, /> \*\*来源\*\*：千问 ｜ \*\*主题\*\*：TextOVSR 论文解读/);
  assert.match(built.text, /### 我的新需求/);
  assert.equal(built.text.includes('https://cdn.sm.cn/static/logo.png'), false);
  assert.equal(built.text.includes('const keep = "![logo](https://x/a.png)";'), true);
});
