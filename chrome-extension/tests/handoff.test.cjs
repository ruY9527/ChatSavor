const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const EXT_ROOT = path.resolve(__dirname, '..');

function loadScript(ctx, relPath) {
  const full = path.join(EXT_ROOT, relPath);
  const code = fs.readFileSync(full, 'utf8');
  vm.runInContext(code, ctx, { filename: relPath });
}

function createCtx(html = '<!doctype html><html><body></body></html>', url = 'https://chatgpt.com/') {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });
  const ctx = vm.createContext(dom.window);
  ctx.globalThis = dom.window;
  ctx.console = console;
  ctx.setTimeout = setTimeout;
  ctx.clearTimeout = clearTimeout;
  loadScript(ctx, 'src/lib/redactor.js');
  loadScript(ctx, 'src/lib/handoff-builder.js');
  loadScript(ctx, 'src/content/handoff-receiver.js');
  return { ctx, dom };
}

test('V23C-1 handoff lists 14 target platforms with selectors', () => {
  const { ctx } = createCtx();
  const targets = ctx.ChatSavorHandoff.listTargets();
  assert.equal(targets.length, 14);
  const ids = targets.map((t) => t.id);
  for (const id of ['chatgpt', 'claude', 'deepseek', 'gemini', 'kimi', 'doubao', 'perplexity', 'grok', 'qwen', 'tongyi', 'chatglm', 'yuanbao', 'metaso', 'yiyan']) {
    assert.ok(ids.includes(id), `Missing target ${id}`);
  }
});

test('V23C-2 handoff supports recent-n, selected, highlights, all strategies', () => {
  const { ctx } = createCtx();
  const payload = {
    sourcePlatform: 'ChatGPT',
    title: '架构讨论',
    turns: [
      { question: 'Q1', answer: 'A1', selected: false },
      { question: 'Q2', answer: 'A2', selected: true },
      { question: 'Q3', answer: 'A3', selected: false },
      { question: 'Q4', answer: 'A4', selected: true },
      { question: 'Q5', answer: 'A5', selected: false },
    ],
    highlights: [{ quote: '重点金句', note: '值得保留', question: 'Q2' }],
  };

  const recent = ctx.ChatSavorHandoff.buildPrompt(payload, { strategy: 'recent-n', recentN: 2 });
  assert.equal(recent.turnCount, 2);
  assert.ok(!recent.text.includes('Q1'));
  assert.ok(recent.text.includes('Q4') && recent.text.includes('Q5'));
  assert.ok(recent.estimatedTokens > 0);

  const selected = ctx.ChatSavorHandoff.buildPrompt(payload, { strategy: 'selected' });
  assert.equal(selected.turnCount, 2);
  assert.ok(selected.text.includes('Q2') && selected.text.includes('Q4'));
  assert.ok(!selected.text.includes('Q5'));

  const hl = ctx.ChatSavorHandoff.buildPrompt(payload, { strategy: 'highlights' });
  assert.equal(hl.turnCount, 1);
  assert.ok(hl.text.includes('重点金句'));
  assert.ok(hl.text.includes('值得保留'));

  const all = ctx.ChatSavorHandoff.buildPrompt(payload, { strategy: 'all', lang: 'en' });
  assert.equal(all.turnCount, 5);
  assert.ok(all.text.includes('### Context Handoff'));
});

test('V23C-3 handoff redacts sensitive values before leaving page', () => {
  const { ctx } = createCtx();
  const built = ctx.ChatSavorHandoff.buildPrompt({
    sourcePlatform: 'DeepSeek',
    title: '密钥调试',
    turns: [{ question: '帮我看下', answer: '请联系 test@example.com，key 是 sk-1234567890abcdef1234567890abcdef' }],
  }, { strategy: 'all', redact: true });

  assert.ok(!built.text.includes('test@example.com'));
  assert.ok(!built.text.includes('sk-1234567890abcdef1234567890abcdef'));
});

test('V23C-4 handoff receiver safely prefills textarea and contenteditable without submitting', async () => {
  let submitted = false;
  const { ctx, dom } = createCtx(
    '<!doctype html><html><body><form id="f"><textarea id="chat-input"></textarea><button type="submit">Send</button></form></body></html>',
    'https://chat.deepseek.com/'
  );
  dom.window.document.getElementById('f').addEventListener('submit', () => { submitted = true; });
  let inputEvents = 0;
  dom.window.document.getElementById('chat-input').addEventListener('input', () => { inputEvents++; });

  const res = await ctx.ChatSavorHandoffReceiver.applyHandoffPayload({
    targetPlatform: 'deepseek',
    sourcePlatform: 'ChatGPT',
    turnCount: 3,
    promptText: '接力上下文内容',
  }, { maxWaitMs: 200, stepMs: 20 });

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'prefill');
  assert.equal(dom.window.document.getElementById('chat-input').value, '接力上下文内容');
  assert.ok(inputEvents >= 1);
  assert.equal(submitted, false);
  assert.ok(dom.window.document.getElementById('cs-handoff-toast'));

  // Contenteditable test
  const ce = createCtx(
    '<!doctype html><html><body><div class="ProseMirror" contenteditable="true"></div></body></html>',
    'https://claude.ai/new'
  );
  const ceRes = await ce.ctx.ChatSavorHandoffReceiver.applyHandoffPayload({
    targetPlatform: 'claude',
    sourcePlatform: 'Gemini',
    turnCount: 1,
    promptText: 'Hello Claude',
  }, { maxWaitMs: 200, stepMs: 20 });
  assert.equal(ceRes.ok, true);
  assert.equal(ce.dom.window.document.querySelector('.ProseMirror').textContent, 'Hello Claude');
});

test('V23C-5 handoff receiver falls back to clipboard when no input exists', async () => {
  const { ctx } = createCtx('<!doctype html><html><body><div>No input here</div></body></html>', 'https://grok.com/');
  let copiedText = '';
  Object.defineProperty(ctx.navigator, 'clipboard', {
    value: {
      writeText: async (t) => { copiedText = t; },
    },
    configurable: true,
  });

  const res = await ctx.ChatSavorHandoffReceiver.applyHandoffPayload({
    targetPlatform: 'grok',
    sourcePlatform: 'ChatGPT',
    turnCount: 2,
    promptText: 'Fallback context',
  }, { maxWaitMs: 120, stepMs: 30 });

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'clipboard');
  assert.equal(copiedText, 'Fallback context');
});
