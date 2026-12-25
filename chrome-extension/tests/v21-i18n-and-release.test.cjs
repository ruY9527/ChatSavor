const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');

test('V21-P5-1 _locales/zh_CN and _locales/en provide aligned valid JSON catalogs', () => {
  const zh = JSON.parse(fs.readFileSync(path.join(root, '_locales/zh_CN/messages.json'), 'utf8'));
  const en = JSON.parse(fs.readFileSync(path.join(root, '_locales/en/messages.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.equal(manifest.default_locale, 'zh_CN');
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  Object.keys(zh).forEach(k => {
    assert.ok(zh[k].message && en[k].message, `key ${k} must have non-empty message`);
  });
});

test('V21-P5-2 ChatSavorI18n switches between zh and en and updates data-i18n nodes', t => {
  const dom = new JSDOM('<!doctype html><html><body><button data-i18n="popupConvertLatest">转换最新回复</button><span data-i18n="navKb">离线知识库</span></body></html>', {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/i18n.js'), 'utf8'));
  const i18n = dom.window.ChatSavorI18n;
  assert.equal(i18n.getLang(), 'zh');
  assert.equal(i18n.t('popupConvertLatest'), '转换最新回复');

  i18n.setLang('en');
  i18n.applyToDocument(dom.window.document);
  assert.equal(dom.window.document.querySelector('[data-i18n="popupConvertLatest"]').textContent, 'Convert Latest Reply');
  assert.equal(dom.window.document.querySelector('[data-i18n="navKb"]').textContent, 'Offline Knowledge Base');

  i18n.setLang('zh');
  i18n.applyToDocument(dom.window.document);
  assert.equal(dom.window.document.querySelector('[data-i18n="popupConvertLatest"]').textContent, '转换最新回复');
});

test('V21-P5-3 version alignment and release packager dry-run succeed cleanly', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  const checkOut = execFileSync(process.execPath, [path.join(root, 'scripts/sync-version.cjs'), '--check'], { encoding: 'utf8' });
  assert.ok(checkOut.includes(pkg.version));
  const packOut = execFileSync(process.execPath, [path.join(root, 'scripts/pack-release.cjs'), '--dry-run'], { encoding: 'utf8' });
  assert.ok(packOut.includes(`ChatSavor-v${pkg.version}.zip`));
});
