const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');

test('V22-S3-1 card-image theme workshop validates safe colors/fonts, rejects CSS injection, and round-trips JSON', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/card-image.js'), 'utf8'));
  const api = dom.window.ChatSavorCardImage;

  const clean = api.sanitizeCustomTheme({
    canvas: 'linear-gradient(135deg, #667eea, #764ba2)',
    bg: '#ffffff',
    accent: '#4f46e5',
    font: 'Georgia, serif',
    borderRadius: 24,
    fontScale: 1.15,
  });
  assert.equal(clean.borderRadius, 24);
  assert.equal(clean.fontScale, 1.15);
  assert.equal(clean.accent, '#4f46e5');

  // CSS injection attempts are stripped
  const evil = api.sanitizeCustomTheme({
    canvas: 'red; background: url(javascript:alert(1))',
    font: 'Arial; } body { display:none',
    borderRadius: 999,
  });
  assert.equal(evil.canvas, undefined);
  assert.equal(evil.font, undefined);
  assert.equal(evil.borderRadius, 36, 'clamped to max safe radius');

  // JSON export / import round-trip
  const json = api.exportThemeJson(clean);
  const imported = api.importThemeJson(json);
  assert.equal(imported.accent, '#4f46e5');
  assert.equal(imported.borderRadius, 24);

  // Applied into rendered slice SVG
  const slices = api.buildCardSlicesDom('<p>Hello World</p>', { title: 'Demo' }, { theme: 'light', customTheme: clean });
  const decoded = decodeURIComponent(slices[0].svgDataUrl.split(',')[1]);
  assert.ok(decoded.includes('border-radius:24px'));
  assert.ok(decoded.includes('linear-gradient(135deg, #667eea, #764ba2)'));
});

test('V22-S3-2 PDF print page supports two-column layout, margin presets and academic cover page', t => {
  const html = fs.readFileSync(path.join(root, 'src/export/print.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/src/export/print.html?id=job1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const sessionStore = {
    job1: { title: 'Quantum Study', html: '<h1>Quantum</h1><p>Body text</p>', platform: 'Claude', datetime: '2026-12-09 14:00' },
  };
  const localStore = { prefs: JSON.stringify({ pdfAutoPrint: false }) };
  dom.window.print = () => {};
  dom.window.chrome = {
    storage: {
      session: { get(k, cb) { cb(sessionStore); }, remove() {} },
      local: { get(k, cb) { cb({ [k]: localStore[k] }); }, set(obj) { Object.assign(localStore, obj); } },
    },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/export/print.js'), 'utf8'));
  const doc = dom.window.document;

  // Switch to two-column academic layout
  doc.getElementById('pdfColumns').value = '2';
  doc.getElementById('pdfColumns').dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.getElementById('content').classList.contains('two-column'), true);

  // Switch margin to 24mm
  doc.getElementById('pdfMargin').value = '24';
  doc.getElementById('pdfMargin').dispatchEvent(new dom.window.Event('change'));
  assert.ok(doc.getElementById('dynamic-page-style').textContent.includes('24mm'));

  // Enable academic cover page
  doc.getElementById('pdfCover').checked = true;
  doc.getElementById('pdfCover').dispatchEvent(new dom.window.Event('change'));
  const cover = doc.querySelector('#content .cs-pdf-cover');
  assert.ok(cover);
  assert.ok(cover.textContent.includes('Quantum Study'));
  assert.ok(cover.textContent.includes('Claude'));

  // Disable cover page removes it cleanly
  doc.getElementById('pdfCover').checked = false;
  doc.getElementById('pdfCover').dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.querySelector('#content .cs-pdf-cover'), null);
});
