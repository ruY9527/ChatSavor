// Phase 1 regression: split ZIP assets, batch vault write, Shift range, metadata chips.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

// ---------- harness ----------
function page(t, html, options = {}) {
  const dom = new JSDOM('<!doctype html><html><head><title>Ext - ChatGPT</title></head><body><main>' + html + '</main></body></html>', {
    url: 'https://chatgpt.com/c/ext-test', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  t.after(() => w.close());
  const store = { prefs: JSON.stringify(options.prefs || {}), multiQaPrefs: JSON.stringify(options.multiPrefs || {}) };
  const sent = [];
  if (options.chrome !== false) {
    w.chrome = {
      storage: {
        local: {
          get(key, callback) { callback({ [key]: store[key] }); },
          set(values, callback) { Object.assign(store, values); if (callback) callback(); },
        },
        onChanged: { addListener() {} },
      },
      runtime: {
        lastError: null,
        onMessage: { addListener() {}, removeListener() {} },
        sendMessage(message, callback) {
          sent.push(message);
          const reply = options.sendMessage ? options.sendMessage(message) : { ok: true };
          if (callback) callback(reply);
          return Promise.resolve(reply);
        },
      },
    };
  }
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  const document = w.document;
  const adapter = {
    platform: 'chatgpt',
    getTurns() { return [...document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: element.dataset.thinking || '' }; },
  };
  w.ChatSavorBridge.register(adapter);
  return { w, document, adapter, store, sent, model: w.ChatSavorMultiQAModel, picker: w.ChatSavorMultiQAPicker, core: w.ChatSavorCore };
}

const shadowOf = p => p.document.querySelector('.ai-saver-multiqa-host').shadowRoot;
const click = (p, selector) => shadowOf(p).querySelector(selector).click();
const search = (p, value) => {
  const input = shadowOf(p).querySelector('.mqa-search');
  input.value = value;
  input.dispatchEvent(new p.w.Event('input'));
};
const checks = p => [...shadowOf(p).querySelectorAll('.mqa-check')].map(node => node.checked);
const strip = p => p.document.querySelector('.ai-saver-multiqa-host');

function downloads(p) {
  const list = [];
  p.w.URL.createObjectURL = blob => {
    const url = 'blob:ext-' + (list.length + 1);
    list.push({ blob, url });
    return url;
  };
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function () {
    const item = list.find(entry => entry.url === this.href);
    if (item) item.filename = this.download;
  };
  return list;
}

function zipEntries(bytes) {
  const files = {};
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files[name] = bytes.subarray(start, start + size);
    offset = start + size;
  }
  return files;
}

function readBlob(p, blob) {
  return new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}

// 1x1 transparent PNG.
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');

// Fake asset fetcher so the model's own pipeline is exercised end to end.
function stubAssets(p, responses) {
  const calls = [];
  p.w.ChatSavorAssets.collectAndFetchAssets = markdown => {
    calls.push(markdown);
    const urls = [...markdown.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(match => match[1]).filter(url => /^https?:/.test(url));
    if (!urls.length) return Promise.resolve({ markdown, assets: [], stats: { total: 0, fetched: 0, failed: 0 } });
    let text = markdown;
    const assets = [];
    urls.forEach(url => {
      if (!responses[url]) return;
      const name = 'fig_' + String(assets.length + 1).padStart(2, '0') + '.png';
      assets.push({ name, path: 'assets/' + name, bytes: responses[url], mimeType: 'image/png', originalUrl: url });
      text = text.split(url).join('./assets/' + name);
    });
    return Promise.resolve({ markdown: text, assets, stats: { total: urls.length, fetched: assets.length, failed: urls.length - assets.length } });
  };
  return calls;
}

// ---------- Phase 1A: split ZIP with offline assets ----------
test('P1 sync buildSplitZip keeps its original signature, output shape and download contract', async t => {
  const p = page(t, '<div data-role="user">Q1</div><div data-role="assistant" data-md="A1">A1</div>');
  const list = downloads(p);
  const result = p.model.buildSplitZip([{ question: 'Q1', answer: 'A1' }]);
  assert.equal(typeof p.model.buildSplitZipAsync, 'function');
  assert.equal(list.length, 1);
  assert.equal(list[0].filename, result.filename);
  assert.match(result.filename, /_multi-qa_1items\.zip$/);
  assert.deepEqual(Object.keys(result).sort(), ['blob', 'filename']);
  const files = zipEntries(await readBlob(p, result.blob));
  assert.deepEqual(Object.keys(files), ['00_目录索引.md', '01_Q1.md']);
});

test('P1 async split ZIP bundles offline assets, prefixes them per group and dedupes a shared image', async t => {
  const shared = 'https://cdn.example.com/shared.png';
  const second = 'https://cdn.example.com/two.png';
  const html = `<div data-role="assistant" data-md="![a](${shared})">A1</div>` +
    `<div data-role="assistant" data-md="![b](${shared})\n\n![c](${second})">A2</div>`;
  const p = page(t, html);
  const list = downloads(p);
  const calls = stubAssets(p, { [shared]: PNG, [second]: PNG });
  const result = await p.model.buildSplitZipAsync([{ question: 'Q one', answer: `![a](${shared})` }, { question: 'Q two', answer: `![b](${shared})\n\n![c](${second})` }]);

  assert.equal(calls.length, 2, 'one collect call per selected item');
  assert.equal(list.length, 1);
  assert.equal(list[0].filename, result.filename);
  assert.match(result.filename, /_multi-qa_2items\.zip$/);
  // The shared URL is rewritten before the second pass, so it is only fetched once.
  assert.equal(result.stats.total, 2);
  assert.equal(result.stats.fetched, 2);
  assert.equal(result.stats.failed, 0);
  assert.equal(result.entriesCount, 5, 'index + two notes + two deduped assets');

  const files = zipEntries(await readBlob(p, result.blob));
  const names = Object.keys(files);
  assert.deepEqual(names, ['00_目录索引.md', '01_Q one.md', '02_Q two.md', 'assets/qa01_fig_01.png', 'assets/qa02_fig_01.png']);
  assert.equal(files[names[3]].toString('hex'), PNG.toString('hex'), 'asset bytes survive the pack');
  assert.match(files[names[1]].toString('utf8'), /\.\/assets\/qa01_fig_01\.png/);
  const noteTwo = files[names[2]].toString('utf8');
  assert.match(noteTwo, /\.\/assets\/qa01_fig_01\.png/, 'shared URL reuses the first group path');
  assert.match(noteTwo, /\.\/assets\/qa02_fig_01\.png/);
  assert.doesNotMatch(noteTwo, /https:\/\/cdn\.example\.com/);
});

test('P1 async split ZIP honours bundleAssets:false, frontmatter and rejects empty input', async t => {
  const p = page(t, '<div data-role="assistant" data-md="A1">A1</div>', { prefs: { frontmatter: true } });
  downloads(p);
  const calls = stubAssets(p, { 'https://cdn.example.com/x.png': PNG });
  const plain = await p.model.buildSplitZipAsync([{ question: 'Q', answer: 'A' }], { bundleAssets: false });
  assert.equal(calls.length, 0, 'no asset pass when disabled');
  assert.equal(plain.stats.total + plain.stats.fetched + plain.stats.failed, 0);
  const files = zipEntries(await readBlob(p, plain.blob));
  assert.deepEqual(Object.keys(files), ['00_目录索引.md', '01_Q.md']);
  assert.match(files['01_Q.md'].toString('utf8'), /^---\ntitle: "Q"/);
  await assert.rejects(() => p.model.buildSplitZipAsync([]), /至少选择/);
});

test('P1 async split ZIP reports failed downloads without dropping the note or the URL', async t => {
  const good = 'https://cdn.example.com/ok.png';
  const bad = 'https://cdn.example.com/broken.png';
  const p = page(t, '<div data-role="assistant">A</div>');
  downloads(p);
  stubAssets(p, { [good]: PNG, [bad]: null });
  const result = await p.model.buildSplitZipAsync([{ question: 'Q', answer: `![ok](${good})\n\n![bad](${bad})` }]);
  assert.equal(result.stats.total, 2);
  assert.equal(result.stats.fetched, 1);
  assert.equal(result.stats.failed, 1);
  const files = zipEntries(await readBlob(p, result.blob));
  const note = files['01_Q.md'].toString('utf8');
  assert.match(note, /\.\/assets\/qa01_fig_01\.png/);
  assert.match(note, /broken\.png/, 'unreachable image keeps its original reference');
});

// ---------- Phase 1B: batch vault write ----------
function dirHandle(name) {
  const dirs = new Map();
  const files = new Map();
  return {
    name, dirs, files,
    async getDirectoryHandle(segment, opts) {
      assert.ok(!/\.\.|\\/.test(segment), 'traversal segment rejected: ' + segment);
      if (!dirs.has(segment)) {
        assert.ok(opts && opts.create, 'nested dir requires create');
        dirs.set(segment, dirHandle(segment));
      }
      return dirs.get(segment);
    },
    async getFileHandle(fileName) {
      return {
        name: fileName,
        async createWritable() {
          return { async write(data) { files.set(fileName, data); }, async close() {} };
        },
      };
    },
  };
}

function vaultPage(t) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  dom.window.eval(read('src/lib/fs-vault.js'));
  return dom.window.ChatSavorFsVault;
}

test('P1 writeBatchToDirectory writes nested files, filters traversal and preserves bytes', async t => {
  const vault = vaultPage(t);
  const handle = dirHandle('Vault');
  const result = await vault.writeBatchToDirectory(handle, 'Notes/AI', [
    { relativePath: '01_a.md', data: 'alpha' },
    { relativePath: 'assets/qa01_fig_01.png', data: PNG },
    { relativePath: '../../escape.md', data: 'nope' },
    { relativePath: '.', data: 'skip' },
  ]);
  assert.equal(result.written, 3);
  assert.deepEqual(Array.from(result.files), ['01_a.md', 'assets/qa01_fig_01.png', 'escape.md']);
  const notes = handle.dirs.get('Notes').dirs.get('AI');
  assert.equal(notes.files.get('01_a.md'), 'alpha');
  assert.equal(notes.dirs.get('assets').files.get('qa01_fig_01.png').length, PNG.length);
  assert.ok(notes.files.has('escape.md'), 'traversal segments are stripped, not followed');
  assert.equal(handle.files.size, 0, 'nothing written outside the target directory');
  const empty = await vault.writeBatchToDirectory(handle, '', []);
  assert.equal(empty.written, 0);
  assert.equal(empty.files.length, 0);
  await assert.rejects(() => vault.writeBatchToDirectory(null, '', []), /no root handle/);
});

function backgroundContext(t, options = {}) {
  const messages = [];
  const created = [];
  const store = {};
  const state = { handle: null };
  const context = vm.createContext({
    URL, console: { warn() {}, error() {}, log() {} }, setTimeout, clearTimeout, Promise, Uint8Array, atob,
    chrome: {
      runtime: {
        getManifest: () => manifest,
        getURL: p => 'chrome-extension://id/' + p,
        onInstalled: { addListener() {} }, onStartup: { addListener() {} },
        onMessage: { addListener: fn => messages.push(fn) },
      },
      tabs: { query: async () => [], create: info => created.push(info), onUpdated: { addListener() {} }, onRemoved: { addListener() {} } },
      storage: { session: { set(obj, cb) { Object.assign(store, obj); if (cb) cb(); }, remove() {} } },
      scripting: { executeScript: async () => [] },
    },
  });
  vm.runInContext(read('src/connection.js'), context);
  vm.runInContext(read('src/lib/fs-vault.js'), context);
  vm.runInContext(read('src/background.js'), context);
  if (options.noHandle !== true) context.ChatSavorFsVault.getDirectoryHandle = async () => state.handle;
  return { context, messages, created, store, state, onMessage: messages[messages.length - 1] };
}

test('P1 background batch write uses the shared permission gate and writes silently when granted', async t => {
  const bg = backgroundContext(t);
  bg.state.handle = Object.assign(dirHandle('Vault'), { queryPermission: async () => 'granted' });
  let response = null;
  bg.onMessage({
    type: 'CHATSAVOR_WRITE_VAULT_BATCH', subDir: 'Notes',
    files: [{ relativePath: '01_a.md', data: 'alpha' }, { relativePath: 'assets/f.png', base64: PNG.toString('base64') }],
  }, {}, r => { response = r; });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(response.mode, 'silent');
  assert.equal(response.ok, true);
  assert.equal(response.written, 2);
  const notes = bg.state.handle.dirs.get('Notes');
  assert.equal(notes.files.get('01_a.md'), 'alpha');
  assert.equal(notes.dirs.get('assets').files.get('f.png').length, PNG.length);
  assert.equal(bg.created.length, 0, 'granted permission never opens the writer page');
});

test('P1 background batch write falls back to the writer page and stores a batch payload', async t => {
  const bg = backgroundContext(t);
  bg.state.handle = Object.assign(dirHandle('Vault'), { queryPermission: async () => 'prompt' });
  let response = null;
  bg.onMessage({ type: 'CHATSAVOR_WRITE_VAULT_BATCH', subDir: 'Notes', files: [{ relativePath: 'a.md', data: 'x' }] }, {}, r => { response = r; });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(response.mode, 'prompt');
  assert.ok(response.token.startsWith('vault_'));
  assert.ok(bg.created.some(info => info.url.includes('writer.html?id=')));
  const queued = bg.store[response.token];
  assert.equal(queued.mode, 'batch');
  assert.equal(queued.subDir, 'Notes');
  assert.equal(queued.files.length, 1);
});

test('P1 background batch write also prompts when no handle exists at all', async t => {
  const bg = backgroundContext(t, { noHandle: true });
  let response = null;
  bg.onMessage({ type: 'CHATSAVOR_WRITE_VAULT_BATCH', files: [] }, {}, r => { response = r; });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(response.mode, 'prompt');
  assert.ok(bg.created.some(info => info.url.includes('writer.html?id=')));
});

test('P1 writer page handles a batch payload and keeps the single-bundle path intact', async t => {
  const html = read('src/export/writer.html');
  const dom = new JSDOM(html, { url: 'chrome-extension://id/src/export/writer.html?id=batch_1', runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  t.after(() => w.close());
  const handle = Object.assign(dirHandle('Vault'), { requestPermission: async () => 'granted', queryPermission: async () => 'granted' });
  const session = {
    batch_1: { mode: 'batch', subDir: 'Notes', files: [{ relativePath: '01_a.md', data: 'alpha' }] },
  };
  w.chrome = {
    storage: { session: {
      get(key, cb) { cb({ [Object.keys(key)[0]]: session[Object.keys(key)[0]] || null }); },
      remove(key) { delete session[key]; },
    } },
  };
  w.eval(read('src/lib/fs-vault.js'));
  w.ChatSavorFsVault.getDirectoryHandle = async () => handle;
  w.ChatSavorFsVault.saveDirectoryHandle = async () => true;
  w.eval(read('src/export/writer.js'));
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(w.document.getElementById('hint').textContent, /共 1 个文件/);
  w.document.getElementById('primary').dispatchEvent(new w.Event('click'));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(handle.dirs.get('Notes').files.get('01_a.md'), 'alpha');
  assert.match(w.document.getElementById('status').textContent, /已写入 1 个文件/);
  assert.equal(session.batch_1, undefined, 'queued payload is cleared after writing');
});

// ---------- Phase 1C: metadata, chips, Shift range ----------
test('P1 collectQAItems attaches code, math and image metadata without extracting', t => {
  const html = `
    <div data-role="user">Q1</div><div data-role="assistant">plain answer</div>
    <div data-role="user">Q2</div><div data-role="assistant"><pre><code>x=1</code></pre>code text</div>
    <div data-role="user">Q3</div><div data-role="assistant"><span class="katex">a+b</span>math text</div>
    <div data-role="user">Q4</div><div data-role="assistant">image text<img src="data:image/png;base64,AA"></div>
    <div data-role="user">Q5</div><div data-role="assistant">$$E=mc^2$$</div>`;
  const p = page(t, html);
  const items = p.model.collectQAItems(p.adapter);
  assert.equal(items.length, 5);
  assert.deepEqual(Array.from(items, item => item.hasCode), [false, true, false, false, false]);
  assert.deepEqual(Array.from(items, item => item.hasMath), [false, false, true, false, true]);
  assert.deepEqual(Array.from(items, item => item.hasImage), [false, false, false, true, false]);
  items.forEach(item => assert.equal(item.selected, true, 'selection state untouched by metadata'));
});

test('P1 filter chips intersect with search and expose live counts', t => {
  const html = `
    <div data-role="user">Alpha</div><div data-role="assistant"><pre><code>code one</code></pre></div>
    <div data-role="user">Beta</div><div data-role="assistant"><span class="katex">math</span></div>
    <div data-role="user">Gamma</div><div data-role="assistant"><span class="thinking">t</span>plain</div>`;
  const p = page(t, html);
  p.picker.open(p.adapter);
  const labels = [...shadowOf(p).querySelectorAll('.chip')].map(chip => chip.textContent);
  assert.deepEqual(labels, ['全部3', '已选3', '含思考1', '含公式1', '含代码1']);
  assert.equal(shadowOf(p).querySelector('.chip.active').textContent, '全部3');

  click(p, '[data-filter="code"]');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 1);
  assert.equal(shadowOf(p).querySelector('.chip.active').textContent, '含代码1');
  assert.equal(shadowOf(p).querySelector('.mqa-item .mqa-question').textContent, 'Alpha');

  search(p, 'beta');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 0, 'chip and search intersect');

  click(p, '[data-filter="math"]');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 1);
  assert.equal(shadowOf(p).querySelector('.mqa-question').textContent, 'Beta');

  search(p, '');
  click(p, '[data-filter="selected"]');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 3);
  assert.equal(shadowOf(p).querySelector('[data-filter="selected"]').getAttribute('aria-pressed'), 'true');
  click(p, '[data-filter="all"]');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 3);
});

test('P1 card badges surface math, code and images without disturbing existing badges', t => {
  const html = `
    <div data-role="user">Q1</div><div data-role="assistant"><pre><code>x</code></pre>one</div>
    <div data-role="user">Q2</div><div data-role="assistant"><span class="katex">y</span>two</div>
    <div data-role="user">Q3</div><div data-role="assistant">three<img src="data:image/png;base64,AA"></div>`;
  const p = page(t, html);
  p.picker.open(p.adapter);
  const metas = [...shadowOf(p).querySelectorAll('.mqa-meta')].map(node => [...node.children].map(child => child.textContent));
  assert.deepEqual(metas[0], ['4 字', '含代码']);
  assert.deepEqual(metas[1], ['4 字', '含公式']);
  assert.deepEqual(metas[2], ['5 字', '含图']);
});

test('P1 Shift-click selects a visible range and anchors the next range on the new card', t => {
  const p = page(t, Array.from({ length: 5 }, (_, i) => `<div data-role="user">Q${i + 1}</div><div data-role="assistant">A${i + 1}</div>`).join(''));
  const box = index => [...shadowOf(p).querySelectorAll('.mqa-check')][index];
  const shift = index => box(index).dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  p.picker.open(p.adapter);
  click(p, '.mqa-clear');
  assert.deepEqual(checks(p), [false, false, false, false, false]);

  box(1).dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(checks(p), [false, true, false, false, false]);

  shift(3);
  assert.deepEqual(checks(p), [false, true, true, true, false], 'range covers visible cards 2..4');

  // The range toggle follows the clicked card, and that card becomes the new anchor.
  shift(0);
  assert.deepEqual(checks(p), [true, true, true, true, false]);
  shift(4);
  assert.deepEqual(checks(p), [true, true, true, true, true], 'anchor moved to card 1');
});

test('P1 Shift-click range is limited to the currently visible filtered cards', t => {
  const html = `
    <div data-role="user">Q1</div><div data-role="assistant"><pre><code>a</code></pre></div>
    <div data-role="user">Q2</div><div data-role="assistant">plain</div>
    <div data-role="user">Q3</div><div data-role="assistant"><pre><code>b</code></pre></div>
    <div data-role="user">Q4</div><div data-role="assistant"><pre><code>c</code></pre></div>`;
  const p = page(t, html);
  p.picker.open(p.adapter);
  click(p, '.mqa-clear');
  click(p, '[data-filter="code"]');
  const boxes = [...shadowOf(p).querySelectorAll('.mqa-check')];
  assert.equal(boxes.length, 3);
  boxes[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  boxes[2].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  click(p, '[data-filter="all"]');
  assert.deepEqual(checks(p), [true, false, true, true], 'the hidden plain answer stays unselected');
});

test('P1 filter and Shift anchor state survive a picker round-trip', async t => {
  const html = `
    <div data-role="user">Q1</div><div data-role="assistant"><pre><code>a</code></pre>one</div>
    <div data-role="user">Q2</div><div data-role="assistant"><pre><code>b</code></pre>two</div>`;
  const p = page(t, html, { sendMessage: () => ({ ok: true, mode: 'silent', written: 2 }) });
  p.w.ChatSavorAssets.collectAndFetchAssets = markdown => Promise.resolve({ markdown, assets: [], stats: { total: 0, fetched: 0, failed: 0 } });
  p.picker.open(p.adapter);
  click(p, '.mqa-clear');
  click(p, '[data-filter="code"]');
  [...shadowOf(p).querySelectorAll('.mqa-check')][0]
    .dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  click(p, '[data-filter="selected"]');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 1, 'only the selected card remains visible');

  click(p, '.mqa-vault');
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(p.picker.isOpen(), true, 'picker reopens after the vault attempt');
  assert.equal(shadowOf(p).querySelector('.chip.active').dataset.filter, 'selected', 'filter restored');
  assert.equal(shadowOf(p).querySelectorAll('.mqa-item').length, 1);
  assert.match(shadowOf(p).querySelector('.mqa-status').textContent, /已写入本地库/);
});

// ---------- Phase 1 picker vault button ----------
test('P1 picker vault button sends one batch message with note and asset files', async t => {
  const p = page(t, '<div data-role="user">Q1</div><div data-role="assistant">A1</div>', {
    sendMessage: message => (message.type === 'CHATSAVOR_WRITE_VAULT_BATCH' ? { ok: true, mode: 'silent', written: message.files.length } : { ok: true }),
  });
  p.w.ChatSavorAssets.collectAndFetchAssets = markdown => Promise.resolve({ markdown, assets: [], stats: { total: 0, fetched: 0, failed: 0 } });
  p.picker.open(p.adapter);
  click(p, '.mqa-vault');
  await new Promise(resolve => setTimeout(resolve, 40));
  const batch = p.sent.filter(message => message.type === 'CHATSAVOR_WRITE_VAULT_BATCH');
  assert.equal(batch.length, 1);
  assert.deepEqual(Array.from(batch[0].files, file => file.relativePath), ['00_目录索引.md', '01_Q1.md']);
  assert.equal(typeof batch[0].files[1].data, 'string', 'note text travels as a string, not base64');
  assert.match(shadowOf(p).querySelector('.mqa-status').textContent, /已写入本地库：2 个文件/);
});

test('P1 picker vault button reports a prompt hand-off and a failure without closing the picker', async t => {
  let mode = 'prompt';
  const p = page(t, '<div data-role="user">Q1</div><div data-role="assistant">A1</div>', {
    sendMessage: message => (message.type === 'CHATSAVOR_WRITE_VAULT_BATCH'
      ? (mode === 'error' ? { ok: false, error: 'no permission' } : { ok: true, mode: 'prompt', token: 'vault_1' })
      : { ok: true }),
  });
  p.w.ChatSavorAssets.collectAndFetchAssets = markdown => Promise.resolve({ markdown, assets: [], stats: { total: 0, fetched: 0, failed: 0 } });
  p.picker.open(p.adapter);
  click(p, '.mqa-vault');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(p.picker.isOpen(), true);
  assert.match(shadowOf(p).querySelector('.mqa-status').textContent, /已在新标签页中打开授权页/);

  p.picker.close();
  mode = 'error';
  p.picker.open(p.adapter);
  click(p, '.mqa-vault');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(p.picker.isOpen(), true);
  assert.match(shadowOf(p).querySelector('.mqa-status').textContent, /no permission/);
});

test('P1 picker vault button is disabled with an empty selection and never fires a message', async t => {
  const p = page(t, '<div data-role="user">Q1</div><div data-role="assistant">A1</div>');
  p.picker.open(p.adapter);
  click(p, '.mqa-clear');
  assert.equal(shadowOf(p).querySelector('.mqa-vault').disabled, true);
  assert.equal(p.sent.filter(message => message.type === 'CHATSAVOR_WRITE_VAULT_BATCH').length, 0);
});

test('P1 picker keeps a single export host and no leftover page markup after the vault path', async t => {
  const p = page(t, '<div data-role="user">Q1</div><div data-role="assistant">A1</div>', {
    sendMessage: () => ({ ok: true, mode: 'silent', written: 2 }),
  });
  p.w.ChatSavorAssets.collectAndFetchAssets = markdown => Promise.resolve({ markdown, assets: [], stats: { total: 0, fetched: 0, failed: 0 } });
  p.picker.open(p.adapter);
  const before = p.document.querySelector('main').innerHTML;
  click(p, '.mqa-vault');
  assert.equal(strip(p), null, 'host removed before extraction');
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(p.document.querySelectorAll('.ai-saver-multiqa-host').length, 1);
  assert.equal(p.document.querySelector('main').innerHTML, before);
});
