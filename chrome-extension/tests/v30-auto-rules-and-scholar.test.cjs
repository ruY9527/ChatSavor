'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath, extra) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = Object.assign({ console, URL, Date, Set }, extra || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V30-RULES-1 validates rules, rejects path traversal and dangerous keys', () => {
  const ctx = loadIntoSandbox('src/lib/auto-rules.js');
  const api = ctx.ChatSavorAutoRules;

  assert.equal(api.validateRule({ name: 'bad', then: { subDir: '../etc' } }).ok, false);
  assert.equal(api.validateRule({ name: 'bad', script: 'alert(1)' }).ok, false);
  assert.ok(api.listExampleRules().every(r => r.enabled === false), 'builtin example rules default disabled');
});

test('V30-RULES-2 matches by priority, merges addTags union and ORs redaction/audit', () => {
  const ctx = loadIntoSandbox('src/lib/auto-rules.js');
  const api = ctx.ChatSavorAutoRules;

  const rules = [
    api.validateRule({
      id: 'low', name: 'Low', priority: 10,
      when: { platform: ['deepseek'] },
      then: { presetId: 'default', subDir: 'General', addTags: ['ai', 'notes'], attachAudit: true }
    }).rule,
    api.validateRule({
      id: 'high', name: 'High', priority: 100,
      when: { platform: ['deepseek'], hasMath: true, keywords: ['推导'] },
      then: { presetId: 'academic', subDir: 'Papers', addTags: ['paper', 'ai'], forceRedaction: true }
    }).rule
  ];

  const matched = api.matchRules({
    platform: 'deepseek',
    markdown: '这是定理推导过程 $E=mc^2$'
  }, rules);
  assert.equal(matched.length, 2);
  assert.equal(matched[0].id, 'high');

  const actions = api.resolveActions(matched);
  assert.equal(actions.presetId, 'academic');
  assert.equal(actions.subDir, 'Papers');
  assert.equal(actions.forceRedaction, true);
  assert.equal(actions.attachAudit, true);
  assert.deepEqual(JSON.parse(JSON.stringify(actions.addTags)), ['paper', 'ai', 'notes']);

  const sim = api.simulateRules([
    { id: '1', title: '推导笔记', platform: 'deepseek', markdown: '推导 $x^2$' },
    { id: '2', title: '闲聊', platform: 'chatgpt', markdown: '你好' }
  ], rules);
  assert.equal(sim.hitCount, 1);
  assert.equal(sim.hits[0].id, '1');
});

test('V30-SCHOLAR-1 preflightMath detects unclosed delimiters and risky macros while skipping code', () => {
  const ctx = loadIntoSandbox('src/lib/scholar-tools.js');
  const scholar = ctx.ChatSavorScholar;

  const okRes = scholar.preflightMath('公式 $a+b=c$ 与\n```sh\necho $HOME\n```');
  assert.equal(okRes.ok, true);

  const badRes = scholar.preflightMath('未闭合 $x+y\n\\newcommand{\\foo}{bar}\n$$block');
  assert.equal(badRes.ok, false);
  assert.ok(badRes.errorCount >= 2);
  assert.ok(badRes.warnCount >= 1);
});

test('V30-SCHOLAR-2 exports valid RIS/CSL-JSON and cross-checks multi-model citations', () => {
  const ctx = loadIntoSandbox('src/lib/scholar-tools.js');
  const scholar = ctx.ChatSavorScholar;

  const cites = [{ title: 'Attention Is All You Need', url: 'https://arxiv.org/abs/1706.03762', year: '2017', platform: 'Claude' }];
  const ris = scholar.exportRis(cites);
  assert.match(ris, /^TY  - ELEC/m);
  assert.match(ris, /^ER  -/m);

  const csl = JSON.parse(scholar.exportCslJson(cites));
  assert.equal(csl[0].URL, 'https://arxiv.org/abs/1706.03762');

  const cross = scholar.crossCheckCitations([
    { platform: 'ChatGPT', markdown: '见 [Paper A](https://example.com/a) 和 [Paper B](https://example.com/b)' },
    { platform: 'Claude', markdown: '见 [Paper A](https://example.com/a/) 和 [Paper C](https://example.com/c)' }
  ]);
  assert.equal(cross.consensus.length, 1);
  assert.equal(cross.consensus[0].url, 'https://example.com/a');
  assert.equal(cross.isolated.length, 2);
});
