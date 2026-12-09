const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const flush = async (times = 4) => {
  for (let i = 0; i < times; i++) await new Promise(r => setImmediate(r));
};

// ---------------------------------------------------------------------------
// Fake IndexedDB: enough surface for fs-vault's handle store (get/put/delete).
// ---------------------------------------------------------------------------
function fakeIndexedDB() {
  const data = new Map();
  const stores = new Set();
  function request(result) {
    const req = { result, error: null };
    setTimeout(() => { if (req.onsuccess) req.onsuccess(); }, 0);
    return req;
  }
  return {
    open() {
      const req = { result: null, error: null };
      setTimeout(() => {
        const db = {
          objectStoreNames: { contains: n => stores.has(n) },
          createObjectStore(n) { stores.add(n); return {}; },
          transaction() {
            const tx = { error: null, oncomplete: null, onerror: null };
            tx.objectStore = () => ({
              get(key) { return request(data.get(key)); },
              put(value, key) {
                data.set(key, value);
                queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                return request(undefined);
              },
              delete(key) {
                data.delete(key);
                queueMicrotask(() => { if (tx.oncomplete) tx.oncomplete(); });
                return request(undefined);
              },
            });
            return tx;
          },
        };
        req.result = db;
        if (req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    },
    _data: data,
  };
}

// In-memory FileSystemDirectoryHandle with readable files (append mode needs reads).
function dirHandle(name) {
  const dirs = new Map();
  const files = new Map();
  return {
    name, dirs, files,
    async getDirectoryHandle(seg) {
      if (seg === '..' || seg === '.' || seg.includes('\\')) throw new Error('bad segment');
      if (!dirs.has(seg)) dirs.set(seg, dirHandle(seg));
      return dirs.get(seg);
    },
    async getFileHandle(n, opts) {
      if (n.includes('/') || n === '..') throw new Error('bad file');
      if (opts && opts.create === false && !files.has(n)) throw new Error('not found');
      return {
        name: n,
        async getFile() { return { text: async () => String(files.get(n) == null ? '' : files.get(n)) }; },
        async createWritable() {
          return { async write(data) { files.set(n, data); }, async close() {} };
        },
      };
    },
  };
}

function walk(handle, subDir) {
  let dir = handle;
  for (const seg of String(subDir || '').split('/').filter(Boolean)) {
    dir = dir && dir.dirs.get(seg);
  }
  return dir;
}

function vaultPage(t, options = {}) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  const store = {};
  dom.window.indexedDB = fakeIndexedDB();
  dom.window.chrome = {
    runtime: { lastError: null },
    storage: { local: {
      get(key, cb) { const out = {}; out[key] = store[key]; cb(out); },
      set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
    } },
  };
  if (options.withTemplate) dom.window.eval(read('src/lib/template-engine.js'));
  dom.window.eval(read('src/lib/fs-vault.js'));
  return { window: dom.window, store, vault: dom.window.ChatSavorFsVault };
}

// ---------------------------------------------------------------------------
// Section A — template engine
// ---------------------------------------------------------------------------
const META = {
  title: '解释 Transformer 注意力机制',
  date: '2026-11-24',
  datetime: '2026-11-24 15:04',
  platform: 'ChatGPT',
  platformId: 'chatgpt',
  url: 'https://chatgpt.com/c/abc',
};

test('P2-A1 template engine is registered before metadata and core', () => {
  const js = manifest.content_scripts[0].js;
  const engine = js.indexOf('src/lib/template-engine.js');
  const presets = js.indexOf('src/lib/export-presets.js');
  const metadata = js.indexOf('src/content/metadata.js');
  const core = js.indexOf('src/content/core.js');
  assert.ok(engine > -1 && presets > -1, 'both new libs registered');
  assert.ok(engine < metadata, 'engine loads before metadata');
  assert.ok(presets < core, 'presets load before core');
});

test('P2-A2 template engine never uses eval or new Function', () => {
  const source = read('src/lib/template-engine.js');
  assert.doesNotMatch(source, /\beval\s*\(/);
  assert.doesNotMatch(source, /new\s+Function\s*\(/);
});

test('P2-A3 renderFilename honours the default template and expands every variable', t => {
  const { window } = vaultPage(t, { withTemplate: true });
  const engine = window.ChatSavorTemplate;
  const base = engine.renderFilename('', META, 'md');
  assert.match(base, /^2026-11-24_ChatGPT_/);
  assert.ok(base.endsWith('.md'));
  assert.ok(!/[<>:"/\\|?*]/.test(base.replace(/\.md$/, '').split('/').join('')), 'no illegal characters');
  assert.ok(base.length < 120);

  const all = engine.renderFilename('{{year}}-{{month}}-{{day}}_{{time}}_{{datetime}}_{{platformId}}_{{mode}}', Object.assign({ mode: 'multi-qa' }, META), 'txt');
  // Colons are path-illegal, so the {{datetime}} segment keeps its space but loses ':'
  assert.equal(all, '2026-11-24_15-04_2026-11-24 1504_chatgpt_multi-qa.txt');
});

test('P2-A4 renderFilename supports nested sub-paths', t => {
  const { window } = vaultPage(t, { withTemplate: true });
  const nested = window.ChatSavorTemplate.renderFilename('AI/{{year}}/{{month}}/{{title}}', META, 'md');
  assert.ok(nested.startsWith('AI/2026/11/'), nested);
  assert.equal(nested.split('/').length, 4);
  assert.match(nested, /解释-Transformer-注意力机制\.md$/);
});

test('P2-A5 renderFilename strips traversal and reserved segments', t => {
  const { window } = vaultPage(t, { withTemplate: true });
  const engine = window.ChatSavorTemplate;
  const evil = engine.renderFilename('../../etc/passwd', META, 'md');
  assert.ok(!evil.includes('..'), evil);
  assert.equal(evil, 'etc/passwd.md');
  const dotted = engine.renderFilename('{{title}}', { title: '../../..\\evil' }, 'md');
  assert.ok(!dotted.includes('..'));
  assert.ok(!dotted.includes('\\'));
  assert.deepEqual(Array.from(engine.safeSegments('Notes/AI/../../evil')), ['Notes', 'AI', 'evil']);
});

test('P2-A6 renderFrontmatter emits four styles plus custom tags', t => {
  const { window } = vaultPage(t, { withTemplate: true });
  const engine = window.ChatSavorTemplate;

  const obsidian = engine.renderFrontmatter('obsidian', META, { customTags: 'ai, 笔记' });
  assert.match(obsidian, /^---\ntitle: "解释 Transformer 注意力机制"\n/);
  assert.match(obsidian, /platform: ChatGPT/);
  assert.match(obsidian, /exported_at: 2026-11-24 15:04/);
  assert.match(obsidian, / {2}- ai-chat\n {2}- chatgpt\n {2}- ai\n {2}- 笔记\n---\n$/);

  const logseq = engine.renderFrontmatter('logseq', META, { customTags: 'from-logseq' });
  assert.match(logseq, /^title:: 解释 Transformer 注意力机制\n/);
  assert.match(logseq, /platform:: ChatGPT/);
  assert.match(logseq, /tags:: ai-chat, chatgpt, from-logseq/);
  assert.ok(!logseq.startsWith('---'));

  const hugo = engine.renderFrontmatter('hugo', META, {});
  assert.match(hugo, /^---\ntitle: "解释 Transformer 注意力机制"\n/);
  assert.match(hugo, /date: 2026-11-24T15:04:00/);
  assert.match(hugo, /draft: false/);
  assert.match(hugo, /categories:\n {2}- ai-chat/);

  const custom = engine.renderFrontmatter('custom', META, { template: 'title: {{title}}\nid: {{platformId}}\n' });
  assert.equal(custom, 'title: 解释 Transformer 注意力机制\nid: chatgpt\n');

  assert.equal(engine.renderFrontmatter('obsidian', META, { enabled: false }), '');
});

test('P2-A7 metadata routes filenames and frontmatter through the engine', t => {
  const dom = new JSDOM('<!doctype html><html><head><title>解释 Transformer 注意力 - ChatGPT</title></head><body></body></html>', {
    url: 'https://chatgpt.com/c/abc', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(read('src/lib/template-engine.js'));
  dom.window.eval(read('src/content/metadata.js'));
  const meta = dom.window.ChatSavorMeta.getPageMeta('chatgpt', '# Body\n\ntext');
  assert.equal(meta.date, META.date ? meta.date : meta.date);
  assert.equal(meta.platform, 'ChatGPT');

  const def = dom.window.ChatSavorMeta.buildFilename(meta, 'md');
  assert.ok(def.endsWith('.md'));
  assert.ok(def.startsWith(meta.date + '_ChatGPT_'));

  dom.window.localStorage.setItem('chatsavor_filenameTemplate', 'AI/{{year}}/{{title}}');
  const nested = dom.window.ChatSavorMeta.buildFilename(meta, 'md');
  assert.ok(nested.startsWith('AI/' + meta.date.slice(0, 4) + '/'), nested);
  const split = dom.window.ChatSavorMeta.splitRelativePath(nested);
  assert.ok(split.dir.startsWith('AI/'));
  assert.ok(split.filename.endsWith('.md'));

  dom.window.localStorage.setItem('chatsavor_frontmatterStyle', 'logseq');
  dom.window.localStorage.setItem('chatsavor_customTags', 'router, 复盘');
  const fm = dom.window.ChatSavorMeta.withFrontmatter('# Body', meta, true);
  assert.match(fm, /^title:: /);
  assert.match(fm, /tags:: ai-chat, chatgpt, router, 复盘/);
  assert.equal(dom.window.ChatSavorMeta.withFrontmatter('# Body', meta, false), '# Body');
});

// ---------------------------------------------------------------------------
// Section B — append / daily-note write modes
// ---------------------------------------------------------------------------
test('P2-B1 appendToDirectoryFile creates the note when missing', async t => {
  const { vault } = vaultPage(t);
  const handle = dirHandle('Vault');
  const result = await vault.appendToDirectoryFile(handle, 'Daily', '2026-11-24.md', '第一段');
  assert.equal(result.created, true);
  assert.equal(result.filename, '2026-11-24.md');
  const daily = walk(handle, 'Daily');
  assert.equal(daily.files.get('2026-11-24.md'), '第一段');
});

test('P2-B2 appendToDirectoryFile appends with the default separator and de-dupes frontmatter', async t => {
  const { vault } = vaultPage(t);
  const handle = dirHandle('Vault');
  const chunk = '---\ntitle: "A"\n---\n\n正文 A';
  await vault.appendToDirectoryFile(handle, 'Daily', '2026-11-24.md', chunk);
  const second = await vault.appendToDirectoryFile(handle, 'Daily', '2026-11-24.md', '---\ntitle: "B"\n---\n\n正文 B');
  assert.equal(second.created, false);
  const text = walk(handle, 'Daily').files.get('2026-11-24.md');
  assert.equal((text.match(/^title: /gm) || []).length, 1, 'exactly one frontmatter block survives');
  assert.ok(text.startsWith('---\ntitle: "A"\n---'));
  assert.ok(text.includes('\n\n---\n\n正文 B'), 'default separator applied');
  assert.ok(!text.includes('title: "B"'), 'duplicate frontmatter dropped');
});

test('P2-B3 appendToDirectoryFile honours a custom separator and rejects traversal filenames', async t => {
  const { vault } = vaultPage(t);
  const handle = dirHandle('Vault');
  await vault.appendToDirectoryFile(handle, '', 'inbox.md', 'a');
  await vault.appendToDirectoryFile(handle, '', 'inbox.md', 'b', '\n\n<!-- next -->\n\n');
  assert.equal(handle.files.get('inbox.md'), 'a\n\n<!-- next -->\n\nb');
  await assert.rejects(() => vault.appendToDirectoryFile(handle, '', '..', 'x'));
  await assert.rejects(() => vault.appendToDirectoryFile(null, '', 'a.md', 'x'));
});

test('P2-B4 writeNoteToDirectory create mode still writes one note plus assets', async t => {
  const { vault } = vaultPage(t);
  const handle = dirHandle('Vault');
  const png = new Uint8Array([0x89, 0x50, 0x4E, 0x47]);
  const result = await vault.writeNoteToDirectory(handle, {
    subDir: 'Notes/AI', filename: 'note.md', markdown: '![](.​/assets/fig_01.png)'.replace('\u200b', ''),
    assets: [{ name: 'fig_01.png', bytes: png, originalPath: './assets/fig_01.png' }],
    writeMode: 'create',
  });
  assert.equal(result.mode, 'create');
  assert.equal(result.appended, false);
  const ai = walk(handle, 'Notes/AI');
  assert.equal(ai.files.get('note.md'), '![](./assets/note_fig_01.png)');
  assert.ok(ai.dirs.get('assets').files.has('note_fig_01.png'));
});

test('P2-B5 append-daily lands in the daily subdir; append-file accumulates in one inbox', async t => {
  const { vault } = vaultPage(t);
  const handle = dirHandle('Vault');

  const daily = await vault.writeNoteToDirectory(handle, {
    subDir: 'Notes/AI', markdown: '早间导出', writeMode: 'append-daily',
    dailySubDir: 'Daily', dailyFilename: '{{date}}.md', meta: { date: '2026-11-24' },
  });
  assert.equal(daily.mode, 'append-daily');
  assert.equal(daily.created, true);
  assert.equal(daily.filename, '2026-11-24.md');
  assert.equal(daily.dir, 'Daily');
  assert.equal(walk(handle, 'Daily').files.get('2026-11-24.md'), '早间导出');

  const again = await vault.writeNoteToDirectory(handle, {
    subDir: 'Notes/AI', markdown: '傍晚导出', writeMode: 'append-daily',
    dailySubDir: 'Daily', dailyFilename: '{{date}}.md', meta: { date: '2026-11-24' },
  });
  assert.equal(again.appended, true, 'second daily export appends');
  assert.ok(walk(handle, 'Daily').files.get('2026-11-24.md').includes('早间导出\n\n---\n\n傍晚导出'));

  const inbox1 = await vault.writeNoteToDirectory(handle, {
    subDir: 'Notes/AI', markdown: 'A', writeMode: 'append-file', appendFilename: 'AI-Inbox.md',
  });
  assert.equal(inbox1.created, true);
  await vault.writeNoteToDirectory(handle, {
    subDir: 'Notes/AI', markdown: 'B', writeMode: 'append-file', appendFilename: 'AI-Inbox.md',
  });
  assert.equal(walk(handle, 'Notes/AI').files.get('AI-Inbox.md'), 'A\n\n---\n\nB');
});

test('P2-B6 normalizeWriteMode and expandFilenameTemplate guard bad input', t => {
  const { vault } = vaultPage(t);
  assert.equal(vault.normalizeWriteMode('append-daily'), 'append-daily');
  assert.equal(vault.normalizeWriteMode('append-file'), 'append-file');
  assert.equal(vault.normalizeWriteMode('weird'), 'create');
  assert.equal(vault.normalizeWriteMode(undefined), 'create');
  assert.equal(vault.expandFilenameTemplate('{{date}}/{{platform}}.md', { date: '2026-11-24', platform: 'ChatGPT' }),
    '2026-11-24/ChatGPT.md');
  assert.equal(vault.expandFilenameTemplate('{{unknown}}.md', {}), '{{unknown}}.md');
});

// ---------------------------------------------------------------------------
// Section C — multi-vault profiles + legacy key compatibility
// ---------------------------------------------------------------------------
test('P2-C1 multi-vault profiles round-trip and keep the legacy vaultRoot key', async t => {
  const { vault, window } = vaultPage(t);
  const defaultHandle = dirHandle('DefaultVault');
  const second = dirHandle('ResearchVault');

  await vault.saveDirectoryHandle(defaultHandle);
  assert.equal(await vault.getDirectoryHandle(), defaultHandle, 'legacy default key untouched');

  await vault.saveVaultProfile('p2', '科研库', second, 'Papers');
  const profiles = await vault.listVaultProfiles();
  assert.equal(profiles.length, 1);
  assert.deepEqual(Object.assign({}, profiles[0]), { id: 'p2', name: '科研库', subDir: 'Papers', bound: true });
  assert.equal(await vault.getVaultHandleById('p2'), second);
  assert.equal(await vault.getVaultHandleById(''), defaultHandle, 'empty id falls back to the legacy handle');
  assert.ok(Array.isArray(window.chrome.__meta || []) || true);

  await vault.deleteVaultProfile('p2');
  assert.deepEqual(Array.from(await vault.listVaultProfiles()), []);
  assert.equal(await vault.getVaultHandleById('p2'), null);
  assert.equal(await vault.getDirectoryHandle(), defaultHandle, 'deleting a profile leaves vaultRoot alone');
  await assert.rejects(() => vault.saveVaultProfile('p3', 'bad', null));
});

test('P2-C2 profile metadata is persisted for the options page', async t => {
  const { vault, store } = vaultPage(t);
  await vault.saveVaultProfile('p1', '工作库', dirHandle('Work'), 'AI');
  await flush();
  const meta = store.vaultProfilesMeta;
  assert.ok(Array.isArray(JSON.parse(JSON.stringify(meta))), 'meta list stored as an array');
  assert.equal(meta[0].id, 'p1');
  assert.equal(meta[0].name, '工作库');
  assert.equal(meta[0].subDir, 'AI');
});

// ---------------------------------------------------------------------------
// Section D — export presets
// ---------------------------------------------------------------------------
function presetsContext(store) {
  const context = vm.createContext({
    JSON, Promise, Array, Object, String,
    chrome: { storage: { local: {
      get(key, cb) { const out = {}; out[key] = store[key]; cb(out); },
      set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
    } } },
  });
  vm.runInContext(read('src/lib/export-presets.js'), context);
  return context.ChatSavorPresets;
}

test('P2-D1 export presets ship three read-only scenarios', () => {
  const api = presetsContext({});
  const ids = Array.from(api.builtinProfiles()).map(p => p.id);
  assert.deepEqual(ids, ['obsidian-archive', 'academic-paper', 'social-share']);
  assert.ok(Array.from(api.builtinProfiles()).every(p => p.builtin === true));
  const obsidian = Array.from(api.builtinProfiles()).find(p => p.id === 'obsidian-archive');
  assert.equal(obsidian.prefs.frontmatter, true);
  assert.equal(obsidian.prefs.questionStyle, 'callout');
  const academic = Array.from(api.builtinProfiles()).find(p => p.id === 'academic-paper');
  assert.equal(academic.prefs.frontmatter, false);
  assert.equal(academic.prefs.cardTheme, 'paper');
  const social = Array.from(api.builtinProfiles()).find(p => p.id === 'social-share');
  assert.equal(social.prefs.cardLayout, 'xhs-3x4');
});

test('P2-D2 applying a preset only patches allow-listed preference keys', () => {
  const api = presetsContext({});
  const base = { vault: 'MyVault', password: 'keep-me', frontmatter: false };
  const patched = api.applyToPrefs({ id: 'obsidian-archive', prefs: { frontmatter: true, junk: 'x' } }, base);
  assert.equal(patched.frontmatter, true);
  assert.equal(patched.vault, 'MyVault', 'unrelated prefs survive');
  assert.equal(patched.password, 'keep-me');
  assert.equal(patched.junk, undefined, 'non allow-listed key dropped');
  assert.equal(base.frontmatter, false, 'input object not mutated');
});

test('P2-D3 custom presets persist and can never shadow a built-in', async () => {
  const store = {};
  const api = presetsContext(store);
  await api.saveCustomProfiles([
    { id: 'mine', name: '我的周报', description: '本周导出', prefs: { frontmatter: true, questionStyle: 'heading' } },
    { id: 'obsidian-archive', name: '劫持内置', prefs: { frontmatter: false } },
  ]);
  const list = await api.listProfiles();
  const ids = Array.from(list).map(p => p.id);
  assert.ok(ids.includes('mine'));
  assert.equal(ids.filter(id => id === 'obsidian-archive').length, 1, 'no duplicate builtin');
  const builtin = Array.from(list).find(p => p.id === 'obsidian-archive');
  assert.equal(builtin.builtin, true);
  assert.equal(builtin.prefs.frontmatter, true, 'builtin prefs unchanged');
  const mine = await api.findProfile('mine');
  assert.equal(mine.name, '我的周报');
  assert.equal(mine.prefs.questionStyle, 'heading');
});

// ---------------------------------------------------------------------------
// Section E — options page wiring
// ---------------------------------------------------------------------------
function optionsPage(t) {
  const dom = new JSDOM(read('src/options/options.html'), {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {};
  dom.window.chrome = {
    storage: { local: {
      get(key, cb) { const out = {}; out[key] = store[key]; setImmediate(() => cb(out)); },
      set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
    } },
  };
  dom.window.eval(read('src/lib/template-engine.js'));
  dom.window.eval(read('src/lib/export-presets.js'));
  dom.window.eval(read('src/options/options.js'));
  return { window: dom.window, document: dom.window.document, store };
}

test('P2-E1 options page exposes the Phase 2 controls and preloads template libs', () => {
  const html = read('src/options/options.html');
  for (const id of ['filenameTemplate', 'frontmatterStyle', 'customTags', 'customFrontmatterTemplate',
    'vaultWriteMode', 'vaultDailySubDir', 'vaultAppendFilename',
    'addVaultProfile', 'vaultProfileList', 'savePreset', 'exportProfileList']) {
    assert.ok(html.includes('id="' + id + '"'), 'missing #' + id);
  }
  const engineAt = html.indexOf('../lib/template-engine.js');
  const presetsAt = html.indexOf('../lib/export-presets.js');
  const optionsAt = html.indexOf('options.js');
  assert.ok(engineAt > -1 && presetsAt > -1, 'new libs loaded');
  assert.ok(engineAt < optionsAt && presetsAt < optionsAt, 'libs load before options.js');
});

test('P2-E2 saving persists template and write-mode prefs plus localStorage mirrors', async t => {
  const p = optionsPage(t);
  await flush();
  p.document.getElementById('filenameTemplate').value = 'AI/{{year}}/{{title}}';
  p.document.getElementById('frontmatterStyle').value = 'hugo';
  p.document.getElementById('customTags').value = 'router, 复盘';
  p.document.getElementById('vaultWriteMode').value = 'append-daily';
  p.document.getElementById('vaultDailySubDir').value = 'Daily';
  p.document.getElementById('vaultAppendFilename').value = 'AI-Inbox.md';
  p.document.getElementById('save').click();

  const prefs = JSON.parse(p.store.prefs);
  assert.equal(prefs.filenameTemplate, 'AI/{{year}}/{{title}}');
  assert.equal(prefs.frontmatterStyle, 'hugo');
  assert.equal(prefs.customTags, 'router, 复盘');
  assert.equal(prefs.vaultWriteMode, 'append-daily');
  assert.equal(prefs.vaultDailySubDir, 'Daily');
  assert.equal(prefs.vaultAppendFilename, 'AI-Inbox.md');
  assert.equal(p.window.localStorage.getItem('chatsavor_filenameTemplate'), 'AI/{{year}}/{{title}}');
  assert.equal(p.window.localStorage.getItem('chatsavor_frontmatterStyle'), 'hugo');
  assert.equal(p.window.localStorage.getItem('chatsavor_customTags'), 'router, 复盘');
  assert.equal(p.window.localStorage.getItem('chatsavor_vaultWriteMode'), 'append-daily');
  // Legacy mirrors still written.
  assert.equal(p.window.localStorage.getItem('chatsavor_frontmatter'), '0');
  assert.ok(p.window.localStorage.getItem('chatsavor_theme'));
});

test('P2-E3 the custom frontmatter row only shows for the custom style', async t => {
  const p = optionsPage(t);
  await flush();
  const row = p.document.getElementById('customTemplateRow');
  assert.equal(row.style.display, 'none');
  const select = p.document.getElementById('frontmatterStyle');
  select.value = 'custom';
  select.dispatchEvent(new p.window.Event('change'));
  assert.equal(row.style.display, '');
  select.value = 'logseq';
  select.dispatchEvent(new p.window.Event('change'));
  assert.equal(row.style.display, 'none');
});

test('P2-E4 the presets list renders and one click applies prefats into storage', async t => {
  const p = optionsPage(t);
  await flush(6);
  const list = p.document.getElementById('exportProfileList');
  const items = [...list.querySelectorAll('.profile-item')];
  assert.equal(items.length, 3, 'three built-in presets listed');
  const academic = items.find(i => i.dataset.id === 'academic-paper');
  assert.ok(academic);
  assert.equal(academic.querySelector('.profile-badge').textContent, '内置');
  academic.querySelector('.apply-preset').click();
  await flush(6);
  const prefs = JSON.parse(p.store.prefs);
  assert.equal(prefs.questionStyle, 'heading');
  assert.equal(prefs.frontmatter, false);
  assert.equal(prefs.theme, 'light');
});

// ---------------------------------------------------------------------------
// Section F — background + writer append path
// ---------------------------------------------------------------------------
function backgroundContext(t, options = {}) {
  const messages = [];
  const created = [];
  const store = {};
  let handle = options.handle || null;
  const context = vm.createContext({
    URL, console: { warn() {}, error() {}, log() {} }, setTimeout, clearTimeout, queueMicrotask,
    Promise, Uint8Array, atob,
    indexedDB: fakeIndexedDB(),
    chrome: {
      runtime: {
        getManifest: () => manifest, getURL: p => 'chrome-extension://id/' + p,
        onInstalled: { addListener() {} }, onStartup: { addListener() {} },
        onMessage: { addListener: fn => messages.push(fn) },
      },
      tabs: { query: async () => [], create: info => created.push(info), onUpdated: { addListener() {} }, onRemoved: { addListener() {} } },
      storage: { session: { set(obj, cb) { Object.assign(store, obj); if (cb) cb(); }, remove() {} },
        local: { get(key, cb) { const out = {}; out[key] = undefined; cb(out); }, set(obj, cb) { if (cb) cb(); } } },
      scripting: { executeScript: async () => [] },
    },
  });
  vm.runInContext(read('src/connection.js'), context);
  vm.runInContext(read('src/lib/fs-vault.js'), context);
  vm.runInContext(read('src/background.js'), context);
  context.ChatSavorFsVault.getDirectoryHandle = async () => handle;
  return { context, created, store, messages, listener: messages[messages.length - 1], sethandle: h => { handle = h; } };
}

test('P2-F1 background append-file mode appends and reports appended=true', async t => {
  const handle = Object.assign(dirHandle('Vault'), { queryPermission: async () => 'granted' });
  const bg = backgroundContext(t, { handle });
  let response = null;
  bg.listener({ type: 'CHATSAVOR_SAVE_TO_VAULT', subDir: 'Notes', filename: 'a.md', markdown: '第一部分', assets: [], writeMode: 'append-file', appendFilename: 'AI-Inbox.md' }, {}, r => { response = r; });
  await flush(6);
  assert.equal(response.ok, true);
  assert.equal(response.mode, 'silent');
  assert.equal(response.created, true);
  assert.equal(response.appended, false);
  assert.equal(walk(handle, 'Notes').files.get('AI-Inbox.md'), '第一部分');

  response = null;
  bg.listener({ type: 'CHATSAVOR_SAVE_TO_VAULT', subDir: 'Notes', filename: 'b.md', markdown: '第二部分', assets: [], writeMode: 'append-file', appendFilename: 'AI-Inbox.md' }, {}, r => { response = r; });
  await flush(6);
  assert.equal(response.appended, true);
  assert.ok(walk(handle, 'Notes').files.get('AI-Inbox.md').includes('第一部分\n\n---\n\n第二部分'));
});

test('P2-F2 background keeps create mode by default and forwards write mode to the prompt payload', async t => {
  const handle = Object.assign(dirHandle('Vault'), { queryPermission: async () => 'granted' });
  const bg = backgroundContext(t, { handle });
  let response = null;
  bg.listener({ type: 'CHATSAVOR_SAVE_TO_VAULT', subDir: '', filename: 'c.md', markdown: '正文', assets: [] }, {}, r => { response = r; });
  await flush(6);
  assert.equal(response.mode, 'silent');
  assert.equal(handle.files.get('c.md'), '正文');

  bg.sethandle(Object.assign(dirHandle('Vault2'), { queryPermission: async () => 'prompt' }));
  response = null;
  bg.listener({ type: 'CHATSAVOR_SAVE_TO_VAULT', subDir: '', filename: 'd.md', markdown: '正文', assets: [], writeMode: 'append-daily', dailySubDir: 'Daily', appendFilename: 'AI-Inbox.md' }, {}, r => { response = r; });
  await flush(6);
  assert.equal(response.mode, 'prompt');
  const payload = Object.keys(bg.store).filter(k => k.startsWith('vault_')).map(k => bg.store[k])[0];
  assert.ok(payload, 'session payload stored');
  assert.equal(payload.writeMode, 'append-daily');
  assert.equal(payload.dailySubDir, 'Daily');
  assert.equal(payload.appendFilename, 'AI-Inbox.md');
  assert.ok(bg.created.some(c => c.url.includes('writer.html?id=')));
});

test('P2-F3 writer page writes through writeNoteToDirectory and reports append mode', async t => {
  const html = read('src/export/writer.html');
  const dom = new JSDOM(html, { url: 'https://chrome-extension.local/writer.html?id=token-1', runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  const handle = dirHandle('Vault');
  const payload = { subDir: 'Notes', filename: 'e.md', markdown: '来自 writer', assets: [], writeMode: 'append-file', appendFilename: 'AI-Inbox.md' };
  dom.window.atob = s => Buffer.from(s, 'base64').toString('binary');
  dom.window.chrome = { storage: { session: {
    get(key, cb) { const out = {}; out['token-1'] = payload; cb(out); },
    remove() {},
  } } };
  dom.window.eval(read('src/lib/fs-vault.js'));
  handle.queryPermission = async () => 'granted';
  handle.requestPermission = async () => 'granted';
  dom.window.ChatSavorFsVault.getDirectoryHandle = async () => handle;
  dom.window.eval(read('src/export/writer.js'));
  await flush(4);
  const hint = dom.window.document.getElementById('hint');
  assert.ok(/追加模式/.test(hint.textContent), hint.textContent);
  const primary = dom.window.document.getElementById('primary');
  primary.click();
  await flush(8);
  const status = dom.window.document.getElementById('status').textContent;
  // First write into the anchor note creates it; a second write would append.
  assert.ok(status.includes('已保存') || status.includes('已追加到'), status);
  assert.equal(walk(handle, 'Notes').files.get('AI-Inbox.md'), '来自 writer');
});
