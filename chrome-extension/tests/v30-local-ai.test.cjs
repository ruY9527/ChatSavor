'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath, extra) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = Object.assign({ console, URL, setTimeout, clearTimeout, AbortController }, extra || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V30-AI-1 disabled mode makes zero requests and returns fallback', async () => {
  let called = 0;
  const ctx = loadIntoSandbox('src/lib/local-ai.js');
  const res = await ctx.ChatSavorLocalAI.suggestTitle('hello', { enabled: false }, {
    fetch: () => { called += 1; throw new Error('must not be called'); }
  });
  assert.equal(called, 0);
  assert.equal(res.ok, false);
  assert.equal(res.fallback, true);
  assert.equal(res.error, 'LOCAL_AI_DISABLED');
});

test('V30-AI-2 rejects non-loopback remote endpoints', async () => {
  const ctx = loadIntoSandbox('src/lib/local-ai.js');
  const ai = ctx.ChatSavorLocalAI;
  assert.equal(ai.isAllowedEndpoint('http://127.0.0.1:11434'), true);
  assert.equal(ai.isAllowedEndpoint('http://localhost:1234'), true);
  assert.equal(ai.isAllowedEndpoint('https://api.openai.com'), false);
  assert.equal(ai.isAllowedEndpoint('http://evil.example.com:11434'), false);

  const res = await ai.chatCompletion('hi', { enabled: true, provider: 'ollama', baseUrl: 'https://evil.example.com' });
  assert.equal(res.ok, false);
  assert.equal(res.error, 'ENDPOINT_NOT_LOCAL');
});

test('V30-AI-3 works with mock Ollama / OpenAI-compat and degrades gracefully on error', async () => {
  const ctx = loadIntoSandbox('src/lib/local-ai.js');
  const ai = ctx.ChatSavorLocalAI;

  const ollamaMock = async () => ({
    ok: true,
    json: async () => ({ message: { content: '「Redis 分布式锁实战。」' } })
  });
  const t = await ai.suggestTitle('关于分布式锁', { enabled: true, provider: 'ollama' }, { fetch: ollamaMock });
  assert.equal(t.ok, true);
  assert.equal(t.title, 'Redis 分布式锁实战');
  assert.equal(t.ai_generated, true);

  const compatMock = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '```json\n{"summary":"三句话摘要","tags":["redis","lock"]}\n```' } }]
    })
  });
  const s = await ai.summarizeAndTag('正文', { enabled: true, provider: 'openai-compat' }, { fetch: compatMock });
  assert.equal(s.ok, true);
  assert.equal(s.summary, '三句话摘要');
  assert.deepEqual(JSON.parse(JSON.stringify(s.tags)), ['redis', 'lock']);

  const failMock = async () => { throw new Error('ECONNREFUSED'); };
  const f = await ai.extractActionItems('正文', { enabled: true, provider: 'ollama' }, { fetch: failMock });
  assert.equal(f.ok, false);
  assert.equal(f.fallback, true);
});
