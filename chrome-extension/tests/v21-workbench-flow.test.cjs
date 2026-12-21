const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function contentPage(t, store = {}, onMessage = null) {
  const dom = new JSDOM('<!doctype html><html><head><title>Chat</title></head><body><main><div data-message-author-role="assistant">reply</div></main></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  dom.window.chrome = {
    storage: {
      local: {
        get(key, cb) {
          if (Array.isArray(key)) {
            const out = {};
            key.forEach(k => { out[k] = store[k]; });
            cb(out);
          } else {
            cb({ [key]: store[key] });
          }
        },
        set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      sendMessage(msg, cb) {
        const res = onMessage ? onMessage(msg) : { ok: true, mode: 'silent', filename: 'note.md' };
        if (cb) cb(res);
      },
    },
  };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  return { window: dom.window, document: dom.window.document, core: dom.window.ChatSavorCore, store };
}

test('V21-P2-1 workbench exposes preset quick switcher and applies preset live', async t => {
  const p = contentPage(t);
  p.core.showPreviewModal('# Title\n\nBody', { thinking: 'thought' });
  await new Promise(r => setTimeout(r, 20));
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const presetSel = shadow.querySelector('select.preset-quick-select');
  assert.ok(presetSel, 'preset-quick-select present');
  assert.ok(presetSel.options.length >= 4, 'has placeholder + 3 builtin presets');
  presetSel.value = 'obsidian-archive';
  presetSel.dispatchEvent(new p.window.Event('change'));
  assert.equal(p.core.getPrefs().frontmatter, true);
  assert.equal(p.core.getPrefs().cotMode, 'callout');
});

test('V21-P2-2 workbench exposes vault profile switcher and forwards vaultId on save', async t => {
  let sentMsg = null;
  const store = {
    vaultProfiles: JSON.stringify([{ id: 'work_vault', name: '工作库', subDir: 'AI' }]),
  };
  const p = contentPage(t, store, msg => { sentMsg = msg; return { ok: true, mode: 'silent', filename: 'note.md' }; });
  p.core.showPreviewModal('# Title\n\nBody');
  await new Promise(r => setTimeout(r, 20));
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const vaultSel = shadow.querySelector('select.vault-profile-select');
  assert.ok(vaultSel);
  assert.equal(vaultSel.style.display, '');
  vaultSel.value = 'work_vault';
  vaultSel.dispatchEvent(new p.window.Event('change'));
  const saveVaultBtn = [...shadow.querySelectorAll('button')].find(b => b.textContent === '保存到本地库');
  saveVaultBtn.click();
  await new Promise(r => setTimeout(r, 30));
  assert.ok(sentMsg && sentMsg.type === 'CHATSAVOR_SAVE_TO_VAULT');
  assert.equal(sentMsg.vaultId, 'work_vault');
});

test('V21-P2-3 custom quickAction changes reply pill label and triggers vault save', async t => {
  let sentMsg = null;
  const store = { prefs: JSON.stringify({ quickAction: 'save-vault' }) };
  const p = contentPage(t, store, msg => { sentMsg = msg; return { ok: true, mode: 'silent' }; });
  const replyEl = p.document.querySelector('[data-message-author-role="assistant"]');
  p.core.injectButtonAfter(replyEl, () => {});
  const shadow = p.document.querySelector('.ai-saver-host').shadowRoot;
  const quickBtn = shadow.querySelector('.quick-copy-btn');
  assert.equal(quickBtn.querySelector('.btn-label').textContent, '存本地库');
  quickBtn.click();
  await new Promise(r => setTimeout(r, 30));
  assert.ok(sentMsg && sentMsg.type === 'CHATSAVOR_SAVE_TO_VAULT');
});

test('V21-P2-4 popup exposes open-kb shortcut and renders active status chips', async t => {
  const html = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
  const dom = new JSDOM(html, { url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  const { window } = dom;
  let openedUrl = '';
  const store = {
    prefs: JSON.stringify({ vaultWriteMode: 'append-daily', activeVaultProfile: 'v1', redaction: true }),
    vaultProfiles: JSON.stringify([{ id: 'v1', name: '个人库' }]),
  };
  window.chrome = {
    runtime: { getManifest: () => manifest, openOptionsPage: () => {}, getURL: p => 'chrome-extension://id/' + p },
    tabs: {
      query: async () => [{ id: 1, url: 'https://chatgpt.com/c/1' }],
      create: ({ url }) => { openedUrl = url; },
    },
    storage: { local: { get(keys, cb) { const out = {}; (Array.isArray(keys) ? keys : [keys]).forEach(k => { out[k] = store[k]; }); cb(out); }, set() {} } },
  };
  window.ChatSavorConnection = () => ({ connect: async () => ({ ok: true, status: { version: manifest.version, host: 'chatgpt.com', coreReady: true, markdownReady: true, adapter: 'chatgpt', responseCount: 1, buttonCount: 1 } }) });
  window.eval(fs.readFileSync(path.join(root, 'src/popup/controller.js'), 'utf8'));
  await new Promise(r => setTimeout(r, 20));
  const badges = window.document.getElementById('quick-badges').textContent;
  assert.ok(badges.includes('Daily Note 追加'));
  assert.ok(badges.includes('个人库'));
  assert.ok(badges.includes('隐私脱敏已开'));
  window.document.getElementById('open-kb').click();
  assert.match(openedUrl, /options\.html#kb$/);
});
