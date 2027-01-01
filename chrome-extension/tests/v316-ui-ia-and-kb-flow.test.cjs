'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
const optionsJs = fs.readFileSync(path.join(root, 'src/options/options.js'), 'utf8');
const autoRulesJs = fs.readFileSync(path.join(root, 'src/lib/auto-rules.js'), 'utf8');
const i18nJs = fs.readFileSync(path.join(root, 'src/lib/i18n.js'), 'utf8');

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

function createEnv(seedStorage = {}, records = []) {
  const dom = new JSDOM(html, { url: 'chrome-extension://test/src/options/options.html' });
  const storage = Object.assign({ prefs: {}, history: records }, seedStorage);
  const chrome = {
    storage: {
      local: {
        get(key, cb) {
          if (typeof key === 'string') cb({ [key]: storage[key] });
          else cb(Object.assign({}, storage));
        },
        set(obj, cb) {
          Object.assign(storage, obj);
          if (cb) cb();
        },
      },
    },
    runtime: { lastError: null, getManifest: () => ({ version: '3.16.0' }) },
    i18n: { getUILanguage: () => 'zh-CN' },
  };
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    location: dom.window.location,
    history: dom.window.history,
    chrome,
    console,
    setTimeout,
    clearTimeout,
    URL,
    Blob,
    Promise,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Math,
    Error,
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(i18nJs, ctx);
  vm.runInNewContext(autoRulesJs, ctx);
  vm.runInNewContext(optionsJs, ctx);
  return { dom, doc: dom.window.document, ctx, storage };
}

test('v3.16.0: options navigation splits automation and backup while keeping knowledge graph in kb', () => {
  const { doc, ctx } = createEnv();
  const tabs = Array.from(doc.querySelectorAll('#optionsNav .nav-tab')).map((b) => b.dataset.tab);
  assert.deepEqual(tabs, ['prefs', 'templates', 'privacy', 'sites', 'kb', 'automation', 'workflows', 'ai', 'backup', 'ecopack']);

  ctx.window.ChatSavorOptions.activateTab('automation');
  assert.equal(doc.querySelector('[data-panel="automation"]').hidden, false);
  assert.equal(doc.querySelector('[data-panel="backup"]').hidden, true);
  assert.ok(doc.querySelector('[data-panel="automation"] #autoRuleForm'));
  assert.ok(doc.querySelector('[data-panel="ai"] #localAiEnabled'));
  assert.ok(doc.querySelector('[data-panel="automation"] #quickHotkeyAction'));
  assert.ok(doc.querySelector('[data-panel="kb"] #kbGraphPanel #renderKnowledgeGraph'));
  assert.ok(doc.querySelector('[data-panel="backup"] #exportBackup'));
  assert.ok(doc.querySelector('[data-panel="ecopack"] #ecoPackPreset'));
});

test('v3.16.0: collection bar groups secondary exports into collapsible drawer while preserving all button IDs', () => {
  const { doc } = createEnv();
  const drawer = doc.querySelector('#collectionMoreExports');
  assert.ok(drawer);
  assert.equal(drawer.tagName, 'DETAILS');
  assert.equal(drawer.open, false);

  const requiredIds = [
    'collectionSelectAll', 'collectionInvert', 'collectionClear',
    'collectionMd', 'collectionAddTag', 'collectionRemoveTag', 'collectionReadStatus', 'collectionDelete',
    'collectionChapterMd', 'collectionHtml', 'collectionEpub', 'collectionZip', 'collectionMoc',
    'collectionPodcast', 'collectionSrt', 'collectionVtt',
    'collectionAnki', 'collectionRis', 'collectionJsonl', 'collectionCsv',
  ];
  for (const id of requiredIds) {
    assert.ok(doc.getElementById(id), `expected #${id} to exist`);
  }
});

test('v3.16.0: tag chips render counts, toggle filter, and resetHistoryFilters restores full view', async () => {
  const records = [
    { id: '1', title: 'A', platform: 'ChatGPT', tags: ['redis', 'cache'], time: '2026-12-25T10:00:00Z', markdown: 'hello' },
    { id: '2', title: 'B', platform: 'Claude', tags: ['redis'], time: '2026-12-25T11:00:00Z', markdown: 'world' },
    { id: '3', title: 'C', platform: 'DeepSeek', tags: ['math'], time: '2026-12-25T12:00:00Z', markdown: 'formula' },
  ];
  const { doc, ctx } = createEnv({}, records);
  await flush();

  const chips = Array.from(doc.querySelectorAll('#historyTagChips .tag-chip'));
  assert.ok(chips.length >= 3);
  assert.equal(chips[0].textContent, '#redis (2)');

  chips[0].click();
  await flush();
  assert.equal(doc.getElementById('historyTag').value, 'redis');
  assert.equal(doc.querySelectorAll('#historyList .history-item').length, 2);

  ctx.window.ChatSavorOptions.resetHistoryFilters();
  await flush();
  assert.equal(doc.getElementById('historyTag').value, '');
  assert.equal(doc.querySelectorAll('#historyList .history-item').length, 3);
});

test('v3.16.0: historySort persists to storage and restores on reload', async () => {
  const { doc, storage } = createEnv({ historySort: JSON.stringify('longest') }, []);
  await flush();
  assert.equal(doc.getElementById('historySort').value, 'longest');

  doc.getElementById('historySort').value = 'title';
  doc.getElementById('historySort').dispatchEvent(new doc.defaultView.Event('change'));
  await flush();
  assert.equal(JSON.parse(storage.historySort), 'title');
});

test('v3.16.0: visual auto-rule form validates path traversal and adds valid rules', async () => {
  const { doc, storage } = createEnv();
  await flush();

  doc.getElementById('autoRuleName').value = '坏规则';
  doc.getElementById('autoRuleSubDir').value = '../escape';
  doc.getElementById('addAutoRuleBtn').click();
  await flush();
  assert.match(doc.getElementById('autoRulesStatus').textContent, /校验失败/);
  assert.equal((storage.prefs.autoRules || []).length, 0);

  doc.getElementById('autoRuleName').value = '算法归档';
  doc.getElementById('autoRulePlatform').value = 'chatgpt, claude';
  doc.getElementById('autoRuleSubDir').value = 'Notes/Algo';
  doc.getElementById('autoRuleAddTags').value = 'algo, cs';
  doc.getElementById('autoRuleHasCode').checked = true;
  doc.getElementById('addAutoRuleBtn').click();
  await flush();

  const savedPrefs = typeof storage.prefs === 'string' ? JSON.parse(storage.prefs) : storage.prefs;
  assert.equal(savedPrefs.autoRules.length, 1);
  const rule = savedPrefs.autoRules[0];
  assert.equal(rule.name, '算法归档');
  assert.deepEqual(Array.from(rule.when.platform), ['chatgpt', 'claude']);
  assert.equal(rule.when.hasCode, true);
  assert.equal(rule.then.subDir, 'Notes/Algo');
  assert.deepEqual(Array.from(rule.then.addTags), ['algo', 'cs']);
  assert.match(doc.getElementById('autoRulesList').textContent, /算法归档/);
});

test('KB redesign: sub-tabs, live KPI stats, storage sync, and sidepanel routes to options#kb', async (t) => {
  const dom = new JSDOM(html, { url: 'chrome-extension://test-id/src/options/options.html#kb', runScripts: 'outside-only' });
  const w = dom.window;
  t.after(() => w.close());
  const listeners = [];
  const store = {
    history: JSON.stringify([
      { id: 'h1', title: 'Grok HSI', platform: 'Grok', markdown: 'content 1', starred: true, readStatus: 'mastered', createdAt: 2000 },
      { id: 'h2', title: 'Claude Mamba', platform: 'Claude', markdown: 'content 2', starred: false, readStatus: 'unread', createdAt: 1000 },
    ]),
    chatsavor_highlights: JSON.stringify([
      { id: 'hl1', urlHash: 'u1', color: 'yellow', quote: 'important line', note: '关键笔记', platform: 'Grok', title: 'Grok HSI', createdAt: 1000, updatedAt: 1000 },
    ]),
  };
  w.chrome = {
    runtime: { lastError: null, sendMessage(_m, cb) { if (cb) cb({ ok: true }); } },
    storage: {
      local: {
        get(key, cb) {
          if (typeof key === 'string') { cb({ [key]: store[key] }); return; }
          cb(Object.assign({}, store));
        },
        set(vals, cb) { Object.assign(store, vals); if (cb) cb(); },
      },
      onChanged: {
        addListener(fn) { listeners.push(fn); },
        removeListener() {},
      },
    },
  };
  w.eval(fs.readFileSync(path.join(root, 'src/lib/highlight-store.js'), 'utf8'));
  w.eval(optionsJs);
  await new Promise((r) => setTimeout(r, 40));

  const kbPanel = w.document.querySelector('[data-panel="kb"]');
  assert.equal(kbPanel.hidden, false, 'opens directly on #kb panel');
  assert.equal(kbPanel.getAttribute('data-kb-view'), 'notes', 'default KB sub-view is notes');
  assert.equal(w.document.getElementById('kbStatNotes').textContent, '2');
  assert.equal(w.document.getElementById('kbStatMastered').textContent, '已掌握 50%');
  assert.equal(w.document.getElementById('kbStatStarred').textContent, '1');
  assert.equal(w.document.getElementById('kbStatHighlights').textContent, '1');
  assert.equal(w.document.getElementById('kbStatWithNotes').textContent, '含批注 1 条');
  assert.equal(w.document.getElementById('kbStatPlatforms').textContent, '2');
  assert.ok(w.document.getElementById('historyCollectionBar').classList.contains('is-empty'));

  w.document.querySelector('.kb-subtab[data-kb-tab="highlights"]').click();
  assert.equal(kbPanel.getAttribute('data-kb-view'), 'highlights');
  w.document.querySelector('.kb-subtab[data-kb-tab="tools"]').click();
  assert.equal(kbPanel.getAttribute('data-kb-view'), 'tools');

  w.document.getElementById('kbStatStarredCard').click();
  assert.equal(kbPanel.getAttribute('data-kb-view'), 'notes');
  assert.equal(w.document.getElementById('historyStarred').checked, true);

  store.chatsavor_highlights = JSON.stringify([
    { id: 'hl1', urlHash: 'u1', color: 'yellow', quote: 'important line', note: '关键笔记', platform: 'Grok', title: 'Grok HSI', createdAt: 1000, updatedAt: 1000 },
    { id: 'hl2', urlHash: 'u2', color: 'green', quote: 'second line', note: '', platform: 'DeepSeek', title: 'DS', createdAt: 2000, updatedAt: 2000 },
  ]);
  listeners.forEach((fn) => fn({ chatsavor_highlights: { newValue: store.chatsavor_highlights } }, 'local'));
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(w.document.getElementById('kbStatHighlights').textContent, '2');
  assert.equal(w.document.getElementById('kbStatPlatforms').textContent, '3');

  const spSrc = fs.readFileSync(path.join(root, 'src/sidepanel/sidepanel.js'), 'utf8');
  assert.ok(spSrc.includes("src/options/options.html#kb"), 'sidepanel options button routes to #kb');
});
