'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const flush = () => new Promise(resolve => setTimeout(resolve, 20));

function storageMock(initial = {}) {
  const data = Object.assign({}, initial);
  const listeners = [];
  return {
    data,
    local: {
      get(keys, callback) {
        const out = {};
        if (typeof keys === 'string') out[keys] = data[keys];
        else if (Array.isArray(keys)) keys.forEach(key => { out[key] = data[key]; });
        else if (keys && typeof keys === 'object') Object.keys(keys).forEach(key => { out[key] = data[key] === undefined ? keys[key] : data[key]; });
        else Object.assign(out, data);
        callback(out);
      },
      set(values, callback) {
        const changes = {};
        Object.keys(values).forEach(key => {
          changes[key] = { oldValue: data[key], newValue: values[key] };
          data[key] = values[key];
        });
        listeners.forEach(fn => fn(changes, 'local'));
        if (callback) callback();
      },
      remove(keys, callback) { (Array.isArray(keys) ? keys : [keys]).forEach(key => delete data[key]); if (callback) callback(); },
    },
    onChanged: { addListener(fn) { listeners.push(fn); }, removeListener() {} },
  };
}

function installClipboard(window) {
  const writes = [];
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText(text) { writes.push(String(text)); return Promise.resolve(); } },
  });
  return writes;
}

function installDownloads(window) {
  const downloads = [];
  window.URL.createObjectURL = blob => {
    const url = 'blob:v27-' + (downloads.length + 1);
    downloads.push({ blob, url, filename: '' });
    return url;
  };
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () {
    const item = downloads.find(entry => entry.url === this.href);
    if (item) item.filename = this.download;
  };
  return downloads;
}

function blobText(window, blob) {
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsText(blob);
  });
}

function blobBytes(window, blob) {
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}

function zipEntries(bytes) {
  const files = {};
  for (let offset = 0; offset + 30 < bytes.length && bytes.readUInt32LE(offset) === 0x04034b50;) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files[name] = bytes.subarray(start, start + size).toString('utf8');
    offset = start + size;
  }
  return files;
}

function contentPage(t, options = {}) {
  const dom = new JSDOM('<!doctype html><html><head><title>V27 - ChatGPT</title></head><body><main>' + (options.html || '') + '</main></body></html>', {
    url: 'https://chatgpt.com/c/v27', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const window = dom.window;
  window.TextEncoder = TextEncoder;
  window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 300, height: 30 }] : []; };
  t.after(() => window.close());
  const storage = storageMock({ prefs: JSON.stringify(Object.assign({ historyEnabled: false }, options.prefs || {})) });
  const injections = [];
  window.chrome = {
    storage,
    runtime: {
      lastError: null,
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message, callback) {
        if (message && message.type === 'CHATSAVOR_INJECT_MODULES') {
          injections.push(message.files.slice());
          if (options.injectFailure) {
            if (callback) callback({ ok: false, error: 'PAGE_PERMISSION_DENIED' });
            return;
          }
          message.files.forEach(file => window.eval(read(file)));
          if (callback) callback({ ok: true, injected: message.files });
          return;
        }
        if (callback) callback({ ok: true });
      },
    },
  };
  for (const script of manifest.content_scripts[0].js) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    window.eval(read(script));
  }
  const clipboard = installClipboard(window);
  const downloads = installDownloads(window);
  return { window, document: window.document, core: window.ChatSavorCore, clipboard, downloads, injections, storage };
}

function openModal(page, markdown, options) {
  page.core.showPreviewModal(markdown, options);
  const host = page.document.querySelector('.ai-saver-modal-host');
  assert.ok(host, 'workbench should mount');
  return host.shadowRoot;
}

function multiQaAdapter(page) {
  const adapter = {
    platform: 'chatgpt',
    getTurns() { return [...page.document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...page.document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md || element.textContent.trim(), thinking: '' }; },
  };
  page.window.ChatSavorBridge.register(adapter);
  return adapter;
}

test('V27-UI-1 Zhihu/Juejin/CSDN clicks lazy-load, copy exact Markdown and honor redaction', async t => {
  const page = contentPage(t, { prefs: { redaction: true } });
  const shadow = openModal(page, '# Title\n\nContact alice@example.com [docs](https://example.com/docs).', { question: '问题' });
  const select = shadow.querySelector('.social-platform-select');
  const button = shadow.querySelector('.social-export-btn');
  assert.ok(select && button);
  assert.equal(page.window.ChatSavorSocial, undefined);

  for (const target of ['zhihu', 'juejin', 'csdn']) {
    select.value = target;
    button.click();
    await flush();
  }
  assert.equal(page.injections.length, 1, 'social formatter is injected only once');
  assert.equal(page.clipboard.length, 3);
  assert.match(page.clipboard[0], /^## Title/);
  assert.match(page.clipboard[0], /docs\[1\]/);
  assert.match(page.clipboard[1], /^# Title/);
  assert.match(page.clipboard[2], /^## Title/);
  page.clipboard.forEach(text => assert.doesNotMatch(text, /alice@example\.com/));
  assert.equal(button.textContent, '✓ 已复制');
});

test('V27-UI-2 X Thread preview exposes total, weight badges, overweight code and single/all copy', async t => {
  const page = contentPage(t);
  const markdown = '第一段用于拆条。\n\n```js\n' + 'const value = "' + 'x'.repeat(360) + '";\n```';
  const shadow = openModal(page, markdown);
  shadow.querySelector('.social-platform-select').value = 'x';
  shadow.querySelector('.social-export-btn').click();
  await flush();
  const panel = shadow.querySelector('.cs-thread-preview');
  assert.equal(panel.hidden, false);
  assert.match(panel.querySelector('.cs-thread-head strong').textContent, /共 \d+ 条/);
  const items = [...panel.querySelectorAll('.cs-thread-item')];
  assert.ok(items.length >= 2);
  items.forEach(item => assert.match(item.querySelector('.cs-thread-weight').textContent, /^\d+\/280$/));
  assert.ok(items.some(item => item.classList.contains('is-overweight')));

  panel.querySelector('.cs-thread-copy-one').click();
  await flush();
  assert.match(page.clipboard[0], /第一段用于拆条/);
  panel.querySelector('.cs-thread-copy-all').click();
  await flush();
  assert.match(page.clipboard[1], /---/);
});

test('V27-UI-3 Anki Basic click downloads a valid one-card TSV Blob', async t => {
  const page = contentPage(t);
  const shadow = openModal(page, '回答 $F=ma$\n\n```sh\necho $HOME\n```', { question: '牛顿第二定律是什么？' });
  shadow.querySelector('.anki-mode-select').value = 'basic';
  shadow.querySelector('.anki-export-btn').click();
  await flush();
  assert.equal(page.downloads.length, 1);
  assert.match(page.downloads[0].filename, /_basic\.tsv$/);
  const tsv = await blobText(page.window, page.downloads[0].blob);
  assert.match(tsv, /^#separator:tab\n#html:true\n#tags column:3\n/);
  assert.equal(tsv.trim().split('\n').length, 4);
  assert.match(tsv, /牛顿第二定律/);
  assert.match(tsv, /\\\(F=ma\\\)/);
  assert.match(tsv, /echo \$HOME/);
});

test('V27-UI-4 Anki Cloze uses each supplied multi-round Q&A pair', async t => {
  const page = contentPage(t);
  const shadow = openModal(page, 'multi', {
    mode: 'multi-qa',
    qaPairs: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: 'A2' }],
  });
  shadow.querySelector('.anki-mode-select').value = 'cloze';
  shadow.querySelector('.anki-export-btn').click();
  await flush();
  const tsv = await blobText(page.window, page.downloads[0].blob);
  assert.equal(tsv.trim().split('\n').length, 5);
  assert.match(tsv, /\{\{c1::A1\}\}/);
  assert.match(tsv, /\{\{c1::A2\}\}/);
});

test('V27-UI-5 highlight digest defaults to Cloze and preserves annotation as prompt', async t => {
  const page = contentPage(t);
  const shadow = openModal(page, '> 零构建纯离线架构', {
    mode: 'digest', highlights: [{ quote: '零构建纯离线架构', note: '核心设计', platform: 'Claude' }],
  });
  assert.equal(shadow.querySelector('.anki-mode-select').value, 'cloze');
  shadow.querySelector('.anki-export-btn').click();
  await flush();
  const tsv = await blobText(page.window, page.downloads[0].blob);
  assert.match(tsv, /批注提示：核心设计/);
  assert.match(tsv, /\{\{c1::零构建纯离线架构\}\}/);
  assert.match(tsv, /highlight/);
});

test('V27-UI-6 options weekly/monthly buttons render collapsible local digest preview and copy', async t => {
  const dom = new JSDOM(read('src/options/options.html'), {
    url: 'chrome-extension://testid/src/options/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const window = dom.window;
  window.chrome = { storage: storageMock() };
  const records = [{ id: 'r1', title: 'TypeScript 本地学习', platform: 'Claude', timestamp: Date.now(), starred: true, markdown: '```ts\nconst x = 1;\n```' }];
  window.ChatSavorHistoryDB = {
    listAll: async () => records,
    listRecords: async () => records,
    migrateLegacy: async () => {},
  };
  window.eval(read('src/lib/digest-report.js'));
  const clipboard = installClipboard(window);
  installDownloads(window);
  window.eval(read('src/options/options.js'));

  window.document.getElementById('generateWeeklyDigest').click();
  await flush();
  const card = window.document.getElementById('digestPreviewCard');
  assert.equal(card.hidden, false);
  assert.equal(card.open, true);
  assert.match(window.document.getElementById('digestPreviewMarkdown').textContent, /个人 AI 学习周报/);
  assert.match(window.document.getElementById('digestPreviewMarkdown').textContent, /TypeScript 本地学习/);
  assert.match(window.document.getElementById('digestPreviewStats').textContent, /归档 1 篇/);

  window.document.getElementById('generateMonthlyDigest').click();
  await flush();
  assert.match(window.document.getElementById('digestPreviewMarkdown').textContent, /个人 AI 学习月报/);
  window.document.getElementById('copyDigestMarkdown').click();
  await flush();
  assert.match(clipboard[0], /个人 AI 学习月报/);
});

test('V27-LAZY-1 loader coalesces concurrent clicks, caches success and retries failures', async () => {
  const sandbox = { console, Promise, setTimeout, clearTimeout };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/lazy-loader.js'), sandbox);
  const loader = sandbox.ChatSavorLazyLoader;
  let calls = 0;
  const sender = () => { calls += 1; return new Promise(resolve => setTimeout(() => resolve({ ok: true }), 5)); };
  const first = await Promise.all([loader.ensureLoaded('pptx', sender), loader.ensureLoaded('pptx', sender)]);
  assert.ok(first.every(result => result.ok));
  assert.equal(calls, 1);
  await loader.ensureLoaded('pptx', sender);
  assert.equal(calls, 1, 'successful file cache survives even without globals in the mock');

  let failures = 0;
  const failedSender = () => { failures += 1; return { ok: false, error: 'DENIED' }; };
  const bad1 = await loader.ensureLoaded('social', failedSender);
  const bad2 = await loader.ensureLoaded('social', failedSender);
  assert.equal(bad1.ok, false);
  assert.equal(bad1.error, 'DENIED');
  assert.equal(bad2.ok, false);
  assert.equal(failures, 2, 'failed injection is retryable and never cached as success');
});

test('V27-LAZY-2 workbench injection failure produces a clear Chinese copyStatus', async t => {
  const page = contentPage(t, { injectFailure: true });
  const shadow = openModal(page, '# Title');
  shadow.querySelector('.social-export-btn').click();
  await flush();
  assert.match(shadow.querySelector('.copy-status').textContent, /模块加载失败/);
  assert.match(shadow.querySelector('.copy-status').textContent, /重新连接页面/);
  assert.equal(page.clipboard.length, 0);
});

test('V27-LAZY-3 manifest moves all heavy exporters behind the background whitelist', () => {
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.includes('src/lib/lazy-loader.js'));
  // Budget raised 66 -> 68 for v4.0.0-beta zero-build split of core.js into modal-styles.js + modal-actions.js.
  assert.ok(scripts.length <= 68, 'resident scripts: ' + scripts.length);
  const heavy = ['pptx-builder.js', 'docx-builder.js', 'omml.js', 'epub-builder.js', 'slides-builder.js', 'latex-builder.js', 'wechat-formatter.js', 'social-formatter.js', 'anki-builder.js', 'digest-report.js', 'card-image.js'];
  heavy.forEach(name => assert.ok(!scripts.some(file => file.endsWith('/' + name)), name + ' must be lazy'));
  const background = read('src/background.js');
  heavy.forEach(name => assert.ok(background.includes("'src/lib/" + name + "': true"), 'background missing ' + name));
});

test('V27-MQA-1 Anki exports only selected items visible under the current filter', async t => {
  const page = contentPage(t, { html: '<div data-role="user">Question 1</div><div data-role="assistant">Answer 1</div><div data-role="user">Question 2</div><div data-role="assistant">Answer 2</div>' });
  const adapter = multiQaAdapter(page);
  page.window.ChatSavorMultiQAPicker.open(adapter);
  let shadow = page.document.querySelector('.ai-saver-multiqa-host').shadowRoot;
  const search = shadow.querySelector('.mqa-search');
  search.value = 'Question 2';
  search.dispatchEvent(new page.window.Event('input'));
  shadow.querySelector('.mqa-anki').click();
  await flush();
  const tsv = await blobText(page.window, page.downloads[0].blob);
  assert.match(tsv, /Question 2/);
  assert.match(tsv, /Answer 2/);
  assert.doesNotMatch(tsv, /Question 1|Answer 1/);
  assert.match(tsv, /multi-qa/);
  assert.match(tsv, /chatgpt/);
  shadow = page.document.querySelector('.ai-saver-multiqa-host').shadowRoot;
  assert.match(shadow.querySelector('.mqa-status').textContent, /仅当前勾选且可见条目/);
});

test('V27-MQA-2 selected code evolution builds summary, per-file latest and unified patches ZIP', async t => {
  const one = '```js:src/demo.js\nconst version = 1;\n```';
  const two = '```js:src/demo.js\nconst version = 2;\n```';
  const html = '<div data-role="user">Rev 1</div><div data-role="assistant" data-md="' + one.replace(/"/g, '&quot;') + '"><pre><code>const version = 1;</code></pre></div>' +
    '<div data-role="user">Rev 2</div><div data-role="assistant" data-md="' + two.replace(/"/g, '&quot;') + '"><pre><code>const version = 2;</code></pre></div>';
  const page = contentPage(t, { html });
  page.window.eval(read('src/lib/dev-hub.js'));
  const adapter = multiQaAdapter(page);
  page.window.ChatSavorMultiQAPicker.open(adapter);
  const shadow = page.document.querySelector('.ai-saver-multiqa-host').shadowRoot;
  assert.equal(shadow.querySelector('.mqa-code-evolution').hidden, false);
  shadow.querySelector('.mqa-code-evolution').click();
  await flush();
  const entries = zipEntries(await blobBytes(page.window, page.downloads[0].blob));
  assert.match(entries['00_目录树与变更摘要.md'], /src\/demo\.js/);
  assert.equal(entries['latest/src/demo.js'], 'const version = 2;');
  assert.match(entries['patches/src/demo.js.patch'], /-const version = 1;/);
  assert.match(entries['patches/src/demo.js.patch'], /\+const version = 2;/);
});

test('V27-SP-1 Side Panel distribution and daily review are clickable local workflows', async t => {
  const html = read('src/sidepanel/sidepanel.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, { url: 'chrome-extension://testid/src/sidepanel/sidepanel.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  const window = dom.window;
  window.chrome = { runtime: {}, storage: storageMock() };
  for (const file of ['src/lib/basket-store.js', 'src/lib/redactor.js', 'src/lib/compare-report-builder.js', 'src/lib/social-formatter.js', 'src/lib/srs-review.js', 'src/sidepanel/sidepanel-review.js']) window.eval(read(file));
  window.ChatSavorHighlightStore = { listAll: async () => [{ id: 'h1', quote: '本地高亮金句', note: '' }] };
  window.ChatSavorHistoryDB = { listAll: async () => [{ id: 'r1', title: '星标笔记', platform: 'Claude', starred: true, markdown: '> 星标历史金句' }] };
  await window.ChatSavorBasketStore.addItem({ platform: 'ChatGPT', title: '报告', markdown: '# 报告\n\n正文' });
  const clipboard = installClipboard(window);
  window.eval(read('src/sidepanel/sidepanel.js'));
  await window.ChatSavorSidePanel.init();

  window.document.getElementById('sp-export-social').click();
  await flush();
  assert.match(clipboard[0], /^## 多模型横向对比报告：默认知识篮/);
  await window.ChatSavorSidePanel.refreshDailyReview();
  const cards = [...window.document.querySelectorAll('.sp-review-item')];
  assert.ok(cards.length >= 1 && cards.length <= 3);
  assert.equal(window.document.getElementById('sp-review-count').textContent, cards.length + ' 条');
  cards[0].querySelector('.sp-review-copy').click();
  await flush();
  assert.match(clipboard[clipboard.length - 1], /金句/);
  const before = window.ChatSavorSidePanel.getState().storeState.baskets[0].items.length;
  cards[0].querySelector('.sp-review-add').click();
  await flush();
  const after = window.ChatSavorSidePanel.getState().storeState.baskets[0].items.length;
  assert.equal(after, before + 1);
});
