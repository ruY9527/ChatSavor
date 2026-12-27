const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const flush = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));

test('v4.4.0: manifest version and planning doc alignment', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(manifest.version, /^(?:4\.(?:[4-9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan', '2026-12-27_v4.4.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan', 'archive', '2026-12-27_v4.4.0_规划.md')));
  assert.ok((fs.readFileSync(path.join(repoRoot, 'plan', 'README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan', 'archive', 'README.md'), 'utf8')).includes('2026-12-27_v4.4.0_规划.md'));
});

test('v4.4.0: sidepanel highlight platform chips, batch add-to-basket, export .md, and handoff', async t => {
  const html = read('src/sidepanel/sidepanel.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/sidepanel/sidepanel.html?view=kb',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  let handoffMsg = null;
  let exportedFilename = '';
  w.URL.createObjectURL = () => 'blob:mock-hl';
  w.URL.revokeObjectURL = () => {};
  w.Blob = class MockBlob { constructor(parts) { this.text = parts.join(''); } };
  w.HTMLAnchorElement.prototype.click = function () { exportedFilename = this.download; };

  const store = {
    chatsavor_highlights: JSON.stringify([
      { id: 'h1', quote: 'Grok quote 1', note: 'note 1', color: 'yellow', platform: 'grok', title: 'G1' },
      { id: 'h2', quote: 'Grok quote 2', note: '', color: 'green', platform: 'grok', title: 'G2' },
      { id: 'h3', quote: 'Gemini quote', note: 'gem', color: 'blue', platform: 'gemini', title: 'Gm1' },
    ]),
  };
  w.chrome = {
    runtime: {
      lastError: null,
      getURL: p => 'chrome-extension://test/' + p,
      onMessage: { addListener() {} },
      sendMessage(msg, cb) {
        if (msg && msg.type === 'CHATSAVOR_START_HANDOFF') {
          handoffMsg = msg;
          if (cb) cb({ ok: true, tabId: 99 });
          return;
        }
        if (cb) cb({ ok: true });
      },
    },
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
  w.eval(read('src/lib/handoff-builder.js'));
  w.eval(read('src/sidepanel/sidepanel.js'));
  await w.ChatSavorSidePanel.init();
  await flush(30);

  w.document.querySelector('.sp-kb-subtab[data-sp-kb-tab="highlights"]').click();
  await flush(30);

  const chips = [...w.document.querySelectorAll('#sp-kb-hl-chips .sp-kb-chip')];
  assert.equal(chips.length, 3, 'renders 全部, grok, gemini chips');
  assert.ok(chips[0].textContent.includes('全部 (3)'));
  chips.find(c => c.getAttribute('data-platform') === 'grok').click();
  await flush(25);
  assert.equal(w.document.querySelectorAll('#sp-kb-hl-list .sp-kb-card').length, 2, 'filters to grok highlights');

  // Batch add filtered highlights to basket
  w.document.querySelector('#sp-kb-hl-list .sp-kb-hl-batch-basket').click();
  await flush(80);
  const rawBasket = store.chatsavor_baskets_v1;
  const basketState = typeof rawBasket === 'string' ? JSON.parse(rawBasket) : (rawBasket || {});
  const basketList = Array.isArray(basketState.baskets) ? basketState.baskets : [];
  assert.ok(basketList.length >= 1 && basketList[0].items.length === 2, 'batch adds the 2 filtered highlights into basket');

  // Export .md
  w.document.querySelector('#sp-kb-hl-list .sp-kb-hl-batch-export').click();
  await flush(20);
  assert.ok(exportedFilename.startsWith('chatsavor-highlights-') && exportedFilename.endsWith('.md'));

  // Handoff .md directly from sidepanel
  w.document.querySelector('#sp-kb-hl-list .sp-kb-hl-handoff-target').value = 'gemini';
  w.document.querySelector('#sp-kb-hl-list .sp-kb-hl-batch-handoff').click();
  await flush(30);
  assert.ok(handoffMsg && handoffMsg.payload.targetPlatform === 'gemini');
  assert.equal(handoffMsg.payload.mode, 'file');
  assert.ok(handoffMsg.payload.promptText.includes('Grok quote 1'));
  assert.ok(!handoffMsg.payload.promptText.includes('Gemini quote'), 'handoff respects platform filter');
});

test('v4.4.0: options pruneOldHistory removes expired unstarred items and preserves starred ones', async t => {
  const html = read('src/options/options.html');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/options/options.html',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  const oldTs = Date.now() - 120 * 86400000;
  const freshTs = Date.now() - 5 * 86400000;
  const store = {
    history: JSON.stringify([
      { id: 'old_normal', title: 'Old Normal', platform: 'grok', markdown: 'a', starred: false, timestamp: oldTs },
      { id: 'old_star', title: 'Old Star', platform: 'gemini', markdown: 'b', starred: true, timestamp: oldTs },
      { id: 'fresh_normal', title: 'Fresh', platform: 'claude', markdown: 'c', starred: false, timestamp: freshTs },
    ]),
  };
  let confirmMsg = '';
  w.confirm = (msg) => { confirmMsg = String(msg || ''); return true; };
  w.chrome = {
    runtime: { lastError: null, getManifest: () => ({ version: '4.4.0' }), onMessage: { addListener() {} }, sendMessage(_, cb) { if (cb) cb({ ok: true }); } },
    storage: {
      local: {
        getBytesInUse(_, cb) { cb(1024); },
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
  w.eval(read('src/options/options.js'));
  await flush(40);

  w.document.getElementById('pruneHistoryDays').value = '90';
  w.document.getElementById('pruneKeepStarred').checked = true;
  const pruneBtn = w.document.getElementById('pruneHistoryBtn');
  // First click arms inline 2-click confirmation (no native window.confirm)
  pruneBtn.click();
  await flush(30);
  assert.equal(confirmMsg, '', 'never triggers native window.confirm');
  assert.ok(pruneBtn.textContent.includes('确认清理 (1)'), 'shows exact inline count preview');
  // Second click executes prune
  pruneBtn.click();
  await flush(40);
  const remaining = JSON.parse(store.history);
  assert.deepEqual(remaining.map(x => x.id).sort(), ['fresh_normal', 'old_star']);
});
