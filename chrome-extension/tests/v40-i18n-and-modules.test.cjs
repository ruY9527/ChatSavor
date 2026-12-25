// v4.0.0-beta regression: modular extraction, manifest ordering, and modal i18n.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

function runInDom(dom, file) {
  vm.runInContext(read(file), dom.getInternalVMContext());
}

test('v4.0-beta: manifest loads modal-styles and modal-actions before core.js and preserves multi-qa order', () => {
  const scripts = manifest.content_scripts[0].js;
  const iStyles = scripts.indexOf('src/content/modal-styles.js');
  const iActions = scripts.indexOf('src/content/modal-actions.js');
  const iCore = scripts.indexOf('src/content/core.js');
  assert.ok(iStyles >= 0 && iStyles < iCore);
  assert.ok(iActions >= 0 && iActions < iCore);
  assert.equal(scripts[iCore + 1], 'src/content/multi-qa-model.js');
  assert.equal(scripts[iCore + 2], 'src/content/multi-qa-picker.js');
});

test('v4.0-beta: modal-styles exposes CSS with disabled and semantic copy-status styles', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  runInDom(dom, 'src/content/modal-styles.js');
  const css = dom.window.ChatSavorModalStyles.getModalCss();
  assert.match(css, /\.btn:disabled/);
  assert.match(css, /\.copy-status\.is-info/);
  assert.match(css, /\.copy-status\.is-success/);
  assert.match(css, /\.copy-status\.is-error/);
});

test('v4.0-beta: modal-actions manages status classes, cooldown, flash and reset cleanly', async () => {
  const dom = new JSDOM('<!doctype html><html><body><p id="s"></p><button id="b">.md</button></body></html>', { runScripts: 'outside-only' });
  runInDom(dom, 'src/content/modal-actions.js');
  const api = dom.window.ChatSavorModalActions;
  const statusEl = dom.window.document.getElementById('s');
  const btn = dom.window.document.getElementById('b');

  api.setStatus(statusEl, 'ok', 'success');
  assert.equal(statusEl.classList.contains('is-success'), true);
  assert.equal(statusEl.textContent, 'ok');
  api.setStatus(statusEl, 'err', 'error');
  assert.equal(statusEl.classList.contains('is-success'), false);
  assert.equal(statusEl.classList.contains('is-error'), true);

  api.cooldownBtn(btn, 30);
  assert.equal(btn.disabled, true);
  assert.equal(btn.textContent, '.md');
  assert.equal(btn.classList.contains('is-success'), true);
  await new Promise(r => setTimeout(r, 45));
  assert.equal(btn.disabled, false);
  assert.equal(btn.classList.contains('is-success'), false);

  api.flashBtnSuccess(btn, '✓ Done', 50);
  assert.equal(btn.textContent, '✓ Done');
  assert.equal(btn.disabled, true);
  api.resetBtnState(btn);
  assert.equal(btn.textContent, '.md');
  assert.equal(btn.disabled, false);
});

test('v4.0-beta: i18n provides complete modal zh/en translations without missing keys', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  runInDom(dom, 'src/lib/i18n.js');
  const i18n = dom.window.ChatSavorI18n;
  const modalKeys = Object.keys(i18n.DICT.zh).filter(k => k.startsWith('modal'));
  assert.ok(modalKeys.length >= 20, 'expected >= 20 modal i18n keys');
  i18n.setLang('en');
  for (const key of modalKeys) {
    const val = i18n.t(key, { action: 'DOCX' });
    assert.ok(val && val !== key, 'missing en key: ' + key);
    assert.equal(i18n.DICT.en[key] !== undefined, true, 'DICT.en missing ' + key);
  }
});

test('v4.0-ga: assets-packager emits onProgress events for each image URL', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.btoa = s => Buffer.from(s, 'binary').toString('base64');
  dom.window.atob = s => Buffer.from(s, 'base64').toString('binary');
  runInDom(dom, 'src/lib/zip.js');
  runInDom(dom, 'src/content/assets-packager.js');
  const events = [];
  const md = '![a](data:image/png;base64,iVBORw0KGgo=) ![b](data:image/svg+xml;utf8,%3Csvg%3E%3C/svg%3E)';
  const res = await dom.window.ChatSavorAssets.collectAndFetchAssets(md, {
    onProgress: p => events.push(p),
  });
  assert.equal(res.stats.total, 2);
  assert.equal(events.length, 2);
  assert.equal(events[0].current, 1);
  assert.equal(events[1].current, 2);
  assert.equal(events[1].total, 2);
});

test('v4.0-ga: command palette filters modal buttons and triggers selected action on Enter', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div class="modal"><div class="modal-footer"><button>.md</button><button>.docx</button><button>.zip (离线含图)</button></div></div></body></html>',
    { runScripts: 'outside-only' }
  );
  runInDom(dom, 'src/content/modal-actions.js');
  const modal = dom.window.document.querySelector('.modal');
  let clicked = '';
  modal.querySelectorAll('button').forEach(btn => {
    btn.addEventListener('click', () => { clicked = btn.textContent; });
  });
  const palette = dom.window.ChatSavorModalActions.openCommandPalette(modal);
  assert.ok(palette && palette.input);
  palette.input.value = 'docx';
  palette.input.dispatchEvent(new dom.window.Event('input'));
  assert.equal(palette.list.querySelectorAll('.cs-cmd-item').length, 1);
  palette.input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.equal(clicked, '.docx');
  assert.equal(modal.querySelector('.cs-cmd-overlay'), null);
});
