const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');

test('V22-AUDIT-1 saving options preserves non-form prefs persisted by print.js and core.js', t => {
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {
    prefs: JSON.stringify({
      pdfColumns: '2',
      pdfMargin: '24',
      pdfCover: true,
      wideModal: true,
      cardLayout: 'xhs-3x4',
      footerSignature: 'By Alice',
    }),
  };
  dom.window.chrome = {
    storage: { local: { get(k, cb) { cb({ [k]: store[k] }); }, set(obj, cb) { Object.assign(store, obj); if (cb) cb(); } } },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/card-image.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(root, 'src/options/options.js'), 'utf8'));
  dom.window.document.getElementById('save').click();
  const saved = JSON.parse(store.prefs);
  assert.equal(saved.pdfColumns, '2');
  assert.equal(saved.pdfMargin, '24');
  assert.equal(saved.pdfCover, true);
  assert.equal(saved.wideModal, true);
  assert.equal(saved.cardLayout, 'xhs-3x4');
  assert.equal(saved.footerSignature, 'By Alice');
});

test('V22-AUDIT-2 print.js retains persisted custom pdfMargin (24mm) on initial load', t => {
  const html = fs.readFileSync(path.join(root, 'src/export/print.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/src/export/print.html?id=job2', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const sessionStore = { job2: { title: 'Paper', html: '<p>Hello world</p>', platform: 'ChatGPT', datetime: '2026-12-09' } };
  const localStore = { prefs: JSON.stringify({ pdfAutoPrint: false, pdfMargin: '24', pdfColumns: '2', pdfCover: true }) };
  dom.window.print = () => {};
  dom.window.chrome = {
    storage: {
      session: { get(k, cb) { cb(sessionStore); }, remove() {} },
      local: { get(k, cb) { cb({ [k]: localStore[k] }); }, set(obj) { Object.assign(localStore, obj); } },
    },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/export/print.js'), 'utf8'));
  const doc = dom.window.document;
  assert.ok(doc.getElementById('dynamic-page-style').textContent.includes('24mm'), 'initial 24mm margin must not be wiped');
  assert.equal(doc.getElementById('content').classList.contains('two-column'), true);
  // Cover word count excludes cover text itself ("Hello world" = 11 chars)
  const cover = doc.querySelector('.cs-pdf-cover');
  assert.ok(cover && cover.textContent.includes('字数：11'));
});

test('V22-AUDIT-3 options saves sanitized customCardTheme and rejects invalid JSON', t => {
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {};
  dom.window.chrome = {
    storage: { local: { get(k, cb) { cb({ [k]: store[k] }); }, set(obj, cb) { Object.assign(store, obj); if (cb) cb(); } } },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/card-image.js'), 'utf8'));
  dom.window.eval(fs.readFileSync(path.join(root, 'src/options/options.js'), 'utf8'));
  const doc = dom.window.document;

  doc.getElementById('customCardTheme').value = '{invalid json';
  doc.getElementById('save').click();
  assert.match(doc.getElementById('status').textContent, /格式不正确/);
  assert.equal(store.prefs, undefined);

  doc.getElementById('customCardTheme').value = JSON.stringify({ accent: '#10b981', borderRadius: 22, canvas: 'red; url(evil)' });
  doc.getElementById('save').click();
  const saved = JSON.parse(store.prefs);
  assert.equal(saved.customCardTheme.accent, '#10b981');
  assert.equal(saved.customCardTheme.borderRadius, 22);
  assert.equal(saved.customCardTheme.canvas, undefined);
});

test('V22-AUDIT-4 popup.html has no duplicate hover rule', () => {
  const popup = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
  const dupCopy = popup.match(/#copy-diagnostics:hover/g) || [];
  const unified = popup.match(/\.popup-footer-actions button:hover/g) || [];
  assert.ok(dupCopy.length <= 1);
  assert.equal(unified.length, 1);
});
