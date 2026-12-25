// v4.1.0 regression: command palette recent-command pinning & export pre-flight badge.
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

test('v4.1.0: command palette pins recent commands first and invokes onRun callback', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body><div class="modal"><div class="modal-footer"><button>.md</button><button>.docx</button><button>.tex</button></div></div></body></html>',
    { runScripts: 'outside-only' }
  );
  runInDom(dom, 'src/content/modal-actions.js');
  const modal = dom.window.document.querySelector('.modal');
  const recorded = [];
  const palette = dom.window.ChatSavorModalActions.openCommandPalette(modal, {
    recentLabels: ['.tex', '.docx'],
    onRun: label => recorded.push(label),
  });
  const items = Array.from(palette.list.querySelectorAll('.cs-cmd-item'));
  assert.equal(items.length, 3);
  assert.ok(items[0].textContent.includes('.tex'), 'most recent command pinned first');
  assert.ok(items[0].querySelector('.cs-cmd-tag'), 'recent badge rendered');
  assert.ok(items[1].textContent.includes('.docx'));
  assert.equal(items[2].querySelector('.cs-cmd-tag'), null);
  items[0].click();
  assert.deepEqual(recorded, ['.tex']);
});

test('v4.1.0: modal-styles defines cmd-trigger-btn and preflight-badge rules', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  runInDom(dom, 'src/content/modal-styles.js');
  const css = dom.window.ChatSavorModalStyles.getModalCss();
  assert.match(css, /\.cmd-trigger-btn/);
  assert.match(css, /\.preflight-badge/);
  assert.match(css, /\.preflight-badge\.is-warn/);
});

test('v4.1.0: preview modal keeps 12 footer buttons and shows preflight warning for unredacted secrets', () => {
  const dom = new JSDOM('<!doctype html><html><head><title>Preflight</title></head><body></body></html>', {
    url: 'https://chatgpt.com/c/test',
    runScripts: 'outside-only',
  });
  const ctx = dom.getInternalVMContext();
  dom.window.matchMedia = () => ({ matches: false });
  dom.window.chrome = { storage: { local: { get: (k, cb) => cb({}), set: (v, cb) => cb && cb() } } };
  for (const file of manifest.content_scripts[0].js) {
    if (file.startsWith('src/content/platforms/')) continue;
    try { vm.runInContext(read(file), ctx); } catch (ignored) {}
  }
  dom.window.ChatSavorCore.showPreviewModal('Token: sk-ant-abcdefghijklmnopqrstuvwx ![img](https://example.com/a.png)', { mode: 'single' });
  const shadow = dom.window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  assert.equal(shadow.querySelectorAll('.modal-footer button').length, 12, 'footer 12-button contract preserved');
  assert.ok(shadow.querySelector('button.cmd-trigger-btn'), '⌘K header button present');
  const badge = shadow.querySelector('.preflight-badge');
  assert.ok(badge, 'preflight badge rendered');
  assert.match(badge.textContent, /1 图/);
  assert.equal(badge.classList.contains('is-warn'), true);
  assert.match(badge.textContent, /未脱敏/);
});
