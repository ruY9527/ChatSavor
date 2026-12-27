const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const repoRoot = path.resolve(root, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const flush = (ms = 20) => new Promise(resolve => setTimeout(resolve, ms));

test('v4.3.0: manifest version and planning doc alignment', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.version >= '4.3.0', 'manifest version must be >= 4.3.0');
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan', '2026-12-27_v4.3.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan', 'archive', '2026-12-27_v4.3.0_规划.md')));
  assert.ok((fs.readFileSync(path.join(repoRoot, 'plan', 'README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan', 'archive', 'README.md'), 'utf8')).includes('2026-12-27_v4.3.0_规划.md'));
});

test('v4.3.0: core.js wires handoff upload support badge and includeQuestion checkbox', () => {
  const coreSrc = read('src/content/core.js');
  assert.ok(coreSrc.includes('cs-handoff-support-badge'), 'core.js renders support level badge');
  assert.ok(coreSrc.includes('getFileUploadSupport'), 'core.js queries handoff upload support');
  assert.ok(coreSrc.includes('handoffIncludeQ'), 'core.js exposes optional includeQuestion checkbox');
  assert.ok(coreSrc.includes('buildAttachmentMarkdown'), 'core.js uses buildAttachmentMarkdown when includeQuestion is checked');
});

test('v4.3.0: sidepanel highlight search renders XSS-safe <mark> hits and batch summary/prompt actions', async t => {
  const html = read('src/sidepanel/sidepanel.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/sidepanel/sidepanel.html?view=kb',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  let copied = '';
  Object.defineProperty(w.navigator, 'clipboard', {
    value: { writeText: (txt) => { copied = String(txt || ''); return Promise.resolve(); } },
    configurable: true,
  });
  const store = {
    chatsavor_highlights: JSON.stringify([
      { id: 'h1', quote: 'Alpha <script>alert(1)</script> beta insight', note: 'Alpha note', color: 'yellow', platform: 'grok', title: 'Doc 1' },
      { id: 'h2', quote: 'Gamma delta', note: 'Second note', color: 'green', platform: 'gemini', title: 'Doc 2' },
    ]),
  };
  w.chrome = {
    runtime: { lastError: null, getURL: p => 'chrome-extension://test/' + p, onMessage: { addListener() {} }, sendMessage(_, cb) { if (cb) cb({ ok: true }); } },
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
  await flush(30);

  w.document.querySelector('.sp-kb-subtab[data-sp-kb-tab="highlights"]').click();
  await flush(20);

  const search = w.document.getElementById('sp-kb-hl-search');
  search.value = 'Alpha';
  search.dispatchEvent(new w.Event('input'));
  await flush(20);

  const hits = w.document.querySelectorAll('#sp-kb-hl-list mark.sp-search-hit');
  assert.ok(hits.length >= 2, 'highlights matching query in quote and note');
  assert.equal(w.document.querySelectorAll('#sp-kb-hl-list script').length, 0, 'XSS payload must stay escaped text');

  w.document.querySelector('#sp-kb-hl-list .sp-kb-hl-batch-prompt').click();
  await flush(20);
  assert.ok(copied.includes('Alpha'), 'batch prompt copies filtered highlights');
  assert.ok(!copied.includes('Gamma delta'), 'batch prompt respects current filter');
});

test('v4.3.0: options backup panel renders storage quota meter with high-usage warning', async t => {
  const html = read('src/options/options.html');
  const dom = new JSDOM(html, {
    url: 'chrome-extension://test/src/options/options.html',
    runScripts: 'outside-only',
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());

  const store = {};
  w.chrome = {
    runtime: { lastError: null, getManifest: () => ({ version: '4.3.0' }), onMessage: { addListener() {} }, sendMessage(_, cb) { if (cb) cb({ ok: true }); } },
    storage: {
      local: {
        getBytesInUse(_, cb) { cb(9 * 1024 * 1024); },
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

  const quotaText = w.document.getElementById('storageQuotaText').textContent;
  assert.ok(quotaText.includes('90%'), 'shows calculated quota percentage');
  assert.ok(quotaText.includes('建议备份清理'), 'warns when storage exceeds 80%');
});
