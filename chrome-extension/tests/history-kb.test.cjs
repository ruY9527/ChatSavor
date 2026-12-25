// Phase 5 regression: IndexedDB history knowledge base, cross-conversation collection, backup/restore.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

// ---------- fake IndexedDB (transaction-aware: oncomplete fires after all requests) ----------
function fakeIndexedDB() {
  const stores = new Map();
  return {
    open(name, version) {
      const request = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      const key = name + '@' + version;
      const data = stores.get(key) || new Map();
      stores.set(key, data);

      function makeRequest(value) {
        return { result: value, error: null, onsuccess: null, onerror: null };
      }
      function makeStore(tx) {
        const track = req => {
          tx.pending += 1;
          setImmediate(() => {
            tx.pending -= 1;
            if (req.onsuccess) req.onsuccess({ target: req });
            tx.maybeComplete();
          });
          return req;
        };
        return {
          name: 'records',
          put(record) { data.set(record.id, JSON.parse(JSON.stringify(record))); return track(makeRequest(record.id)); },
          get(id) { return track(makeRequest(data.has(id) ? JSON.parse(JSON.stringify(data.get(id))) : undefined)); },
          delete(id) { data.delete(id); return track(makeRequest(undefined)); },
          clear() { data.clear(); return track(makeRequest(undefined)); },
          getAll() { return track(makeRequest(Array.from(data.values()).map(rec => JSON.parse(JSON.stringify(rec))))); },
        };
      }

      const db = {
        name,
        version,
        objectStoreNames: { contains: () => data.__created === true },
        createObjectStore() {
          data.__created = true;
          return { createIndex() {} };
        },
        transaction() {
          const tx = { pending: 0, completed: false, oncomplete: null, onerror: null, onabort: null };
          tx.maybeComplete = () => {
            if (tx.completed || tx.pending > 0) return;
            tx.completed = true;
            setImmediate(() => { if (tx.oncomplete) tx.oncomplete(); });
          };
          tx.objectStore = () => makeStore(tx);
          setImmediate(() => tx.maybeComplete());
          return tx;
        },
      };
      setImmediate(() => {
        request.result = db;
        if (!data.__created) { data.__created = true; if (request.onupgradeneeded) request.onupgradeneeded(); }
        if (request.onsuccess) request.onsuccess({ target: request });
      });
      return request;
    },
  };
}

function historyContext(t, options) {
  const opts = options || {};
  const store = Object.assign({}, opts.store);
  const context = {
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    queueMicrotask,
    Promise,
    JSON,
    Math,
    Date,
    Object,
    Array,
    String,
    Number,
    isFinite,
    isNaN,
    encodeURIComponent,
    chrome: {
      runtime: { lastError: null },
      storage: {
        local: {
          get(key, callback) {
            const out = {};
            if (typeof key === 'string') out[key] = store[key];
            else if (Array.isArray(key)) key.forEach(k => { out[k] = store[k]; });
            setImmediate(() => callback(out));
          },
          set(values, callback) { Object.assign(store, values); if (callback) setImmediate(callback); },
        },
      },
    },
  };
  if (opts.noIdb !== true) context.indexedDB = fakeIndexedDB();
  vm.createContext(context);
  vm.runInContext(read('src/lib/history-db.js'), context);
  return { context, store, api: context.ChatSavorHistoryDB };
}

function flush(times = 10) {
  let chain = Promise.resolve();
  for (let i = 0; i < times; i++) chain = chain.then(() => new Promise(resolve => setImmediate(resolve)));
  return chain;
}

// ---------- DOM page harness (content scripts) ----------
function page(t, html = '') {
  const dom = new JSDOM('<!doctype html><html><head><title>History - ChatGPT</title></head><body>' + html + '</body></html>', {
    url: 'https://chatgpt.com/c/history', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 320, height: 60 }] : []; };
  t.after(() => w.close());
  const store = {};
  w.chrome = {
    runtime: { lastError: null, sendMessage(message, cb) { if (cb) cb({ ok: true }); } },
    storage: {
      local: {
        get(key, callback) { const out = {}; out[key] = store[key]; callback(out); },
        set(values, callback) { Object.assign(store, values); if (callback) callback(); },
      },
    },
  };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  return { w, document: w.document, store, core: w.ChatSavorCore, db: w.ChatSavorHistoryDB, epub: w.ChatSavorEpub, zip: w.ChatSavorZip };
}

// ---------- options page harness ----------
function optionsPage(t, options) {
  const opts = options || {};
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://chat-extension.test/options.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  t.after(() => w.close());
  const store = Object.assign({ history: JSON.stringify([]) }, opts.store);
  w.chrome = {
    runtime: { lastError: null, getURL: p => 'chrome-extension://id/' + p },
    storage: {
      local: {
        get(key, callback) {
          const out = {};
          if (typeof key === 'string') out[key] = store[key];
          else if (Array.isArray(key)) key.forEach(k => { out[k] = store[k]; });
          setImmediate(() => callback(out));
        },
        set(values, callback) { Object.assign(store, values); if (callback) callback(); },
      },
    },
  };
  if (!opts.noIdb) w.indexedDB = fakeIndexedDB();
  w.URL.createObjectURL = () => 'blob:mock';
  w.URL.revokeObjectURL = () => {};
  const downloads = [];
  w.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  for (const file of ['src/lib/template-engine.js', 'src/lib/export-presets.js', 'src/lib/zip.js', 'src/lib/epub-builder.js', 'src/lib/history-db.js', 'src/lib/fs-vault.js', 'src/options/options.js']) {
    w.eval(read(file));
  }
  return { w, document: w.document, store, downloads, options: w.ChatSavorOptions };
}

const RECORDS = [
  { id: 'rec_1', title: '注意力机制', platform: 'ChatGPT', platformId: 'chatgpt', sourceUrl: 'https://chatgpt.com/c/1', mode: 'single', markdown: '# 注意力\n\n内容 A', time: '2026-11-20 10:00', timestamp: 1000, starred: false, tags: [] },
  { id: 'rec_2', title: '索引优化', platform: 'DeepSeek', platformId: 'deepseek', sourceUrl: 'https://chat.deepseek.com/c/2', mode: 'conversation', markdown: '# 索引\n\n内容 B', time: '2026-11-21 11:00', timestamp: 2000, starred: true, tags: ['数据库', '性能'] },
  { id: 'rec_3', title: '训练循环', platform: 'ChatGPT', platformId: 'chatgpt', sourceUrl: 'https://chatgpt.com/c/3', mode: 'single', markdown: '# 训练\n\n内容 C', time: '2026-11-22 12:00', timestamp: 3000, starred: false, tags: ['数据库'] },
];

const listDb = (w) => new Promise(resolve => w.ChatSavorHistoryDB.listRecords({}).then(resolve, err => resolve([])));

// ---------- A. history-db CRUD ----------
test('P5-A1 history-db adds and lists records newest first', async t => {
  const { api } = historyContext(t);
  const created = await api.addRecord({ title: '第一条', platform: 'ChatGPT', markdown: '# A' });
  assert.match(created.id, /^rec_\d+_[a-z0-9]+$/);
  assert.equal(created.starred, false);
  assert.deepEqual(Array.from(created.tags), []);
  assert.ok(created.timestamp > 0);
  await api.addRecord({ title: '第二条', platform: 'DeepSeek', markdown: '# B' });
  const list = await api.listRecords({});
  assert.equal(list.length, 2);
  assert.equal(list[0].title, '第二条', 'newest first');
});

test('P5-A2 history-db update, delete and clearAll round-trip', async t => {
  const { api } = historyContext(t, { store: {} });
  await api.importRecords(RECORDS, 'overwrite');
  const starred = await api.updateRecord('rec_2', { starred: false, tags: ['重命名'] });
  assert.equal(starred.starred, false);
  assert.deepEqual(Array.from(starred.tags), ['重命名']);
  await api.deleteRecord('rec_1');
  let list = await api.listRecords({});
  assert.deepEqual(list.map(r => r.id).sort(), ['rec_2', 'rec_3']);
  await api.clearAll();
  list = await api.listRecords({});
  assert.equal(list.length, 0);
});

test('P5-A3 history-db filters by platform, star, tag and keyword together', async t => {
  const { api } = historyContext(t, { store: {} });
  await api.importRecords(RECORDS, 'overwrite');
  assert.deepEqual((await api.listRecords({ platform: 'ChatGPT' })).map(r => r.id).sort(), ['rec_1', 'rec_3']);
  assert.deepEqual((await api.listRecords({ starredOnly: true })).map(r => r.id), ['rec_2']);
  assert.deepEqual((await api.listRecords({ tag: '数据库' })).map(r => r.id).sort(), ['rec_2', 'rec_3']);
  assert.deepEqual((await api.listRecords({ query: '索引' })).map(r => r.id), ['rec_2']);
  assert.deepEqual((await api.listRecords({ platform: 'ChatGPT', tag: '数据库' })).map(r => r.id), ['rec_3']);
  assert.deepEqual((await api.listRecords({ starredOnly: true, tag: '性能' })).map(r => r.id), ['rec_2']);
  assert.equal((await api.listRecords({ platform: 'ChatGPT', starredOnly: true })).length, 0);
  const paged = await api.listRecords({ limit: 1, offset: 1 });
  assert.equal(paged.length, 1);
  assert.equal(paged[0].id, 'rec_2', 'offset applies after time sort');
});

test('P5-A4 legacy storage.local history migrates once and is marked', async t => {
  const legacy = [{ title: '旧记录', platform: 'Kimi', time: '2026-11-01 09:00', markdown: '# 旧' }];
  const { api, store } = historyContext(t, { store: { history: JSON.stringify(legacy) } });
  const result = await api.migrateLegacy();
  assert.equal(result.migrated, true);
  assert.equal(result.imported, 1);
  assert.equal(store.historyMigratedV1, true);
  const list = await api.listRecords({});
  assert.equal(list.length, 1);
  assert.equal(list[0].title, '旧记录');
  assert.equal(list[0].platform, 'Kimi');
  const again = await api.migrateLegacy();
  assert.equal(again.migrated, false);
  assert.equal(again.already, true);
});

test('P5-A5 IndexedDB-unavailable fallback still stores via storage.local and caps at 50', async t => {
  const { api, store } = historyContext(t, { noIdb: true, store: {} });
  await api.addRecord({ title: '回退记录', platform: 'Gemini', markdown: '# 回退' });
  const list = await api.listRecords({});
  assert.equal(list.length, 1);
  assert.equal(list[0].platform, 'Gemini');
  assert.equal(api.isFallback(), true);
  assert.equal(JSON.parse(store.history).length, 1);
  for (let i = 0; i < 60; i++) await api.addRecord({ title: '批量 ' + i, platform: 'Poe', markdown: 'x' });
  const capped = JSON.parse(store.history);
  assert.ok(capped.length <= api.LEGACY_LIMIT, 'storage.local fallback caps at 50, got ' + capped.length);
});

test('P5-A6 exportAll and importRecords merge dedupes by id', async t => {
  const { api } = historyContext(t, { store: {} });
  await api.importRecords([RECORDS[0]], 'overwrite');
  const merged = await api.importRecords([RECORDS[0], RECORDS[1]], 'merge');
  assert.equal(merged.mode, 'merge');
  assert.equal(merged.imported, 1, 'only the new id is imported');
  const all = await api.exportAll();
  assert.deepEqual(all.map(r => r.id).sort(), ['rec_1', 'rec_2']);
});

// ---------- B. collection export ----------
test('P5-B1 composeCollectionMarkdown keeps per-record provenance and order', t => {
  const { api } = historyContext(t);
  const md = api.composeCollectionMarkdown(RECORDS.map(api.normalizeRecord));
  assert.ok(md.startsWith('# ChatSavor 跨对话合集'));
  assert.ok(md.includes('## 1. 注意力机制'));
  assert.ok(md.includes('> 来源：ChatGPT · 2026-11-20 10:00 · https://chatgpt.com/c/1'));
  assert.ok(md.includes('# 索引\n\n内容 B'));
  assert.ok(md.indexOf('注意力机制') < md.indexOf('索引优化'), 'selection order preserved');
});

test('P5-B2 collectionIndex builds a linked index plus one entry per record', t => {
  const { api } = historyContext(t);
  const index = api.collectionIndex(RECORDS.map(api.normalizeRecord));
  assert.ok(index.markdown.startsWith('# 合集目录索引'));
  assert.ok(index.markdown.includes('共 3 条记录'));
  assert.equal(index.entries.length, 3);
  assert.match(index.entries[0].name, /^01_.*\.md$/);
  assert.match(index.entries[1].name, /^02_.*\.md$/);
  assert.equal(index.entries[1].markdown, RECORDS[1].markdown);
  assert.equal(index.entries[2].markdown, RECORDS[2].markdown);
  assert.ok(index.markdown.includes('01_'), 'index links numbered notes');
});

test('P5-B3 composeCollectionHtml escapes record content', t => {
  const { api } = historyContext(t);
  const html = api.composeCollectionHtml([api.normalizeRecord({ id: 'x', title: '<script>x</script>', markdown: '<b>raw</b>' })]);
  assert.ok(html.includes('&lt;script&gt;'), 'title escaped');
  assert.ok(!html.includes('<script>x</script>'));
  assert.ok(html.includes('&lt;b&gt;raw&lt;/b&gt;'));
});

test('P5-B4 EPUB and ZIP collection artifacts are structurally valid', async t => {
  const { api } = historyContext(t);
  const p = page(t);
  const records = RECORDS.map(api.normalizeRecord);
  const markdown = api.composeCollectionMarkdown(records, { title: 'ChatSavor 跨对话合集' });
  const result = p.epub.buildEpubBlob(markdown, { title: 'ChatSavor 跨对话合集', platform: 'ChatSavor', date: '2026-12-01', url: '' });
  assert.match(result.filename, /\.epub$/);
  assert.ok(result.chapters.length >= 1);
  assert.ok(result.blob && result.blob.size > 0);

  const index = api.collectionIndex(records);
  const entries = [{ name: '00_合集索引.md', data: index.markdown }].concat(index.entries.map(e => ({ name: e.name, data: e.markdown })));
  const zip = p.zip.pack(entries, 'application/zip');
  assert.ok(zip && zip.size > 0);
  const bytes = await new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(zip);
  });
  const names = [];
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const size = bytes.readUInt32LE(offset + 18);
    names.push(bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8'));
    offset = offset + 30 + nameLength + extraLength + size;
  }
  assert.equal(names.length, 4, 'index + three records, got ' + names.join(','));
  assert.equal(names[0], '00_合集索引.md');
  assert.match(names[1], /^01_.*\.md$/);
  assert.match(names[3], /^03_.*\.md$/);
});

// ---------- C. core.js integration ----------
test('P5-C1 saveHistory prefers the history DB and records provenance', async t => {
  const p = page(t);
  assert.ok(p.db, 'history DB global available');
  p.core.showPreviewModal('# 标题\n\n正文', { mode: 'conversation' });
  await flush(4);
  const called = [];
  p.w.ChatSavorHistoryDB.addRecord = record => { called.push(record); return Promise.resolve(record); };
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const mdBtn = Array.from(shadow.querySelectorAll('.modal-footer button')).find(b => b.textContent === '.md');
  p.w.URL.createObjectURL = () => 'blob:x';
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function () {};
  mdBtn.click();
  await new Promise(r => setTimeout(r, 20));
  await flush(6);
  assert.equal(called.length, 1, 'one record queued');
  assert.equal(called[0].mode, 'conversation');
  assert.equal(called[0].platform, 'ChatGPT');
  assert.ok(called[0].sourceUrl.includes('chatgpt.com'));
});

test('P5-C2 saveHistory keeps the storage.local contract when the DB is absent', async t => {
  const p = page(t);
  delete p.w.ChatSavorHistoryDB;
  p.core.showPreviewModal('# 标题\n\n正文', { mode: 'single' });
  await flush(4);
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const mdBtn = Array.from(shadow.querySelectorAll('.modal-footer button')).find(b => b.textContent === '.md');
  p.w.URL.createObjectURL = () => 'blob:x';
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function () {};
  mdBtn.click();
  await new Promise(r => setTimeout(r, 20));
  await flush(8);
  const raw = p.store.history;
  assert.ok(raw, 'legacy history written');
  const list = JSON.parse(raw);
  assert.equal(list.length, 1);
  assert.ok(list[0].title, 'legacy entry carries a title');
  assert.equal(list[0].markdown, '# 标题\n\n正文');
});

// ---------- D. options page ----------
test('P5-D1 options page exposes the knowledge-base controls and script order', async t => {
  const { document } = optionsPage(t);
  ['historySearch', 'historyPlatform', 'historyTag', 'historyStarred', 'clearHistory', 'historyCount',
    'historyCollectionBar', 'collectionMd', 'collectionHtml', 'collectionEpub', 'collectionZip',
    'exportBackup', 'importBackupMerge', 'importBackupOverwrite', 'backupFile']
    .forEach(id => assert.ok(document.getElementById(id), 'missing #' + id));
  const scripts = Array.from(document.querySelectorAll('script'), node => node.getAttribute('src'));
  assert.ok(scripts.indexOf('../lib/history-db.js') !== -1, 'history-db loaded in options');
  assert.ok(scripts.indexOf('../lib/history-db.js') < scripts.indexOf('options.js'), 'history-db before options.js');
  assert.ok(scripts.indexOf('../lib/epub-builder.js') < scripts.indexOf('options.js'), 'epub before options.js');
  await flush(14);
});

test('P5-D2 options renders records with star, checkbox, tags and collection bar', async t => {
  const { w, document } = optionsPage(t, { store: { history: JSON.stringify(RECORDS) } });
  w.ChatSavorOptions.renderHistory('');
  await flush(16);
  assert.equal(document.querySelectorAll('.history-item').length, 3, 'three records rendered');
  assert.equal(document.querySelectorAll('.history-check').length, 3);
  const stars = Array.from(document.querySelectorAll('.history-star'), node => node.textContent);
  assert.deepEqual(stars, ['☆', '★', '☆']);
  assert.equal(document.getElementById('historyCount').textContent, '共 3 条记录');
  assert.equal(document.getElementById('historySelectedCount').textContent, '已勾选 0 条');
  assert.equal(document.getElementById('collectionMd').disabled, true);
  assert.equal(document.querySelectorAll('.history-tag').length, 3, 'tags rendered (2 + 1)');
  await flush(16);
});

test('P5-D3 options keyword / platform / starred filters narrow the list', async t => {
  const { w, document } = optionsPage(t, { store: { history: JSON.stringify(RECORDS) } });
  w.ChatSavorOptions.renderHistory('');
  await flush(16);
  assert.equal(document.querySelectorAll('.history-item').length, 3);
  document.getElementById('historySearch').value = '索引';
  document.getElementById('historySearch').dispatchEvent(new w.Event('input'));
  await flush(16);
  assert.equal(document.querySelectorAll('.history-item').length, 1, 'keyword filter');
  document.getElementById('historySearch').value = '';
  document.getElementById('historySearch').dispatchEvent(new w.Event('input'));
  await flush(16);
  document.getElementById('historyPlatform').value = 'ChatGPT';
  document.getElementById('historyPlatform').dispatchEvent(new w.Event('change'));
  await flush(16);
  assert.equal(document.querySelectorAll('.history-item').length, 2, 'platform filter');
  document.getElementById('historyPlatform').value = '';
  document.getElementById('historyPlatform').dispatchEvent(new w.Event('change'));
  await flush(16);
  document.getElementById('historyStarred').checked = true;
  document.getElementById('historyStarred').dispatchEvent(new w.Event('change'));
  await flush(16);
  assert.equal(document.querySelectorAll('.history-item').length, 1, 'starred filter');
  assert.equal(document.querySelector('.history-title').textContent, '索引优化');
  await flush(16);
});

test('P5-D4 options collection bar activates on selection and exports .md/.zip', async t => {
  const { w, document, downloads } = optionsPage(t, { store: { history: JSON.stringify(RECORDS) } });
  w.ChatSavorOptions.renderHistory('');
  await flush(16);
  const checks = document.querySelectorAll('.history-check');
  assert.equal(checks.length, 3);
  checks[0].checked = true; checks[0].dispatchEvent(new w.Event('change'));
  checks[1].checked = true; checks[1].dispatchEvent(new w.Event('change'));
  assert.match(document.getElementById('historySelectedCount').textContent, /^已勾选 2 条 · \d+ 字（约 \d+ 分钟）$/);
  assert.equal(document.getElementById('collectionMd').disabled, false);
  document.getElementById('collectionMd').click();
  await flush(18);
  assert.ok(downloads.some(name => /ChatSavor_合集_\d{4}-\d{2}-\d{2}\.md$/.test(name)), 'md download: ' + downloads.join(','));
  document.getElementById('collectionZip').click();
  await flush(18);
  assert.ok(downloads.some(name => /ChatSavor_合集_\d{4}-\d{2}-\d{2}\.zip$/.test(name)), 'zip download: ' + downloads.join(','));
});

test('P5-D5 options star toggle and tag edit persist through the database', async t => {
  const { w, document } = optionsPage(t, { store: { history: JSON.stringify(RECORDS) } });
  w.ChatSavorOptions.renderHistory('');
  await flush(16);
  const firstBox = document.querySelector('.history-item');
  const firstTitle = firstBox.querySelector('.history-title').textContent;
  const firstId = RECORDS.filter(r => r.title === firstTitle)[0].id;
  const firstStar = firstBox.querySelector('.history-star');
  assert.ok(firstStar, 'star button rendered');
  firstStar.click();
  await flush(18);
  let list = await listDb(w);
  const first = list.filter(r => r.id === firstId)[0];
  assert.ok(first, 'record still present');
  assert.equal(first.starred, true, 'star persisted for ' + firstTitle);
  const tagInput = firstBox.querySelector('.history-tag-edit');
  tagInput.value = '重点, 复习';
  tagInput.dispatchEvent(new w.Event('change'));
  await flush(18);
  list = await listDb(w);
  const again = list.filter(r => r.id === firstId)[0];
  assert.deepEqual(Array.from(again.tags), ['重点', '复习']);
  await flush(16);
});

test('P5-D6 backup export packs every source and import merges by id', async t => {
  const { w, store, downloads, options } = optionsPage(t, { store: { history: JSON.stringify([RECORDS[0]]) } });
  store.prefs = JSON.stringify({ frontmatter: true, theme: 'dark' });
  store.multiQaPrefs = JSON.stringify({ qaStyle: 'heading' });
  store.customRules = JSON.stringify([{ hostPattern: 'chat.example.com', responseSelector: '.a' }]);
  store.exportProfiles = JSON.stringify([{ id: 'custom_1', name: '我的', prefs: {} }]);
  await flush(12);
  const payload = await new Promise((resolve, reject) => {
    const OriginalBlob = w.Blob;
    w.Blob = function (parts, opts) {
      resolve({ text: parts.join(''), type: opts && opts.type });
      return new OriginalBlob(parts, opts);
    };
    try { options.exportBackup(); } catch (error) { reject(error); }
  });
  assert.match(payload.type, /application\/json/);
  const backup = JSON.parse(payload.text);
  assert.equal(backup.backupVersion, 1);
  assert.ok(backup.exportedAt);
  assert.equal(backup.prefs.theme, 'dark');
  assert.equal(backup.multiQaPrefs.qaStyle, 'heading');
  assert.equal(backup.customRules.length, 1);
  assert.equal(backup.exportProfiles.length, 1);
  assert.equal(backup.history.length, 1, 'migrated history included');
  assert.ok(downloads.some(name => /^chatsavor-backup-\d{4}-\d{2}-\d{2}\.json$/.test(name)));

  const result = await options.applyBackup({ backupVersion: 1, history: [RECORDS[0], RECORDS[1]], prefs: { theme: 'light' } }, 'merge');
  assert.equal(result.mode, 'merge');
  const merged = await listDb(w);
  assert.equal(merged.length, 2, 'merge keeps existing and adds new, got ' + merged.length);
  await flush(16);
});

test('P5-D7 backup import rejects invalid JSON and overwrite replaces history', async t => {
  const { w, document, store } = optionsPage(t, { store: { history: JSON.stringify(RECORDS) } });
  await flush(12);
  const file = new w.File(['{not json'], 'bad.json', { type: 'application/json' });
  const input = document.getElementById('backupFile');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new w.Event('change'));
  await flush(18);
  assert.match(document.getElementById('status').textContent, /不是合法 JSON/);
  const untouched = await listDb(w);
  assert.equal(untouched.length, 3, 'history untouched after bad import');

  const good = await w.ChatSavorOptions.applyBackup({ history: [RECORDS[2]] }, 'overwrite');
  assert.equal(good.mode, 'overwrite');
  const after = await listDb(w);
  assert.equal(after.length, 1);
  assert.equal(after[0].id, 'rec_3');
  assert.equal(JSON.parse(store.history).length, 3, 'legacy storage copy is not the source of truth');
  await flush(16);
});
