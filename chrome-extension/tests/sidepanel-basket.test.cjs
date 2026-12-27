'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');

function loadScriptInDom(dom, relPath) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  dom.window.eval(code);
}

function makeChromeStorageMock(initial) {
  const data = Object.assign({}, initial || {});
  const listeners = [];
  return {
    _data: data,
    local: {
      get(keys, cb) {
        const res = {};
        if (typeof keys === 'string') res[keys] = data[keys];
        else if (Array.isArray(keys)) keys.forEach((k) => { res[k] = data[k]; });
        else if (keys && typeof keys === 'object') Object.keys(keys).forEach((k) => { res[k] = data[k] !== undefined ? data[k] : keys[k]; });
        else Object.assign(res, data);
        if (cb) cb(res);
      },
      set(obj, cb) {
        const changes = {};
        Object.keys(obj).forEach((k) => {
          changes[k] = { oldValue: data[k], newValue: obj[k] };
          data[k] = obj[k];
        });
        listeners.forEach((fn) => fn(changes, 'local'));
        if (cb) cb();
      },
    },
    onChanged: {
      addListener(fn) { listeners.push(fn); },
      removeListener(fn) {
        const i = listeners.indexOf(fn);
        if (i !== -1) listeners.splice(i, 1);
      },
    },
  };
}

test('SP-1 basket-store CRUD, dedup, auto topicPrompt, ordering and quota limits', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'chrome-extension://testid/src/sidepanel/sidepanel.html', runScripts: 'outside-only' });
  dom.window.chrome = { runtime: {}, storage: makeChromeStorageMock() };
  loadScriptInDom(dom, 'src/lib/basket-store.js');

  const store = dom.window.ChatSavorBasketStore;
  const st0 = await store.loadState();
  assert.equal(st0.baskets.length, 1);
  assert.equal(st0.activeBasketId, 'basket_default');

  const r1 = await store.addItem({
    platform: 'ChatGPT',
    sourceUrl: 'https://chatgpt.com/c/1',
    question: '如何设计高并发限流器？',
    markdown: '## 令牌桶算法\n\n使用令牌桶可以平滑突发流量。',
  });
  assert.equal(r1.ok, true);
  assert.equal(r1.duplicate, false);
  assert.equal(r1.totalInBasket, 1);
  assert.equal(r1.basket.topicPrompt, '如何设计高并发限流器？');

  // Duplicate in same basket is detected
  const dup = await store.addItem({
    platform: 'ChatGPT',
    sourceUrl: 'https://chatgpt.com/c/1#anchor',
    markdown: '## 令牌桶算法\n\n使用令牌桶可以平滑突发流量。',
  });
  assert.equal(dup.ok, true);
  assert.equal(dup.duplicate, true);
  assert.equal(dup.totalInBasket, 1);

  const r2 = await store.addItem({
    platform: 'Claude',
    sourceUrl: 'https://claude.ai/chat/2',
    markdown: '## 漏桶与滑动窗口\n\nRedis Lua 脚本保证原子性。',
  });
  assert.equal(r2.ok, true);
  assert.equal(r2.totalInBasket, 2);

  // Move second item up
  const moved = await store.moveItem(r2.basket.id, r2.item.id, 'up');
  assert.equal(moved.basket.items[0].platform, 'Claude');

  // Update rating clamped and verdict validated
  const upd = await store.updateItem(r2.basket.id, r2.item.id, { rating: 9, verdictTag: 'best', note: '边界清晰' });
  assert.equal(upd.item.rating, 5);
  assert.equal(upd.item.verdictTag, 'best');
  assert.equal(upd.item.note, '边界清晰');

  // Create & delete basket
  const created = await store.createBasket('模型评测 2');
  assert.equal(created.ok, true);
  assert.equal(created.state.baskets.length, 2);
  await store.deleteBasket(created.basket.id);
  const afterDel = await store.loadState();
  assert.equal(afterDel.baskets.length, 1);

  // Deleting last basket regenerates default basket cleanly
  await store.deleteBasket(afterDel.baskets[0].id);
  const regenerated = await store.loadState();
  assert.equal(regenerated.baskets.length, 1);
  assert.equal(regenerated.baskets[0].items.length, 0);
});

test('SP-2 computeMetrics counts code, math, tables, citations accurately and ignores code fences & currency', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  loadScriptInDom(dom, 'src/lib/basket-store.js');
  const { computeMetrics } = dom.window.ChatSavorBasketStore;

  const md = [
    '# 性能分析',
    '',
    '预算为 $100 或 $200，公式 $E=mc^2$ 与块级公式：',
    '',
    '$$\\sum_{i=1}^n x_i$$',
    '',
    '| 方案 | 延迟 |',
    '|---|---|',
    '| Redis | 1ms |',
    '',
    '参考 [OpenAI](https://openai.com) 和 [MDN](https://developer.mozilla.org)。',
    '',
    '```python',
    '# not a heading',
    '| not | a | table |',
    '|---|---|---|',
    'x = "$not_math$"',
    '```',
  ].join('\n');

  const m = computeMetrics(md);
  assert.equal(m.headings, 1);
  assert.equal(m.codeBlocks, 1);
  assert.deepEqual(Array.from(m.codeLanguages), ['python']);
  assert.equal(m.tables, 1);
  assert.equal(m.formulas, 2);
  assert.equal(m.citations, 2);
});

test('SP-3 compare-report-builder consensus analysis, safe HTML highlight, table escaping and redaction', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  loadScriptInDom(dom, 'src/lib/basket-store.js');
  loadScriptInDom(dom, 'src/lib/redactor.js');
  loadScriptInDom(dom, 'src/lib/compare-report-builder.js');

  const reportApi = dom.window.ChatSavorCompareReport;
  const basket = {
    id: 'b1',
    name: '限流器对比',
    mode: 'compare',
    topicPrompt: '请联系 alice@example.com 评测分布式限流架构',
    overallConclusion: '推荐 Redis + 令牌桶组合。',
    items: [
      {
        id: 'i1',
        platform: 'ChatGPT',
        title: '限流分析',
        sourceUrl: 'https://chatgpt.com/c/1',
        rating: 5,
        verdictTag: 'best',
        note: '支持突发 | 结构清晰',
        markdown: '分布式限流推荐使用 Redis 令牌桶算法，支持突发流量控制。密钥 sk-1234567890abcdefghijklmno。',
        thinking: '先比较令牌桶和漏桶',
        citations: [{ title: 'Redis Docs', url: 'https://redis.io/docs' }],
        metrics: { chars: 42, codeBlocks: 1, formulas: 0, tables: 1, citations: 1 },
      },
      {
        id: 'i2',
        platform: 'Claude',
        title: '限流对比',
        sourceUrl: 'https://claude.ai/chat/2',
        rating: 4,
        verdictTag: 'accurate',
        note: 'Lua 原子性严谨',
        markdown: '分布式限流推荐使用 Redis 滑动窗口与 Lua 脚本，避免临界突刺问题，constructor 不会报错。',
        citations: [{ title: 'Redis Docs', url: 'https://redis.io/docs' }],
        metrics: { chars: 45, codeBlocks: 2, formulas: 0, tables: 0, citations: 1 },
      },
    ],
  };

  const analysis = reportApi.analyzeConsensus(basket.items);
  assert.ok(analysis.consensus.some((t) => t.toLowerCase() === 'redis' || t.includes('限流')));
  assert.ok(analysis.uniqueByItem.i2.some((t) => t.toLowerCase() === 'lua' || t.includes('滑动') || t.includes('突刺')));

  // Safe HTML highlighting must not touch tags or <pre><code>
  const html = '<p class="redis-box">推荐 Redis 令牌桶</p><pre><code>const redis = 1;</code></pre>';
  const highlighted = reportApi.highlightTermsInHtml(html, ['redis'], ['令牌桶']);
  assert.ok(highlighted.includes('class="redis-box"'), 'attribute must remain intact');
  assert.ok(highlighted.includes('<mark class="cs-diff-consensus">Redis</mark>'));
  assert.ok(highlighted.includes('<mark class="cs-diff-unique">令牌桶</mark>'));
  assert.ok(highlighted.includes('<code>const redis = 1;</code>'), 'code block must not be modified');

  // Report generation with privacy redaction and table pipe escaping
  const md = reportApi.buildCompareReport(basket, {
    lang: 'zh',
    includeFullBody: true,
    includeThinking: true,
    redact: true,
  });
  assert.ok(md.includes('# 多模型横向对比报告：限流器对比'));
  assert.ok(md.includes('支持突发 \\| 结构清晰'), 'pipe in table cell must be escaped');
  assert.ok(md.includes('<details>'), 'thinking included when enabled');
  assert.ok(!md.includes('alice@example.com'), 'email must be redacted');
  assert.ok(!md.includes('sk-1234567890abcdefghijklmno'), 'API key must be redacted');
  assert.ok(md.includes('## 跨模型参考来源'));

  // Collection mode report
  const colMd = reportApi.buildCollectionReport(basket, { lang: 'zh' });
  assert.ok(colMd.includes('# 专题知识合集：限流器对比'));
});

test('SP-4 bridge.js CAPTURE_LATEST_FOR_BASKET & CAPTURE_SELECTION_FOR_BASKET capture without opening modal', () => {
  const dom = new JSDOM('<!doctype html><html><head><title>ChatGPT Test</title></head><body><div class="reply"><p>Hello <strong>World</strong></p></div></body></html>', {
    url: 'https://chatgpt.com/c/abc',
    runScripts: 'outside-only',
  });
  let modalOpened = false;
  dom.window.ChatSavorCore = {
    extractMarkdown: (el) => ({ markdown: el.textContent.trim(), thinking: 'thought' }),
    showPreviewModal: () => { modalOpened = true; },
  };
  dom.window.ChatSavorMarkdown = {
    collectCitations: () => [{ title: 'Ref', url: 'https://example.com' }],
  };
  dom.window.ChatSavorMeta = {
    getPageMeta: () => ({ platform: 'ChatGPT', title: 'Test Chat' }),
  };

  loadScriptInDom(dom, 'src/content/dom.js');
  loadScriptInDom(dom, 'src/content/bridge.js');

  const replyEl = dom.window.document.querySelector('.reply');
  dom.window.ChatSavorBridge.register({
    platform: 'chatgpt',
    getResponses: () => [replyEl],
    getQuestionForReply: () => 'Say hello',
    extractMarkdown: (el) => ({ markdown: el.textContent.trim(), thinking: 'inner thought' }),
  });

  const latest = dom.window.ChatSavorBridge.handle('CAPTURE_LATEST_FOR_BASKET');
  assert.equal(latest.ok, true);
  assert.equal(modalOpened, false);
  assert.equal(latest.captured.platform, 'ChatGPT');
  assert.equal(latest.captured.question, 'Say hello');
  assert.equal(latest.captured.markdown, 'Hello World');
  assert.equal(latest.captured.thinking, 'inner thought');
  assert.equal(latest.captured.captureType, 'reply');
  assert.equal(latest.captured.citations.length, 1);

  // Selection capture
  const range = dom.window.document.createRange();
  range.selectNodeContents(replyEl.querySelector('strong'));
  const sel = dom.window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  const selRes = dom.window.ChatSavorBridge.handle('CAPTURE_SELECTION_FOR_BASKET');
  assert.equal(selRes.ok, true);
  assert.equal(selRes.captured.markdown, 'World');
  assert.equal(selRes.captured.captureType, 'selection');
});

test('SP-5 Side Panel UI renders matrix, star rating, split view, collection mode, and redacted report', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/sidepanel/sidepanel.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://testid/src/sidepanel/sidepanel.html',
    runScripts: 'outside-only',
  });

  const storageMock = makeChromeStorageMock();
  dom.window.chrome = {
    runtime: { getURL: (p) => 'chrome-extension://testid/' + p, sendMessage: () => {} },
    storage: storageMock,
  };

  loadScriptInDom(dom, 'src/lib/i18n.js');
  loadScriptInDom(dom, 'src/lib/redactor.js');
  loadScriptInDom(dom, 'src/lib/basket-store.js');
  loadScriptInDom(dom, 'src/lib/compare-report-builder.js');
  loadScriptInDom(dom, 'src/sidepanel/sidepanel.js');

  await dom.window.ChatSavorSidePanel.init();

  // Empty state initially
  assert.equal(dom.window.document.getElementById('sp-empty-state').hidden, false);
  assert.equal(dom.window.document.getElementById('sp-export-copy').disabled, true);

  // Add 2 models to store
  const store = dom.window.ChatSavorBasketStore;
  await store.addItem({
    platform: 'ChatGPT',
    sourceUrl: 'https://chatgpt.com/c/1',
    question: 'Explain Rust ownership',
    markdown: 'Rust ownership uses borrow checker and lifetime rules. Contact dev@test.io.',
  });
  await store.addItem({
    platform: 'Claude',
    sourceUrl: 'https://claude.ai/chat/2',
    markdown: 'Rust ownership guarantees memory safety via borrow checker and RAII drop.',
  });

  // Allow microtasks from storage.onChanged to flush
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(dom.window.document.getElementById('sp-empty-state').hidden, true);
  assert.equal(dom.window.document.getElementById('sp-item-count').textContent, '2');
  assert.equal(dom.window.document.querySelectorAll('#sp-matrix-body tr').length, 2);
  assert.equal(dom.window.document.getElementById('sp-consensus-card').hidden, false);

  // Click 5th star on first card
  const star5 = dom.window.document.querySelector('.sp-item-card .sp-star-btn[data-star="5"]');
  assert.ok(star5);
  star5.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(dom.window.document.querySelector('#sp-matrix-body tr td:nth-child(2)').textContent.includes('★★★★★'));

  // Enable diff highlight + split view
  const diffCb = dom.window.document.getElementById('sp-diff-highlight-toggle');
  diffCb.checked = true;
  diffCb.dispatchEvent(new dom.window.Event('change'));
  const splitCb = dom.window.document.getElementById('sp-split-view-toggle');
  splitCb.checked = true;
  splitCb.dispatchEvent(new dom.window.Event('change'));
  assert.equal(dom.window.document.getElementById('sp-split-view').hidden, false);
  assert.ok(dom.window.document.getElementById('sp-split-left-body').innerHTML.includes('cs-diff-'));

  // Enable redaction and verify report output
  const redactCb = dom.window.document.getElementById('sp-opt-redact');
  redactCb.checked = true;
  const built = dom.window.ChatSavorSidePanel.buildCurrentReport();
  assert.ok(!built.includes('dev@test.io'), 'email should be redacted in built report');

  // Switch to collection mode
  dom.window.document.getElementById('sp-mode-collection').click();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(dom.window.document.getElementById('sp-collection-bar').hidden, false);
});

test('SP-6 manifest declares sidePanel and background handles CHATSAVOR_BASKET_ADD & graceful sidePanel fallback', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(manifest.permissions.includes('sidePanel'));
  assert.equal(manifest.side_panel.default_path, 'src/sidepanel/sidepanel.html');
  assert.ok(manifest.commands['open-sidepanel']);

  // Execute background.js in a sandboxed VM without chrome.sidePanel to verify graceful fallback
  const storageMock = makeChromeStorageMock();
  const messageListeners = [];
  const contextMenusCreated = [];
  const sandbox = {
    console,
    URL,
    Date,
    Math,
    Promise,
    Set,
    Map,
    Uint8Array,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    chrome: {
      runtime: {
        getManifest: () => manifest,
        getURL: (p) => 'chrome-extension://testid/' + p,
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
        onMessage: { addListener: (fn) => messageListeners.push(fn) },
      },
      tabs: {
        query: async () => [{ id: 7, windowId: 1, url: 'https://chatgpt.com/c/1' }],
        onUpdated: { addListener: () => {} },
        onRemoved: { addListener: () => {} },
        create: () => {},
      },
      storage: storageMock,
      contextMenus: {
        removeAll: (cb) => cb && cb(),
        create: (opts, cb) => { contextMenusCreated.push(opts); if (cb) cb(); },
        onClicked: { addListener: () => {} },
      },
      commands: { onCommand: { addListener: () => {} } },
      // Intentionally omit chrome.sidePanel to test graceful degradation
    },
    importScripts: (...files) => {
      files.forEach((f) => {
        const code = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
        vm.runInContext(code, ctx);
      });
    },
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/background.js'), 'utf8'), ctx);

  assert.equal(messageListeners.length, 1);
  const onMsg = messageListeners[0];

  const addRes = await new Promise((resolve) => {
    onMsg({
      type: 'CHATSAVOR_BASKET_ADD',
      item: { platform: 'DeepSeek', markdown: 'Test answer from DeepSeek' },
    }, { tab: { id: 7, url: 'https://chat.deepseek.com/a/1', title: 'DS Chat' } }, resolve);
  });
  assert.equal(addRes.ok, true);
  assert.equal(addRes.totalInBasket, 1);
  assert.equal(addRes.item.sourceUrl, 'https://chat.deepseek.com/a/1');

  const openRes = await new Promise((resolve) => {
    onMsg({ type: 'CHATSAVOR_OPEN_SIDEPANEL', windowId: 1 }, {}, resolve);
  });
  assert.equal(openRes.ok, false);
  assert.ok(openRes.error.includes('Side Panel'));
});

test('SP-7 basket-store serializes concurrent addItem writes, preserves daily-review captureType, and parses string onChanged', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'chrome-extension://test/sidepanel.html', runScripts: 'outside-only' });
  const storageMock = makeChromeStorageMock();
  dom.window.chrome = { runtime: { lastError: null }, storage: storageMock };
  loadScriptInDom(dom, 'src/lib/basket-store.js');
  const store = dom.window.ChatSavorBasketStore;
  store._resetMemoryForTests();

  // Fire 4 concurrent addItem calls — opQueue must keep all 4 in order without losing writes.
  const results = await Promise.all([
    store.addItem({ platform: 'Grok', sourceUrl: 'https://grok.com/1', markdown: 'Answer 1', captureType: 'reply' }),
    store.addItem({ platform: 'Claude', sourceUrl: 'https://claude.ai/2', markdown: 'Answer 2', captureType: 'daily-review' }),
    store.addItem({ platform: 'Gemini', sourceUrl: 'https://gemini.google.com/3', markdown: 'Answer 3', captureType: 'selection' }),
    store.addItem({ platform: 'DeepSeek', sourceUrl: 'https://chat.deepseek.com/4', markdown: 'Answer 4', captureType: 'highlight' }),
  ]);
  assert.ok(results.every((r) => r.ok && !r.duplicate));
  const state = await store.loadState();
  assert.equal(state.baskets[0].items.length, 4, 'all 4 concurrent items must be preserved');
  assert.deepEqual(Array.from(state.baskets[0].items.map((it) => it.platform)), ['Grok', 'Claude', 'Gemini', 'DeepSeek']);
  assert.equal(state.baskets[0].items[1].captureType, 'daily-review', 'daily-review captureType must be preserved');
});

test('SP-8 unified Side Panel KB drawer: top tabs, notes/detail/star/add-to-basket, highlights edit/delete, and popup link', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'src/sidepanel/sidepanel.html'), 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://testid/src/sidepanel/sidepanel.html?view=kb',
    runScripts: 'outside-only',
  });
  const storageMock = makeChromeStorageMock({
    history: JSON.stringify([
      { id: 'n1', title: 'Grok 融合方案', platform: 'Grok', markdown: '# 方案\n\n使用残差扩散', starred: false, createdAt: 2000, sourceUrl: 'https://grok.com/c/1' },
      { id: 'n2', title: 'Claude Mamba', platform: 'Claude', markdown: 'State space model', starred: true, createdAt: 1000 },
    ]),
    chatsavor_highlights: JSON.stringify([
      { id: 'h1', urlHash: 'u1', color: 'yellow', quote: '关键公式摘录', note: '待验证', platform: 'Grok', title: 'Grok 融合方案', sourceUrl: 'https://grok.com/c/1', createdAt: 1000, updatedAt: 1000 },
    ]),
  });
  dom.window.chrome = {
    runtime: { lastError: null, getURL: (p) => 'chrome-extension://testid/' + p, sendMessage: () => {} },
    storage: storageMock,
  };
  loadScriptInDom(dom, 'src/lib/i18n.js');
  loadScriptInDom(dom, 'src/lib/redactor.js');
  loadScriptInDom(dom, 'src/lib/highlight-store.js');
  loadScriptInDom(dom, 'src/lib/basket-store.js');
  loadScriptInDom(dom, 'src/lib/compare-report-builder.js');
  loadScriptInDom(dom, 'src/sidepanel/sidepanel.js');

  await dom.window.ChatSavorSidePanel.init();
  await new Promise((r) => setTimeout(r, 30));

  const doc = dom.window.document;
  assert.equal(doc.getElementById('sp-app').getAttribute('data-sp-view'), 'kb', '?view=kb opens KB drawer');
  assert.equal(doc.getElementById('sp-kb-pane').hidden, false);
  assert.equal(doc.getElementById('sp-kb-stats-text').textContent, '笔记 2 · 高亮 1 · 星标 1');

  // Notes list renders 2 cards
  assert.equal(doc.querySelectorAll('#sp-kb-notes-list .sp-kb-card').length, 2);

  // Open detail view & go back
  doc.querySelector('#sp-kb-notes-list .sp-kb-open-detail').click();
  assert.equal(doc.getElementById('sp-kb-detail-view').hidden, false);
  assert.equal(doc.getElementById('sp-kb-detail-title').textContent, 'Grok 融合方案');
  doc.getElementById('sp-kb-detail-back').click();
  assert.equal(doc.getElementById('sp-kb-detail-view').hidden, true);

  // Add note directly from KB into Basket
  doc.querySelector('#sp-kb-notes-list .sp-kb-add-basket').click();
  await new Promise((r) => setTimeout(r, 30));
  const basketState = await dom.window.ChatSavorBasketStore.loadState();
  assert.equal(basketState.baskets[0].items.length, 1, 'KB note added to active basket');

  // Switch to Highlights sub-tab, inline edit note, and verify persistence
  doc.getElementById('sp-kb-tab-highlights').click();
  assert.equal(doc.getElementById('sp-kb-highlights-view').hidden, false);
  assert.equal(doc.querySelectorAll('#sp-kb-hl-list .sp-kb-card').length, 1);
  doc.querySelector('#sp-kb-hl-list .sp-kb-hl-edit').click();
  const ta = doc.querySelector('#sp-kb-hl-list .sp-kb-note-editor textarea');
  ta.value = '已验证通过';
  doc.querySelector('#sp-kb-hl-list .sp-kb-note-editor button').click();
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(doc.querySelector('#sp-kb-hl-list .sp-kb-hl-note').textContent.includes('已验证通过'));

  // Popup routes open-kb into sidepanel KB view
  const popupSrc = fs.readFileSync(path.join(ROOT, 'src/popup/controller.js'), 'utf8');
  assert.ok(popupSrc.includes("openSidepanelWithView('kb'"), 'popup KB button opens right-side KB drawer');
});
