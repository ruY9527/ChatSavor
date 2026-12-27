const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const flush = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

test('v4.2.0: manifest version and planning doc alignment', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.version >= '4.2.0', 'manifest version must be >= 4.2.0');
  const planPath = path.join(repoRoot, 'plan', '2026-12-27_v4.2.0_规划.md');
  const archivedPlanPath = path.join(repoRoot, 'plan', 'archive', '2026-12-27_v4.2.0_规划.md');
  assert.ok(fs.existsSync(planPath) || fs.existsSync(archivedPlanPath), 'v4.2.0 plan markdown must exist in plan/ or plan/archive/');
  const planIndex = fs.readFileSync(path.join(repoRoot, 'plan', 'README.md'), 'utf8') + '\n' + fs.readFileSync(path.join(repoRoot, 'plan', 'archive', 'README.md'), 'utf8');
  assert.ok(planIndex.includes('2026-12-27_v4.2.0_规划.md'), 'plan/README.md must index v4.2.0 plan');
});

test('v4.2.0: options backup status hint, dev reload tip, baskets backup, and import confirm', async t => {
  const html = read('src/options/options.html');
  assert.ok(html.includes('id="backupStatusHint"'), 'options.html must expose #backupStatusHint');
  assert.ok(html.includes('↻ 重新加载'), 'options.html must warn unpacked users to reload instead of reinstall');

  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/options/options.html',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  const store = {
    history: JSON.stringify([{ id: 'h1', title: 'T1', platform: 'grok', markdown: 'body', createdAt: 1000 }]),
    chatsavor_highlights: JSON.stringify([{ id: 'hl1', quote: 'important', urlHash: 'u1', color: 'yellow' }]),
    chatsavor_baskets: JSON.stringify([{ id: 'b1', name: 'Default', items: [] }]),
  };
  let lastDownload = null;
  let confirmText = '';
  w.confirm = (msg) => { confirmText = String(msg || ''); return true; };
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { lastDownload = this.download; };
  w.Blob = class MockBlob {
    constructor(parts) { this.textContent = parts.join(''); }
  };
  w.chrome = {
    runtime: { lastError: null, getManifest: () => ({ version: '4.2.0' }), onMessage: { addListener() {} }, sendMessage(_, cb) { if (cb) cb({ ok: true }); } },
    storage: {
      local: {
        get(keys, cb) {
          if (typeof keys === 'string') { cb({ [keys]: store[keys] }); return; }
          if (Array.isArray(keys)) { const o = {}; keys.forEach(k => o[k] = store[k]); cb(o); return; }
          cb(Object.assign({}, store));
        },
        set(vals, cb) { Object.assign(store, vals); if (cb) cb(); },
      },
      onChanged: { addListener() {}, removeListener() {} },
    },
  };
  w.eval(read('src/lib/highlight-store.js'));
  w.eval(read('src/options/options-storage.js'));
  w.eval(read('src/options/options.js'));
  await flush(40);

  const hint = w.document.getElementById('backupStatusHint');
  assert.ok(hint.textContent.includes('尚未导出过全量备份'), 'shows initial unbacked status');

  w.document.getElementById('exportBackup').click();
  await flush(40);
  assert.ok(lastDownload && lastDownload.startsWith('chatsavor-backup-'), 'triggers backup JSON download');
  assert.ok(store.chatsavor_last_backup_at, 'persists chatsavor_last_backup_at timestamp');
  assert.ok(hint.textContent.includes('今日已备份'), 'updates status hint after backup export');

  // Trigger import confirmation preview via FileReader mock.
  const payload = JSON.stringify({
    backupVersion: 2,
    history: [{ id: 'h2', title: 'Imported', platform: 'gemini', markdown: 'hi' }],
    highlights: [{ id: 'hl2', quote: 'new quote', urlHash: 'u2', color: 'green' }],
    baskets: [{ id: 'b2', name: 'Research', items: [] }],
  });
  w.FileReader = class {
    readAsText() { this.result = payload; this.onload(); }
  };
  const input = w.document.getElementById('backupFile');
  Object.defineProperty(input, 'files', { value: [{ name: 'b.json' }], configurable: true });
  input.dispatchEvent(new w.Event('change'));
  await flush(40);
  const importedHistory = JSON.parse(store.history || '[]');
  assert.ok(importedHistory.some(x => x.id === 'h2'), 'import merges new history record without native confirm');
  const importedHighlights = JSON.parse(store.chatsavor_highlights || '[]');
  assert.ok(importedHighlights.some(x => x.id === 'hl2'), 'import merges new highlight record');
  assert.ok(confirmText === '', 'never triggers native window.confirm');
});

test('v4.2.0: sidepanel highlight source link reuses already-open tab ignoring hash', async t => {
  const html = read('src/sidepanel/sidepanel.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/sidepanel/sidepanel.html?view=kb',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  const activated = [];
  const created = [];
  const store = {
    chatsavor_highlights: JSON.stringify([
      { id: 'hl_jump', quote: 'jump quote', note: 'memo', color: 'yellow', sourceUrl: 'https://grok.com/c/abc#turn-1', title: 'Grok Thread', platform: 'grok' },
    ]),
  };
  w.chrome = {
    runtime: { lastError: null, getURL: p => 'chrome-extension://test/' + p, onMessage: { addListener() {} }, sendMessage(_, cb) { if (cb) cb({ ok: true }); } },
    tabs: {
      query(_, cb) { cb([{ id: 42, windowId: 7, url: 'https://grok.com/c/abc#turn-9' }]); },
      update(id, props) { activated.push({ id, props }); },
      create(props) { created.push(props); },
    },
    windows: { update() {} },
    storage: {
      local: {
        get(keys, cb) {
          if (typeof keys === 'string') { cb({ [keys]: store[keys] }); return; }
          if (Array.isArray(keys)) { const o = {}; keys.forEach(k => o[k] = store[k]); cb(o); return; }
          cb(Object.assign({}, store));
        },
        set(vals, cb) { Object.assign(store, vals); if (cb) cb(); },
      },
      onChanged: { addListener() {}, removeListener() {} },
    },
  };
  w.eval(read('src/lib/i18n.js'));
  w.eval(read('src/lib/redactor.js'));
  w.eval(read('src/lib/highlight-store.js'));
  w.eval(read('src/lib/basket-store.js'));
  w.eval(read('src/lib/compare-report-builder.js'));
  w.eval(read('src/sidepanel/sidepanel.js'));
  await w.ChatSavorSidePanel.init();
  await flush(40);

  const hlSub = w.document.querySelector('.sp-kb-subtab[data-sp-kb-tab="highlights"]');
  assert.ok(hlSub, 'highlights subtab exists');
  hlSub.click();
  await flush(30);

  const link = w.document.querySelector('#sp-kb-hl-list a.sp-review-link');
  assert.ok(link, 'renders source link for highlight');
  link.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await flush(30);
  assert.equal(activated.length, 1, 'reuses matching open tab ignoring hash');
  assert.equal(activated[0].id, 42);
  assert.equal(created.length, 0, 'does not open a duplicate tab');
});

test('v4.2.0: handoff-builder exposes upload support matrix and answer-only default attachment', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/handoff-builder.js'));
  const hb = dom.window.ChatSavorHandoff;
  assert.equal(hb.getFileUploadSupport('gemini').level, 'verified');
  assert.equal(hb.getFileUploadSupport('doubao').level, 'verified');
  assert.equal(hb.getFileUploadSupport('tongyi').level, 'verified');
  assert.equal(hb.getFileUploadSupport('qwen').level, 'verified');
  assert.equal(hb.getFileUploadSupport('chatgpt').level, 'verified');
  assert.equal(hb.getFileUploadSupport('claude').level, 'verified');
  assert.equal(hb.getFileUploadSupport('deepseek').level, 'verified');
  assert.equal(hb.getFileUploadSupport('kimi').level, 'verified');
  assert.equal(hb.getFileUploadSupport('grok').level, 'verified');
  assert.equal(hb.getFileUploadSupport('unknown_site').autoUpload, false);

  const sample = { turns: [{ question: 'What is X?', answer: 'X is Y.' }] };
  const answerOnly = hb.buildAttachmentMarkdown(sample);
  assert.ok(answerOnly.includes('X is Y.'));
  assert.ok(!answerOnly.includes('What is X?'), 'default attachment must exclude question');

  const withQ = hb.buildAttachmentMarkdown(sample, { includeQuestion: true });
  assert.ok(withQ.includes('What is X?'), 'includeQuestion: true must include question');
  assert.ok(withQ.includes('X is Y.'));
  dom.window.close();
});
