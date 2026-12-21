// Phase 6 regression: local privacy redaction engine, workbench toggle and
// global shortcuts / selection context menu dispatch.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const flush = times => new Promise(resolve => {
  let left = times || 4;
  const step = () => (left-- <= 0 ? resolve() : setImmediate(step));
  step();
});

function redactorContext() {
  const context = vm.createContext({ console: { warn() {}, error() {} } });
  vm.runInContext(read('src/lib/redactor.js'), context);
  return context.ChatSavorRedactor;
}

function redactorPage(t) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  dom.window.eval(read('src/lib/redactor.js'));
  return dom.window.ChatSavorRedactor;
}

// ---------- A. engine ----------
test('P6-A1 redacts API keys, JWT, bearer tokens and credential assignments', () => {
  const redactor = redactorContext();
  const markdown = [
    'key: sk-ant-abcdefghijklmnopqrstuvwx',
    'openai: sk-proj-abcdefghijklmnop12345',
    'github: ghp_abcdefghijklmnopqrstuvwxyz',
    'aws: AKIAIOSFODNN7EXAMPLE',
    'jwt: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N',
    'auth: Bearer abcdefghijklmnopqrst',
    'config api_key = supersecretvalue',
    'password: hunter2hunter2',
  ].join('\n');
  const result = redactor.redact(markdown, { mode: 'placeholder' });
  assert.equal(result.summary.secrets, 8);
  assert.equal(result.count, 8);
  for (const leaked of ['sk-ant-abc', 'sk-proj-abc', 'ghp_abc', 'AKIAIOSFODNN7EXAMPLE', 'eyJhbGciOiJ', 'Bearer abcdefghijkl', 'supersecretvalue', 'hunter2hunter2']) {
    assert.equal(result.text.indexOf(leaked), -1, leaked + ' should not survive redaction');
  }
  assert.ok(result.text.indexOf('[REDACTED_KEY]') !== -1);
});

test('P6-A2 redacts email, CN phone, IPv4 and 18-digit ID card', () => {
  const redactor = redactorContext();
  const markdown = [
    '联系 zhang.san+tag@example.co.uk 或 li_si@sub.example.com',
    '手机 13812345678，备用 +86 13998887777',
    '服务器 192.168.1.10 与 10.0.0.255',
    '身份证 110105199003072316',
  ].join('\n');
  const result = redactor.redact(markdown, {});
  assert.equal(result.summary.email, 2);
  assert.equal(result.summary.phone, 2);
  assert.equal(result.summary.ip, 2);
  assert.equal(result.summary.idCard, 1);
  assert.equal(result.count, 7);
  for (const token of ['[REDACTED_EMAIL]', '[REDACTED_PHONE]', '[REDACTED_IP]', '[REDACTED_ID]']) {
    assert.ok(result.text.indexOf(token) !== -1, token + ' placeholder missing');
  }
  assert.equal(result.text.indexOf('110105199003072316'), -1);
  assert.equal(result.text.indexOf('192.168.1.10'), -1);
});

test('P6-A3 version strings and plain date numbers are never treated as sensitive', () => {
  const redactor = redactorContext();
  const markdown = [
    'ChatSavor v2.0.6 released 2026-11-24 at 15:04',
    '版本 2.0.6 的节点 123 与日期 20261124',
    'sequence 1234 5678 9012 3456',
  ].join('\n');
  const result = redactor.redact(markdown, {});
  assert.equal(result.count, 0);
  assert.equal(result.text, markdown);
  // A real IP still matches even on a line that also carries a version.
  const mixed = redactor.redact('v2.0.6 on 203.0.113.9', {});
  assert.equal(mixed.summary.ip, 1);
  assert.ok(mixed.text.indexOf('v2.0.6') !== -1);
});

test('P6-A4 code fences and inline code survive byte for byte', () => {
  const redactor = redactorContext();
  const markdown = [
    '外网邮箱 ops@example.com',
    '',
    '```js',
    'const key = "sk-ant-abcdefghijklmnopqrstuvwx";',
    'const mail = "dev@example.com";',
    '```',
    '',
    '行内 `sk-ant-inlineaaaaaaaaaaaaaaaa` 也要保持原样。',
    '',
    '链接 [文档](https://example.com/a@b.com) 保持结构。',
  ].join('\n');
  const result = redactor.redact(markdown, {});
  assert.ok(result.text.indexOf('const key = "sk-ant-abcdefghijklmnopqrstuvwx";') !== -1, 'fenced code must be untouched');
  assert.ok(result.text.indexOf('const mail = "dev@example.com";') !== -1);
  assert.ok(result.text.indexOf('`sk-ant-inlineaaaaaaaaaaaaaaaa`') !== -1, 'inline code must be untouched');
  // Link structure stays a link: the label, the parens and the closing bracket survive.
  assert.ok(result.text.indexOf('链接 [文档](https://example.com/') !== -1, 'link markup must survive');
  assert.ok(result.text.indexOf(') 保持结构。') !== -1);
  assert.ok(result.text.indexOf('外网邮箱 [REDACTED_EMAIL]') !== -1);
  assert.equal(result.summary.email, 2, 'body email + link address, never the code ones');
  // splitSegments concatenation is provenance preserving.
  const segments = redactor.splitSegments(markdown);
  assert.equal(segments.map(segment => segment.text).join(''), markdown);
  assert.ok(segments.some(segment => segment.code));
});

test('P6-A5 mask mode keeps head/tail digits and email shape', () => {
  const redactor = redactorContext();
  const result = redactor.redact('电话 13812345678 邮箱 zhang.san@example.com 卡号 110105199003072316', { mode: 'mask' });
  assert.ok(result.text.indexOf('138****5678') !== -1, result.text);
  assert.ok(result.text.indexOf('zh***@example.com') !== -1, result.text);
  assert.ok(result.text.indexOf('[REDACTED') === -1);
});

test('P6-A6 custom words and per-rule switches are honoured', () => {
  const redactor = redactorContext();
  const markdown = '部署在 internal.example.com，邮箱 a@b.com，代号 蓝鲸计划';
  const on = redactor.redact(markdown, { customWords: ['internal.example.com', '蓝鲸计划'] });
  assert.equal(on.summary.custom, 2);
  assert.equal(on.text.indexOf('internal.example.com'), -1);
  assert.equal(on.text.indexOf('蓝鲸计划'), -1);
  const off = redactor.redact(markdown, { customWords: [], rules: { email: false } });
  assert.equal(off.summary.email, 0);
  assert.ok(off.text.indexOf('a@b.com') !== -1);
  assert.equal(redactor.badgeText(0), '未命中敏感信息');
  assert.equal(redactor.badgeText(3), '已脱敏 3 处');
  assert.ok(redactor.describe({ email: 2, secrets: 1 }).indexOf('邮箱 2') !== -1);
});

// ---------- B. manifest + workbench ----------
test('P6-B1 manifest declares contextMenus, both commands and registers the redactor first', () => {
  assert.ok(manifest.permissions.includes('contextMenus'));
  assert.equal(manifest.commands['convert-latest'].suggested_key.default, 'Alt+Shift+S');
  assert.equal(manifest.commands['open-multi-qa'].suggested_key.default, 'Alt+Shift+M');
  assert.equal(manifest.commands['convert-latest'].description, '转换当前对话的最新一条 AI 回复');
  assert.equal(manifest.commands['open-multi-qa'].description, '打开多问答选择与导出工作台');
  const scripts = manifest.content_scripts[0].js;
  assert.ok(scripts.indexOf('src/lib/redactor.js') > -1);
  assert.ok(scripts.indexOf('src/lib/redactor.js') < scripts.indexOf('src/content/core.js'));
  const source = read('src/lib/redactor.js');
  assert.equal(/eval\s*\(|new\s+Function/.test(source), false, 'redactor must not evaluate strings');
  assert.equal(/https?:\/\//.test(source), false, 'redactor must stay fully offline');
});

function page(t, html) {
  const dom = new JSDOM('<!doctype html><html><head><title>Redaction - ChatGPT</title></head><body>' + html + '</body></html>', {
    url: 'https://chatgpt.com/c/redaction-test', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  t.after(() => w.close());
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  const store = { prefs: '{}' };
  const writes = [];
  w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) { writes.push(values); Object.assign(store, values); if (callback) callback(); },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      lastError: null,
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message, callback) { if (callback) callback({ ok: true }); return Promise.resolve({ ok: true }); },
    },
  };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  const adapter = {
    platform: 'chatgpt',
    getTurns() { return [...dom.window.document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...dom.window.document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: '' }; },
    scan() {},
  };
  w.ChatSavorBridge.register(adapter);
  return { w, document: dom.window.document, adapter, store, writes, core: w.ChatSavorCore, redactor: w.ChatSavorRedactor };
}

const SECRET_MD = [
  '这是正文，密钥 sk-ant-abcdefghijklmnopqrstuvwx。',
  '',
  '联系 ops@example.com 或 13812345678，服务器 203.0.113.9。',
].join('\n');

function openModal(p, options) {
  p.core.showPreviewModal(SECRET_MD, Object.assign({ platformId: 'chatgpt' }, options || {}));
  const host = p.document.querySelector('.ai-saver-modal-host');
  assert.ok(host, 'preview modal host missing');
  return host.shadowRoot;
}

function toggle(modalRoot, checked) {
  const check = modalRoot.querySelector('.redact-check');
  assert.ok(check, 'redaction checkbox missing');
  check.checked = checked;
  check.dispatchEvent(new (check.ownerDocument.defaultView.Event)('change'));
  return check;
}

test('P6-B2 workbench exposes the redaction toggle and reports the hit count', t => {
  const p = page(t, '<main></main>');
  const shadow = openModal(p);
  const label = shadow.querySelector('.redaction-toggle');
  assert.ok(label, 'header toggle missing');
  assert.equal(label.querySelector('.redact-text').textContent, '隐私脱敏');
  assert.equal(label.querySelector('.redact-check').checked, false, 'redaction is opt-in');
  assert.equal(shadow.querySelector('.redact-badge').textContent, '', 'badge stays empty while disabled');
  toggle(shadow, true);
  const badge = shadow.querySelector('.redact-badge');
  assert.equal(badge.textContent, '已脱敏 4 处');
  assert.equal(badge.getAttribute('data-count'), '4');
  assert.ok(badge.classList.contains('active'));
  assert.equal(shadow.querySelector('.preview').innerHTML.indexOf('sk-ant-abcdefghijklmnopqrstuvwx'), -1);
  assert.ok(shadow.querySelector('.preview').innerHTML.indexOf('[REDACTED_KEY]') !== -1);
  assert.ok(p.writes.some(entry => JSON.parse(entry.prefs || '{}').redaction === true), 'toggle must persist to prefs');
});

test('P6-B3 toggling redaction off restores the raw document', t => {
  const p = page(t, '<main></main>');
  const shadow = openModal(p);
  toggle(shadow, true);
  assert.equal(shadow.querySelector('.preview').innerHTML.indexOf('ops@example.com'), -1);
  toggle(shadow, false);
  const html = shadow.querySelector('.preview').innerHTML;
  assert.ok(html.indexOf('sk-ant-abcdefghijklmnopqrstuvwx') !== -1, 'raw secret must come back');
  assert.ok(html.indexOf('ops@example.com') !== -1);
  assert.equal(shadow.querySelector('.redact-badge').textContent, '');
});

test('P6-B4 the markdown editor keeps the raw text so redaction stays reversible', t => {
  const p = page(t, '<main></main>');
  const shadow = openModal(p);
  const editor = shadow.querySelector('.raw-md');
  assert.ok(editor.value.indexOf('sk-ant-abcdefghijklmnopqrstuvwx') !== -1, 'editor starts with raw text');
  toggle(shadow, true);
  assert.ok(editor.value.indexOf('sk-ant-abcdefghijklmnopqrstuvwx') !== -1, 'editor must not be rewritten by redaction');
  assert.ok(shadow.querySelector('.preview').innerHTML.indexOf('[REDACTED_KEY]') !== -1);
  // Turning redaction off after a user edit keeps that edit.
  editor.value = '编辑后的正文 sk-ant-abcdefghijklmnopqrstuvwx';
  editor.dispatchEvent(new p.w.Event('input'));
  return flush(3).then(() => {
    toggle(shadow, false);
    assert.ok(shadow.querySelector('.preview').innerHTML.indexOf('编辑后的正文') !== -1, 'user edits survive the round trip');
  });
});

test('P6-B5 export paths consume the redacted text, not the raw document', t => {
  const p = page(t, '<main></main>');
  const shadow = openModal(p);
  const downloads = [];
  const originalCreate = p.w.URL.createObjectURL;
  p.w.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:mock/' + downloads.length; };
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function () { void this; };
  t.after(() => { p.w.URL.createObjectURL = originalCreate; });
  toggle(shadow, true);
  const mdButton = [...shadow.querySelectorAll('.modal-footer button')].find(button => button.textContent === '.md');
  assert.ok(mdButton, '.md export button missing');
  mdButton.click();
  assert.ok(downloads.length >= 1, 'markdown export must produce a blob');
  return new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsText(downloads[0]);
  }).then(text => {
    assert.equal(text.indexOf('sk-ant-abcdefghijklmnopqrstuvwx'), -1, 'exported markdown must be redacted');
    assert.ok(text.indexOf('[REDACTED_KEY]') !== -1);
    // The protected footer contract is untouched by the new toggle.
    assert.deepEqual(
      [...shadow.querySelectorAll('.modal-footer button')].map(button => button.textContent),
      ['复制 Markdown', '复制富文本', '发送到 Obsidian', '保存到本地库', '复制长图', '下载长图', '.md', '.pdf', '.docx', '.tex', '.html', '.zip (离线含图)'],
    );
  });
});

// ---------- C. shortcuts + context menu ----------
function serviceWorker(t, options = {}) {
  const listeners = { installed: [], startup: [], updated: [], removed: [], message: [], command: [], menu: [] };
  const calls = { commands: [], injections: [], reports: [], menus: [], removed: 0 };
  let connected = options.connected === true;
  const runtimeListeners = { onInstalled: [], onStartup: [], onMessage: [], onCommand: [] };
  const status = { version: manifest.version, coreReady: true, markdownReady: true, adapter: 'chatgpt', responseCount: 1, multiQaReady: true, selectionAvailable: true };
  const context = vm.createContext({
    URL,
    console: { warn() {}, error() {} },
    chrome: {
      runtime: {
        getManifest: () => manifest,
        getURL: value => 'chrome-extension://mock/' + value,
        lastError: null,
        onInstalled: { addListener: listener => { listeners.installed.push(listener); runtimeListeners.onInstalled.push(listener); } },
        onStartup: { addListener: listener => { listeners.startup.push(listener); runtimeListeners.onStartup.push(listener); } },
        onMessage: { addListener: listener => { listeners.message.push(listener); runtimeListeners.onMessage.push(listener); } },
      },
      commands: {
        onCommand: { addListener: listener => { listeners.command.push(listener); runtimeListeners.onCommand.push(listener); } },
      },
      contextMenus: {
        removeAll: callback => { calls.removed += 1; if (callback) callback(); },
        create: (item, callback) => { calls.menus.push(item); if (callback) callback(); },
        onClicked: { addListener: listener => listeners.menu.push(listener) },
      },
      tabs: {
        query: async () => (options.noTab ? [] : [{ id: 10, url: 'https://chatgpt.com/c/test' }]),
        sendMessage: async (id, message) => {
          calls.commands.push(message.command);
          if (options.sendError) throw new Error(options.sendError);
          if (!connected) throw new Error('Receiving end does not exist.');
          return { ok: true, status };
        },
        create: async () => ({}),
        onUpdated: { addListener: listener => listeners.updated.push(listener) },
        onRemoved: { addListener: listener => listeners.removed.push(listener) },
      },
      storage: { session: { get: (payload, callback) => callback(payload), set: (payload, callback) => { calls.reports.push(payload); if (callback) callback(); }, remove: () => {} } },
      scripting: {
        executeScript: async request => {
          if (request.func) return [{ frameId: 0, result: connected ? { ok: true, status } : null }];
          calls.injections.push(request);
          connected = true;
          return [{ frameId: 0 }];
        },
      },
    },
  });
  vm.runInContext(read('src/connection.js'), context);
  vm.runInContext(read('src/background.js'), context);
  return { listeners, calls, runtimeListeners };
}

test('P6-C1 shortcuts dispatch the same content commands the popup uses', async t => {
  const worker = serviceWorker(t);
  assert.equal(worker.listeners.command.length, 1);
  assert.equal(worker.listeners.installed.length, 1, 'menu creation must reuse the single onInstalled listener');
  worker.listeners.command[0]('convert-latest');
  await flush(6);
  assert.ok(worker.calls.commands.includes('LATEST'), 'Alt+Shift+S must dispatch LATEST');
  worker.calls.commands.length = 0;
  worker.listeners.command[0]('open-multi-qa');
  await flush(6);
  assert.ok(worker.calls.commands.includes('OPEN_MULTI_QA'), 'Alt+Shift+M must dispatch OPEN_MULTI_QA');
  // Unknown command names are ignored instead of throwing.
  const before = worker.calls.commands.length;
  worker.listeners.command[0]('not-a-command');
  await flush(4);
  assert.equal(worker.calls.commands.length, before);
});

test('P6-C2 install rebuilds the selection menu and clicks dispatch SELECTION', async t => {
  const worker = serviceWorker(t);
  worker.listeners.installed[0]({ reason: 'install' });
  await flush(6);
  assert.equal(worker.calls.removed, 1, 'removeAll runs before create so ids never duplicate');
  const selectionMenus = worker.calls.menus.filter(m => m.id === 'chatsavor-convert-selection');
  assert.equal(selectionMenus.length, 1);
  const menu = selectionMenus[0];
  assert.equal(menu.id, 'chatsavor-convert-selection');
  assert.equal(menu.title, '使用 ChatSavor 转换选中内容');
  assert.equal(Array.from(menu.contexts).join(','), 'selection');
  assert.equal(worker.listeners.menu.length, 1);
  worker.calls.commands.length = 0;
  worker.listeners.menu[0]({ menuItemId: 'chatsavor-convert-selection', selectionText: 'x' }, { id: 10, url: 'https://chatgpt.com/c/test' });
  await flush(6);
  assert.ok(worker.calls.commands.includes('SELECTION'), 'context menu must dispatch SELECTION');
  assert.ok(worker.calls.injections.length >= 1, 'force dispatch must inject the content scripts first');
  // Other menu ids are ignored.
  const before = worker.calls.commands.length;
  worker.listeners.menu[0]({ menuItemId: 'some-other-menu' }, { id: 10 });
  await flush(4);
  assert.equal(worker.calls.commands.length, before);
});

test('P6-C3 failures are recorded as reports with redacted URLs and never throw', async t => {
  const worker = serviceWorker(t, { sendError: 'Cannot access https://secret.example.com/private?token=abc' });
  worker.listeners.command[0]('convert-latest');
  await flush(8);
  const reports = worker.calls.reports
    .map(payload => Object.values(payload)[0])
    .filter(report => report && report.command === 'LATEST');
  assert.ok(reports.length >= 1, 'a failed shortcut must still record a report');
  const failed = reports[reports.length - 1];
  assert.equal(failed.ok, false);
  assert.equal(String(failed.error).indexOf('token=abc'), -1, 'full URLs must be redacted');
  assert.ok(String(failed.error).indexOf('https://secret.example.com/[redacted]') !== -1, String(failed.error));
  // Without an active tab the dispatcher reports instead of crashing.
  const lonely = serviceWorker(t, { noTab: true });
  lonely.listeners.command[0]('convert-latest');
  await flush(6);
  assert.equal(lonely.calls.commands.length, 0);
});
