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

test('V23C-6 buildFilename sanitizes illegal characters and appends .md', () => {
  const { ctx } = createCtx('<!doctype html><html><body></body></html>', 'https://chatgpt.com/');
  const h = ctx.ChatSavorHandoff;
  assert.equal(h.buildFilename('HSI:MSI / 融合? 调研*', 'Grok'), 'HSI_MSI_融合_调研.md');
  assert.equal(h.buildFilename('report.md', 'Claude'), 'report.md');
  assert.equal(h.buildFilename('', 'DeepSeek'), 'DeepSeek-handoff.md');
  assert.ok(h.buildFilename('a'.repeat(120), 'Grok').length <= 67);
});

test('V23C-7 file-mode handoff picks doc input (skipping image/*), injects .md File, keeps textarea clean', async () => {
  const { ctx } = createCtx(
    '<!doctype html><html><body>' +
    '<input type="file" id="img-only" accept="image/png,image/jpeg" />' +
    '<input type="file" id="doc-input" accept=".md,.txt,text/markdown" />' +
    '<textarea id="prompt-textarea"></textarea>' +
    '</body></html>',
    'https://chatgpt.com/'
  );
  const doc = ctx.document;
  const imgInput = doc.getElementById('img-only');
  const docInput = doc.getElementById('doc-input');
  const textarea = doc.getElementById('prompt-textarea');
  assert.equal(ctx.ChatSavorHandoffReceiver.findDocumentFileInputEl(), docInput, 'must skip image-only input');

  let injectedFiles = null;
  let changeFired = 0;
  let inputFired = 0;
  docInput.addEventListener('change', () => { changeFired++; });
  docInput.addEventListener('input', () => { inputFired++; });
  Object.defineProperty(docInput, 'files', {
    configurable: true,
    set(v) { injectedFiles = v; },
    get() { return injectedFiles; },
  });
  ctx.DataTransfer = class {
    constructor() {
      const list = [];
      this.files = list;
      this.items = { add(f) { list.push(f); } };
    }
  };

  const md = '# Research Context\n\n$$\n\\mathcal{L} = \\frac{1}{N}\n$$\n';
  const res = await ctx.ChatSavorHandoffReceiver.applyHandoffPayload({
    targetPlatform: 'chatgpt',
    sourcePlatform: 'Grok',
    mode: 'file',
    filename: 'research:notes?.md',
    fileInstruction: '',
    promptText: md,
  }, { maxWaitMs: 200, stepMs: 20 });

  assert.equal(res.ok, true);
  assert.equal(res.mode, 'file');
  assert.equal(res.filename, 'research_notes.md');
  assert.equal(imgInput.files.length, 0, 'image-only input must remain untouched');
  assert.equal(injectedFiles.length, 1);
  assert.equal(injectedFiles[0].name, 'research_notes.md');
  assert.equal(injectedFiles[0].type, 'text/markdown;charset=utf-8');
  assert.equal(inputFired, 1);
  assert.equal(changeFired, 1);
  assert.equal(textarea.value, '', 'chat textarea stays clean so user can write their own prompt');

  const toast = doc.getElementById('cs-handoff-toast');
  assert.ok(toast);
  assert.ok(toast.querySelector('.cs-handoff-download-md'));
  assert.ok(toast.querySelector('.cs-handoff-fill-text'));
  assert.ok(toast.querySelector('.cs-handoff-copy-md'));

  // Clicking "改填文字" falls back cleanly to prefilling the textarea.
  toast.querySelector('.cs-handoff-fill-text').click();
  assert.equal(textarea.value, md);
});

test('V23C-8 file-mode handoff falls back safely when only image/* input exists', async () => {
  const { ctx } = createCtx(
    '<!doctype html><html><body><input type="file" accept="image/*" /><textarea id="chat"></textarea></body></html>',
    'https://grok.com/'
  );
  assert.equal(ctx.ChatSavorHandoffReceiver.findDocumentFileInputEl(), null);
  const res = await ctx.ChatSavorHandoffReceiver.applyHandoffPayload({
    targetPlatform: 'grok',
    sourcePlatform: 'Claude',
    mode: 'file',
    filename: 'notes.md',
    promptText: '# Hello',
  }, { maxWaitMs: 100, stepMs: 25, autoDownload: false });

  assert.equal(res.ok, false);
  assert.equal(res.mode, 'file-fallback');
  assert.equal(res.filename, 'notes.md');
  assert.ok(ctx.document.getElementById('cs-handoff-toast'));
});

test('V23C-9 handoff targetHosts alias matching and top-frame guard for Tongyi/Qianwen', async () => {
  // 1) background.js includes targetHosts alias matching so www.qianwen.com -> tongyi.aliyun.com consumes token
  const bgSrc = fs.readFileSync(path.join(EXT_ROOT, 'src/background.js'), 'utf8');
  assert.ok(bgSrc.includes('targetHosts: aliasHosts'), 'background stores targetHosts aliases');
  assert.ok(bgSrc.includes('allowedHosts.some'), 'background matches reqHost against all alias hosts');

  // 2) handoff-builder forwards targetHosts
  const hbSrc = fs.readFileSync(path.join(EXT_ROOT, 'src/lib/handoff-builder.js'), 'utf8');
  assert.ok(hbSrc.includes('targetHosts: Array.isArray(target.hosts)'), 'builder forwards target.hosts');

  // 3) subframe never calls CHATSAVOR_CONSUME_HANDOFF (prevents iframe token theft)
  let consumeCalled = 0;
  const fakeWin = { top: {} };
  const fakeCtx = vm.createContext({
    window: fakeWin,
    globalThis: null,
    location: { hostname: 'www.qianwen.com', href: 'https://www.qianwen.com/' },
    document: { readyState: 'complete', querySelectorAll: () => [], addEventListener() {} },
    chrome: {
      runtime: {
        id: 'test-ext',
        lastError: null,
        sendMessage(msg, cb) {
          if (msg && msg.type === 'CHATSAVOR_CONSUME_HANDOFF') consumeCalled++;
          if (cb) cb({ ok: false, payload: null });
        },
      },
    },
    console,
    setTimeout,
    clearTimeout,
  });
  fakeCtx.globalThis = fakeCtx;
  loadScript(fakeCtx, 'src/content/handoff-receiver.js');
  const res = await fakeCtx.ChatSavorHandoffReceiver.checkPendingHandoff();
  assert.equal(res, null);
  assert.equal(consumeCalled, 0, 'subframe must never consume the one-shot handoff token');
});
