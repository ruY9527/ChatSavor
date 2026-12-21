const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('V21-P4-1 ChatSavorIncremental tracks conversation cursor without storing prose and marks new items', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/abc?utm=1#top', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {};
  dom.window.chrome = {
    storage: {
      local: {
        get(k, cb) { cb({ [k]: store[k] }); },
        set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
      },
    },
  };
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/incremental-tracker.js'), 'utf8'));
  const inc = dom.window.ChatSavorIncremental;
  assert.equal(inc.normalizeConversationKey('https://chatgpt.com/c/abc/?foo=1#bar'), 'https://chatgpt.com/c/abc');

  const initial = [
    { questionPreview: 'Q1 secret prose', answerPreview: 'A1 secret', answerLength: 10 },
    { questionPreview: 'Q2', answerPreview: 'A2', answerLength: 20 },
  ];
  inc.saveCursor('https://chatgpt.com/c/abc?x=1', initial);
  assert.ok(!store.exportCursors.includes('secret prose'), 'cursor must never persist raw conversation text');

  const later = initial.concat([{ questionPreview: 'Q3', answerPreview: 'A3', answerLength: 30 }]);
  let cursorVal = null;
  inc.getCursor('https://chatgpt.com/c/abc', c => { cursorVal = c; });
  const res = inc.markNewItems(later, cursorVal);
  assert.equal(res.hasHistory, true);
  assert.equal(res.newCount, 1);
  assert.equal(later[0].isNew, false);
  assert.equal(later[1].isNew, false);
  assert.equal(later[2].isNew, true);
});

test('V21-P4-2 options knowledge base supports inline markdown editing and multi-format re-export', async t => {
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/options.html#kb', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {
    history: JSON.stringify([{ id: 'r1', title: 'Test Note', platform: 'ChatGPT', time: '2026-12-09 10:00', markdown: '# Old Body', tags: [] }]),
  };
  const downloads = [];
  dom.window.URL.createObjectURL = () => 'blob:mock';
  dom.window.URL.revokeObjectURL = () => {};
  const origClick = dom.window.HTMLAnchorElement.prototype.click;
  dom.window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  t.after(() => { dom.window.HTMLAnchorElement.prototype.click = origClick; });
  dom.window.chrome = {
    storage: {
      local: {
        get(k, cb) { cb({ [k]: store[k] }); },
        set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
      },
    },
  };
  for (const s of ['src/lib/marked.js', 'src/lib/zip.js', 'src/content/markdown.js', 'src/lib/epub-builder.js', 'src/lib/slides-builder.js', 'src/options/options.js']) {
    dom.window.eval(fs.readFileSync(path.join(root, s), 'utf8'));
  }
  const doc = dom.window.document;
  doc.querySelector('.history-edit-btn').click();
  const editor = doc.querySelector('.history-inline-editor');
  assert.ok(editor);
  editor.value = '# Updated Body\n\nNew paragraph';
  doc.querySelector('.history-save-edit').click();
  await new Promise(r => setTimeout(r, 20));
  assert.ok(JSON.parse(store.history)[0].markdown.includes('# Updated Body'));

  const reexport = doc.querySelector('.history-reexport');
  reexport.value = 'slides';
  reexport.dispatchEvent(new dom.window.Event('change'));
  assert.ok(downloads.some(f => f.endsWith('.slides.html')));
});

test('V21-P4-3 NotebookLM and Open WebUI adapters detect replies out of the box', t => {
  // NotebookLM
  const dom1 = new JSDOM('<!doctype html><html><body><main><div class="from-user-container">Question</div><div class="to-user-container"><div class="message-text-content"><p>NotebookLM answer body</p></div></div></main></body></html>', {
    url: 'https://notebooklm.google.com/notebook/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom1.window.close());
  dom1.window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom1.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  dom1.window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/notebooklm.js'), 'utf8'));
  const st1 = dom1.window.ChatSavorBridge.handle('STATUS');
  assert.equal(st1.status.adapter, 'notebooklm');
  assert.equal(st1.status.responseCount, 1);

  // Open WebUI self-hosted
  const dom2 = new JSDOM('<!doctype html><html><head><meta name="application-name" content="Open WebUI"></head><body><main><div class="chat-user">Hi</div><div id="response-content-container"><p>Self-hosted reply</p></div></main></body></html>', {
    url: 'https://llm.internal.local/c/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom2.window.close());
  dom2.window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom2.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  dom2.window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/openwebui.js'), 'utf8'));
  const st2 = dom2.window.ChatSavorBridge.handle('STATUS');
  assert.equal(st2.status.adapter, 'openwebui');
  assert.equal(st2.status.responseCount, 1);
});
