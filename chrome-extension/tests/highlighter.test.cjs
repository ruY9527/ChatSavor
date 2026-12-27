const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const flush = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

function threeTurns(answers, questions) {
  let html = '';
  for (let i = 0; i < 3; i++) {
    html += `<div data-role="user">${questions ? questions[i] : `Question ${i + 1}`}</div>`;
    html += `<div data-role="assistant">${answers ? answers[i] : `<p>Answer ${i + 1}</p>`}</div>`;
  }
  return html;
}

function setup(t, options = {}) {
  const html = options.html ?? threeTurns(options.answers, options.questions);
  const dom = new JSDOM('<!doctype html><html><head><title>Highlighter - ChatGPT</title></head><body><main>' + html + '</main></body></html>', {
    url: options.url || 'https://chatgpt.com/c/highlight-test',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  t.after(() => w.close());
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  w.Element.prototype.scrollIntoView = function () {};

  const store = {};
  if (options.prefs !== undefined) store.prefs = JSON.stringify(options.prefs);
  else store.prefs = JSON.stringify({ highlighterEnabled: true });
  if (options.highlights !== undefined) store['chatsavor_highlights'] = JSON.stringify(options.highlights);
  const writes = [];
  const storageListeners = [];
  w.chrome = {
    runtime: {
      lastError: null,
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message, callback) {
        const response = { ok: true, mode: 'silent' };
        if (callback) callback(response);
        return Promise.resolve(response);
      },
    },
    storage: {
      local: {
        get(key, callback) {
          if (typeof key === 'string') { callback({ [key]: store[key] }); return; }
          if (Array.isArray(key)) {
            const out = {};
            key.forEach(k => { out[k] = store[k]; });
            callback(out);
            return;
          }
          callback(Object.assign({}, store));
        },
        set(values, callback) { writes.push(values); Object.assign(store, values); if (callback) callback(); },
      },
      onChanged: {
        addListener(fn) { storageListeners.push(fn); },
        removeListener(fn) { const idx = storageListeners.indexOf(fn); if (idx !== -1) storageListeners.splice(idx, 1); },
      },
    },
  };
  w.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = false; }
    observe(el) { this.observed.push(el); }
    disconnect() { this.disconnected = true; }
  };

  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  const document = w.document;
  const adapter = {
    platform: 'chatgpt',
    scan() {},
    getTurns() {
      return [...document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element }));
    },
    getResponses() { return [...document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    findQuestionElement(replyEl) {
      let prev = replyEl.previousElementSibling;
      while (prev) { if (prev.dataset && prev.dataset.role === 'user') return prev; prev = prev.previousElementSibling; }
      return null;
    },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: '' }; },
  };
  if (options.register !== false) w.ChatSavorBridge.register(adapter);
  return {
    w, dom, document, store, writes, storageListeners, adapter,
    bridge: w.ChatSavorBridge,
    minimap: w.ChatSavorMinimap,
    hl: w.ChatSavorHighlighter,
    hlStore: w.ChatSavorHighlightStore,
    core: w.ChatSavorCore,
    domApi: w.ChatSavorDOM,
    md: w.ChatSavorMarkdown,
    prefs: w.ChatSavorPrefs,
    model: w.ChatSavorMultiQAModel,
  };
}

function textNodeOf(element) {
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) nodes.push(n);
  return nodes;
}

function selectRange(p, startNode, startOffset, endNode, endOffset) {
  const range = p.document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode || startNode, endOffset == null ? startOffset : endOffset);
  const selection = p.w.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
}

function selectSubstring(p, element, needle, occurrence = 0) {
  const text = element.textContent;
  let index = -1;
  let from = 0;
  for (let i = 0; i <= occurrence; i++) {
    index = text.indexOf(needle, from);
    if (index === -1) throw new Error('needle not found: ' + needle);
    from = index + needle.length;
  }
  // Map logical offset to the containing text node.
  const walker = p.document.createTreeWalker(element, 4);
  let node;
  let cursor = 0;
  let startNode = null, startOffset = 0, endNode = null, endOffset = 0;
  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    const nodeStart = cursor;
    const nodeEnd = cursor + len;
    if (startNode === null && index >= nodeStart && index < nodeEnd) {
      startNode = node; startOffset = index - nodeStart;
    }
    if (index + needle.length > nodeStart && index + needle.length <= nodeEnd) {
      endNode = node; endOffset = index + needle.length - nodeStart;
    }
    cursor = nodeEnd;
  }
  if (!startNode || !endNode) throw new Error('could not map selection');
  const range = selectRange(p, startNode, startOffset, endNode, endOffset);
  element.dispatchEvent(new p.w.MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  return range;
}

const popover = (p, role) => p.document.querySelector('.ai-saver-highlight-popover-host' + (role ? `[data-role="${role}"]` : ''));
const marks = (p, id) => [...p.document.querySelectorAll('.cs-hl-mark')].filter(m => !id || m.getAttribute('data-cs-hl-id') === id);
const noteDots = p => [...p.document.querySelectorAll('.cs-hl-note-dot')];

async function createHighlight(p, element, needle, color = 'yellow', occurrence = 0) {
  selectSubstring(p, element, needle, occurrence);
  const host = popover(p, 'selection');
  assert.ok(host, 'selection popover must open for ' + needle);
  host.shadowRoot.querySelector(`.cs-hl-color[data-color="${color}"]`).click();
  await flush(10);
  return p.hl.getRecords().slice(-1)[0];
}

test('HL-1 selection popover only triggers inside AI replies with >=2 chars and respects highlighterEnabled', async t => {
  const p = setup(t, {
    html: `<nav>Top navigation links</nav>
      <div data-role="user">User question text here</div>
      <div data-role="assistant"><p id="a1">Artificial intelligence is transforming software engineering.</p><p>Own UI: <span class="ai-saver-host">extension own ui label</span></p></div>`,
  });
  const a1 = p.document.getElementById('a1');
  selectSubstring(p, a1, 'intelligence');
  const host = popover(p, 'selection');
  assert.ok(host, 'selection inside assistant reply opens popover');
  const shadow = host.shadowRoot;
  assert.equal(shadow.querySelectorAll('.cs-hl-color').length, 3);
  assert.ok(shadow.querySelector('.cs-hl-btn-note'));
  assert.ok(shadow.querySelector('.cs-hl-btn-card'));
  assert.ok(shadow.querySelector('.cs-hl-btn-copy'));

  shadow.querySelector('.cs-hl-color[data-color="yellow"]').click();
  await flush(10);
  assert.equal(marks(p).length, 1);
  assert.equal(marks(p)[0].textContent, 'intelligence');
  assert.equal(marks(p)[0].getAttribute('data-cs-hl-color'), 'yellow');
  assert.equal(popover(p, 'selection'), null, 'popover closes after choosing color');
  assert.equal(p.hl.getSummary().count, 1);

  // User input area: no popover
  const userEl = p.document.querySelector('[data-role="user"]');
  selectSubstring(p, userEl, 'question');
  assert.equal(popover(p, 'selection'), null, 'user message selection must not trigger');

  // Navigation area: no popover
  const nav = p.document.querySelector('nav');
  selectSubstring(p, nav, 'navigation');
  assert.equal(popover(p, 'selection'), null, 'nav selection must not trigger');

  // Extension own UI inside reply: no popover
  const own = p.document.querySelector('.ai-saver-host');
  selectSubstring(p, own, 'extension');
  assert.equal(popover(p, 'selection'), null, 'extension UI selection must not trigger');

  // Single char selection: no popover
  selectSubstring(p, a1, 'A');
  assert.equal(popover(p, 'selection'), null, 'selection shorter than 2 chars must not trigger');

  // Preference toggle off -> no popover, on -> works again
  p.prefs.persistPatch({ highlighterEnabled: false });
  selectSubstring(p, a1, 'software');
  assert.equal(popover(p, 'selection'), null, 'disabled highlighter must not open popover');
  p.prefs.persistPatch({ highlighterEnabled: true });
  selectSubstring(p, a1, 'engineering');
  assert.ok(popover(p, 'selection'), 're-enabled highlighter opens popover again');
});

test('HL-2 highlights across inline tags wrap safely, annotate with dot, recolor and delete restores DOM', async t => {
  const html = `<div data-role="user">Q</div><div data-role="assistant"><p id="p">Alpha <strong>beta gamma</strong> delta epsilon.</p></div>`;
  const p = setup(t, { html });
  const reply = p.document.querySelector('[data-role="assistant"]');
  const paragraph = p.document.getElementById('p');
  const originalHtml = paragraph.innerHTML;

  // Select from "pha" in "Alpha " through "delta" text node (spans inline <strong>)
  const nodes = textNodeOf(paragraph);
  assert.equal(nodes.length, 3);
  selectRange(p, nodes[0], 2, nodes[2], 6);
  paragraph.dispatchEvent(new p.w.MouseEvent('mouseup', { bubbles: true, cancelable: true }));
  const host = popover(p, 'selection');
  assert.ok(host);
  host.shadowRoot.querySelector('.cs-hl-color[data-color="green"]').click();
  await flush(10);

  const wrapped = marks(p);
  assert.equal(wrapped.length, 3, 'selection spanning inline tags is split per text node');
  const id = wrapped[0].getAttribute('data-cs-hl-id');
  assert.ok(id);
  assert.ok(wrapped.every(m => m.getAttribute('data-cs-hl-id') === id));
  assert.ok(wrapped.every(m => m.getAttribute('data-cs-hl-color') === 'green'));
  assert.equal(wrapped.map(m => m.textContent).join(''), 'pha beta gamma delta');
  assert.equal(paragraph.textContent, 'Alpha beta gamma delta epsilon.');
  assert.equal(reply.textContent, 'Alpha beta gamma delta epsilon.');

  // Click an existing mark to open editor, switch color and save note with Ctrl+Enter
  wrapped[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const editor = popover(p, 'editor');
  assert.ok(editor, 'clicking a mark opens the annotation editor');
  editor.shadowRoot.querySelector('.cs-hl-editor-color[data-color="blue"]').click();
  await flush(5);
  assert.ok(marks(p).every(m => m.getAttribute('data-cs-hl-color') === 'blue'));
  const input = editor.shadowRoot.querySelector('.cs-hl-note-input');
  input.value = '重点结论';
  input.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  await flush(10);

  assert.equal(popover(p, 'editor'), null, 'Ctrl+Enter saves and closes editor');
  assert.equal(noteDots(p).length, 1);
  assert.equal(noteDots(p)[0].textContent, '✎');
  assert.equal(noteDots(p)[0].getAttribute('data-cs-hl-id'), id);
  const saved = p.hl.getSummary().records[0];
  assert.equal(saved.note, '重点结论');
  assert.equal(saved.color, 'blue');

  // Regenerate annotations and delete the highlight via editor
  marks(p)[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const editor2 = popover(p, 'editor');
  assert.ok(editor2);
  assert.equal(editor2.shadowRoot.querySelector('.cs-hl-note-input').value, '重点结论');
  editor2.shadowRoot.querySelector('.cs-hl-delete').click();
  await flush(10);

  assert.equal(marks(p).length, 0, 'all mark wrappers removed');
  assert.equal(noteDots(p).length, 0, 'note dot removed');
  assert.equal(paragraph.innerHTML, originalHtml, 'DOM structure and whitespace restored after unwrap + normalize');
  assert.equal(p.hl.getSummary().count, 0);

  // Persisted removal reflected in storage after flush
  const stored = JSON.parse(p.store['chatsavor_highlights'] || '[]');
  assert.equal(stored.length, 0);
});

test('HL-3 persists highlights with note and restores correct repeated-word occurrence after reload', async t => {
  const original = '<div data-role="user">Q</div><div data-role="assistant"><p id="p">The target metric appears first. Later the target metric appears again.</p></div>';
  const p = setup(t, { html: original });
  const paragraph = p.document.getElementById('p');
  const text = paragraph.textContent;
  const secondIndex = text.lastIndexOf('target');
  assert.ok(secondIndex > 0);

  const record = await createHighlight(p, paragraph, 'target', 'blue', 1);
  assert.ok(record);
  assert.equal(record.quote, 'target');
  assert.ok(record.prefix.includes('Later the '), 'prefix captures disambiguating context: ' + record.prefix);
  assert.ok(record.suffix.startsWith(' metric'), 'suffix captures context: ' + record.suffix);

  // Add a note through the mark editor
  marks(p)[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const editor = popover(p, 'editor');
  const input = editor.shadowRoot.querySelector('.cs-hl-note-input');
  input.value = '第二次出现才重要';
  input.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
  await flush(15);
  assert.equal(noteDots(p).length, 1);

  const storedRaw = p.store['chatsavor_highlights'];
  assert.ok(storedRaw && storedRaw.includes('第二次出现才重要'), 'note persisted locally');

  // Simulate a fresh page: clear DOM, dispose, re-attach and restore from local store
  p.hl.dispose();
  p.document.querySelector('main').innerHTML = original;
  assert.equal(marks(p).length, 0);
  p.hl.attach(p.adapter);
  await flush(30);

  const restoredMarks = marks(p);
  assert.equal(restoredMarks.length, 1, 'highlight restored after reload');
  assert.equal(restoredMarks[0].textContent, 'target');
  assert.equal(restoredMarks[0].getAttribute('data-cs-hl-color'), 'blue');
  const restoredParagraph = p.document.getElementById('p');
  const range = p.document.createRange();
  range.setStart(restoredParagraph, 0);
  range.setEndBefore(restoredMarks[0]);
  const before = range.toString();
  assert.equal(before.length, secondIndex, 'restored mark wraps the second repeated occurrence, not the first');
  assert.ok(before.endsWith('Later the '));
  assert.equal(noteDots(p).length, 1, 'note dot restored');
  assert.equal(p.hl.getSummary().records[0].note, '第二次出现才重要');
});

test('HL-4 extractMarkdown and DOM.clone stay 100% pure (no note dot / mark leakage)', async t => {
  const p = setup(t, {
    html: `<div data-role="user">Q</div><div data-role="assistant"><p>Key <strong>insight</strong> here.</p></div>`,
  });
  const reply = p.document.querySelector('[data-role="assistant"]');
  const paragraph = reply.querySelector('p');

  const record = await createHighlight(p, paragraph, 'insight', 'yellow');
  p.hl.update(record.id, { note: '批注文字' });
  await flush(10);
  assert.ok(marks(p).length > 0);
  assert.equal(noteDots(p).length, 1);

  const markdown = p.core.extractMarkdown(reply).markdown;
  assert.equal(markdown.trim(), 'Key **insight** here.', 'highlight wrappers unwrap cleanly without altering inline markdown: ' + markdown);
  assert.ok(markdown.includes('Key') && markdown.includes('insight') && markdown.includes('here.'));
  assert.equal(markdown.includes('✎'), false, 'note dot glyph must never leak into markdown');
  assert.equal(markdown.includes('<mark'), false, 'mark tag must not leak into markdown');
  assert.equal(markdown.includes('cs-hl'), false);

  const cloned = p.domApi.clone(reply);
  assert.equal(cloned.querySelector('.cs-hl-note-dot'), null);
  assert.equal(cloned.querySelector('.cs-hl-mark'), null);
  assert.equal(cloned.querySelector('mark'), null);
  assert.equal(cloned.textContent, 'Key insight here.');
  assert.equal(p.domApi.text(reply).includes('✎'), false);
});

test('HL-5 buildDigestMarkdown groups by turn with question/quote/note and applies redaction; EXPORT_DIGEST opens preview', async t => {
  const secret = 'sk-ant-abcdefghijklmnopqrstuvwx';
  const p = setup(t, {
    prefs: { highlighterEnabled: true, redaction: true, redactMode: 'placeholder', redactWords: '' },
    answers: [
      `<p>First answer with key ${secret} and contact ops@example.com in it.</p>`,
      '<p>Second normal answer without secrets but with good line.</p>',
      '<p>Third answer unimportant.</p>',
    ],
  });
  const replies = p.adapter.getResponses();

  const r1 = await createHighlight(p, replies[0], 'key ' + secret, 'yellow');
  p.hl.update(r1.id, { note: '这是密钥，联系 ops@example.com' });
  const r2 = await createHighlight(p, replies[1], 'good line', 'green');
  p.hl.update(r2.id, { note: '值得记住' });
  await flush(15);

  let redactionCalls = 0;
  const originalRedact = p.core.applyRedaction;
  p.core.applyRedaction = function (text) { redactionCalls += 1; return originalRedact.call(this, text); };

  const digest = p.hl.buildDigestMarkdown();
  assert.ok(redactionCalls > 0, 'digest assembly must call ChatSavorCore.applyRedaction');
  assert.ok(digest.includes('### Q1: Question 1'));
  assert.ok(digest.includes('### Q2: Question 2'));
  const q1Idx = digest.indexOf('### Q1');
  const r1Idx = digest.indexOf('**批注**：这是密钥');
  const q2Idx = digest.indexOf('### Q2');
  const r2Idx = digest.indexOf('**批注**：值得记住');
  assert.ok(q1Idx !== -1 && r1Idx !== -1 && q2Idx !== -1 && r2Idx !== -1);
  assert.ok(q1Idx < r1Idx && r1Idx < q2Idx && q2Idx < r2Idx, 'digest preserves turn and highlight order');
  assert.ok(digest.includes('[REDACTED_KEY]'), 'secret key redacted in quote');
  assert.ok(digest.includes('[REDACTED_EMAIL]'), 'email redacted in note');
  assert.equal(digest.includes(secret), false, 'raw key must not appear in digest');
  assert.equal(digest.includes('ops@example.com'), false, 'raw email must not appear in digest');
  assert.ok(digest.includes('> '), 'quotes rendered as Markdown blockquotes');
  assert.equal(digest.includes('Third answer unimportant'), false, 'non-highlighted turns are excluded');
  assert.ok(digest.includes('good line'));

  const noQuestions = p.hl.buildDigestMarkdown({ includeQuestions: false });
  assert.equal(noQuestions.includes('### Q1'), false, 'includeQuestions:false omits question headers');
  assert.ok(noQuestions.includes('good line'));

  const res = p.bridge.handle('EXPORT_DIGEST');
  assert.equal(res.ok, true);
  assert.equal(res.digest, true);
  assert.equal(res.highlightCount, 2);
  const modalHost = p.document.querySelector('.ai-saver-modal-host');
  assert.ok(modalHost, 'preview modal opens');
  const modalShadow = modalHost.shadowRoot;
  assert.match(modalShadow.querySelector('h2').textContent, /精华摘要/);
  const previewHtml = modalShadow.querySelector('.preview').innerHTML;
  const previewText = modalShadow.querySelector('.preview').textContent;
  assert.ok(previewText.includes('值得记住'));
  assert.ok(previewText.includes('这是密钥'));
  assert.equal(previewHtml.includes(secret), false);
  assert.equal(previewHtml.includes('ops@example.com'), false);
});

test('HL-6 Chat Minimap shows highlightCount, badges, highlighted filter, tick markers and exports digest', async t => {
  const p = setup(t, { answers: ['<p>Answer one first sentence.</p>', '<p>Second answer body.</p>', '<p>Third answer final.</p>'] });
  const replies = p.adapter.getResponses();
  const r1 = await createHighlight(p, replies[0], 'one first', 'yellow');
  const r3 = await createHighlight(p, replies[2], 'answer final', 'yellow');
  await flush(20);

  p.minimap.open();
  const host = p.document.querySelector('.ai-saver-minimap-host');
  assert.ok(host);
  const shadow = host.shadowRoot;
  const state = p.minimap.getState();
  assert.equal(state.items.length, 3);
  assert.deepEqual(Array.from(state.items, i => i.highlightCount), [1, 0, 1]);
  assert.equal(shadow.querySelectorAll('.mm-hl-badge')[0].textContent, '✎ 1');
  assert.equal(shadow.querySelectorAll('.mm-hl-badge').length, 2);
  assert.ok(shadow.querySelectorAll('.mm-tick')[0].classList.contains('has-highlight'));
  assert.equal(shadow.querySelectorAll('.mm-tick')[1].classList.contains('has-highlight'), false);

  // Filter chip ✎ 含高亮
  const chip = shadow.querySelector('.mm-chip[data-filter="highlighted"]');
  assert.ok(chip, 'highlight filter chip exists');
  assert.match(chip.textContent, /含高亮/);
  chip.click();
  assert.equal(p.minimap.getState().filter, 'highlighted');
  assert.equal(shadow.querySelectorAll('.mm-item').length, 2);
  const visibleQuestions = [...shadow.querySelectorAll('.mm-question')].map(n => n.textContent);
  assert.ok(visibleQuestions.some(t => t.includes('Question 1')));
  assert.ok(visibleQuestions.some(t => t.includes('Question 3')));
  assert.equal(visibleQuestions.some(t => t.includes('Question 2')), false);

  // Footer export digest
  const digestBtn = shadow.querySelector('.mm-export-digest');
  assert.ok(digestBtn);
  assert.equal(digestBtn.hidden, false, 'export digest button visible when highlights exist');
  digestBtn.click();
  const modalHost = p.document.querySelector('.ai-saver-modal-host');
  assert.ok(modalHost, 'footer button opens digest preview');
  const previewText = modalHost.shadowRoot.querySelector('.preview').textContent;
  assert.ok(previewText.includes('one first') && previewText.includes('answer final'));

  // Remove highlights one by one: counts and footer button update automatically
  p.hl.remove(r1.id);
  await flush(10);
  assert.deepEqual(Array.from(p.minimap.getState().items, i => i.highlightCount), [0, 0, 1]);
  assert.equal(digestBtn.hidden, false);
  p.hl.remove(r3.id);
  await flush(10);
  assert.deepEqual(Array.from(p.minimap.getState().items, i => i.highlightCount), [0, 0, 0]);
  assert.equal(digestBtn.hidden, true, 'export digest button hides when no highlights remain');
});

test('HL-7 SPA route switches clear decorations and restore per URL; dispose removes hosts/listeners with no leaks', async t => {
  const originalHtml = threeTurns(['<p>Answer one alpha.</p>', '<p>Answer two beta.</p>', '<p>Answer three gamma.</p>']);
  const p = setup(t, { html: originalHtml, url: 'https://chatgpt.com/c/route-a' });
  await flush(15);
  const replies = p.adapter.getResponses();
  const rec = await createHighlight(p, replies[0], 'alpha', 'yellow');
  p.hl.update(rec.id, { note: 'route A note' });
  await flush(15);
  assert.ok(marks(p).length > 0);
  assert.equal(noteDots(p).length, 1);

  // Open another selection popover before route switch
  selectSubstring(p, p.document.querySelectorAll('[data-role="assistant"]')[1], 'beta');
  assert.ok(popover(p, 'selection'));
  const events = [];
  const listener = e => events.push(e.detail);
  p.w.addEventListener('chatsavor:highlights-changed', listener);

  // SPA pushState + minimap sync triggers route change
  p.w.history.pushState({}, '', '/c/route-b');
  p.minimap.sync();
  await flush(25);
  assert.equal(marks(p).length, 0, 'old route marks cleared');
  assert.equal(noteDots(p).length, 0, 'old route note dots cleared');
  assert.equal(p.document.querySelectorAll('.ai-saver-highlight-popover-host').length, 0, 'popovers cleared on route switch');
  assert.equal(p.hl.getSummary().count, 0, 'new route has no highlights');
  assert.equal(popover(p, 'selection'), null);

  // Navigate back to route A: persisted highlight restores automatically
  p.w.history.pushState({}, '', '/c/route-a');
  p.minimap.sync();
  await flush(30);
  assert.equal(marks(p).length, 1, 'highlight for route A restored on return');
  assert.equal(marks(p)[0].textContent, 'alpha');
  assert.equal(noteDots(p).length, 1);
  assert.equal(p.hl.getSummary().count, 1);

  // Open popover again then full dispose (hot reload / bridge dispose)
  selectSubstring(p, replies[1], 'beta');
  assert.ok(popover(p, 'selection'));
  p.bridge.dispose();
  assert.equal(marks(p).length, 0);
  assert.equal(noteDots(p).length, 0);
  assert.equal(p.document.querySelectorAll('.ai-saver-highlight-popover-host').length, 0);
  assert.equal(p.document.querySelectorAll('style[data-chatsavor-highlight-style]').length, 0);
  assert.equal(p.hl.getState().attached, false);
  p.w.removeEventListener('chatsavor:highlights-changed', listener);

  // After dispose, new selections must not mount popovers (no leaked listeners)
  const reply = p.document.querySelectorAll('[data-role="assistant"]')[1];
  selectSubstring(p, reply, 'beta');
  await flush(10);
  assert.equal(popover(p, 'selection'), null, 'disposed highlighter must not respond to selections');
  assert.equal(p.document.querySelectorAll('.cs-hl-mark').length, 0);
  p.bridge.dispose();
});

test('HL-8 highlight-store supports add/update/list/countByTurn/clearByUrl with stable local fallback', async t => {
  const p = setup(t, { register: false });
  const urlA = p.hlStore.normalize({ urlHash: 'u_a', turnHash: 't1', color: 'green', quote: 'alpha', prefix: 'pre', suffix: 'suf', note: 'n1' });
  const urlB = p.hlStore.normalize({ urlHash: 'u_b', turnHash: 't2', color: 'invalid', quote: 'beta' });
  assert.equal(urlB.color, 'yellow');
  const savedA = await p.hlStore.add(urlA);
  const savedB = await p.hlStore.add(urlB);
  assert.ok(savedA.id && savedA.createdAt && savedA.updatedAt);
  const listA = await p.hlStore.listByUrl('u_a');
  assert.equal(listA.length, 1);
  assert.equal(listA[0].quote, 'alpha');
  const counts = await p.hlStore.countByTurn('u_a');
  assert.equal(counts.t1, 1);
  const updated = await p.hlStore.update(savedA.id, { note: 'updated note', color: 'blue' });
  assert.equal(updated.note, 'updated note');
  assert.equal(updated.color, 'blue');
  const removed = await p.hlStore.remove(savedB.id);
  assert.equal(removed, true);
  assert.equal((await p.hlStore.listByUrl('u_b')).length, 0);
  await p.hlStore.add(p.hlStore.normalize({ urlHash: 'u_c', turnHash: 't3', quote: 'gamma' }));
  await p.hlStore.clearByUrl('u_c');
  assert.equal((await p.hlStore.listByUrl('u_c')).length, 0);
  assert.equal((await p.hlStore.listByUrl('u_a')).length, 1);
});

test('HL-9 persists source metadata, serializes rapid add+update, and supports importRecords merge/overwrite', async t => {
  const p = setup(t, {
    html: '<div data-role="user">Q</div><div data-role="assistant"><p id="p">Persistent metadata check.</p></div>',
    url: 'https://grok.com/c/meta-1',
  });
  const paragraph = p.document.getElementById('p');
  selectSubstring(p, paragraph, 'metadata');
  const host = popover(p, 'selection');
  assert.ok(host);
  // Click "批注" (triggers add + immediately opens editor), then save note right away
  host.shadowRoot.querySelector('.cs-hl-btn-note').click();
  const editor = popover(p, 'editor');
  assert.ok(editor);
  const input = editor.shadowRoot.querySelector('.cs-hl-note-input');
  input.value = '快速保存的批注';
  editor.shadowRoot.querySelector('.cs-hl-save').click();
  await flush(30);

  const persisted = await p.hlStore.listAll();
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].note, '快速保存的批注');
  assert.equal(persisted[0].sourceUrl, 'https://grok.com/c/meta-1');
  assert.ok(persisted[0].title, 'title should be captured');
  assert.ok(persisted[0].platform, 'platform should be captured');

  // importRecords merge & overwrite
  const extra = p.hlStore.normalize({ id: 'hl_ext_1', urlHash: 'u_ext', quote: 'Imported quote', note: 'from backup', sourceUrl: 'https://claude.ai/chat/1', title: 'Claude', platform: 'Claude' });
  const merged = await p.hlStore.importRecords([extra], 'merge');
  assert.equal(merged.imported, 1);
  assert.equal(merged.total, 2);

  const overwritten = await p.hlStore.importRecords([extra], 'overwrite');
  assert.equal(overwritten.total, 1);
  assert.equal((await p.hlStore.listAll())[0].id, 'hl_ext_1');
});

test('HL-10 auto-restores highlights when SPA replies render asynchronously via MutationObserver', async t => {
  const url = 'https://grok.com/c/async-restore';
  const p0 = setup(t, { html: '<div data-role="user">Q</div><div data-role="assistant"><p>Async loaded Grok response text.</p></div>', url });
  const urlHash = p0.hl.getState().urlHash;
  const savedRecord = p0.hlStore.normalize({
    urlHash,
    turnHash: 'stale-or-matching',
    color: 'green',
    quote: 'Grok response',
    prefix: 'Async loaded ',
    suffix: ' text.',
    note: 'async note',
    sourceUrl: url,
  });

  // Start with empty <main>, then append reply asynchronously after attach
  const p = setup(t, { html: '', url, highlights: [savedRecord] });
  await flush(30);
  assert.equal(marks(p).length, 0, 'no marks before replies exist');

  const main = p.document.querySelector('main');
  const reply = p.document.createElement('div');
  reply.setAttribute('data-role', 'assistant');
  reply.innerHTML = '<p>Async loaded Grok response text.</p>';
  main.appendChild(reply);

  await flush(350);
  assert.equal(marks(p).length, 1, 'MutationObserver restores highlight after async render');
  assert.equal(marks(p)[0].textContent, 'Grok response');
  assert.equal(noteDots(p).length, 1);
});

test('HL-11 clicking outside annotation editor auto-saves dirty note while Escape cancels', async t => {
  const p = setup(t, { html: '<div data-role="user">Q</div><div data-role="assistant"><p id="p">Click outside save check.</p></div>' });
  const paragraph = p.document.getElementById('p');
  const rec = await createHighlight(p, paragraph, 'outside', 'yellow');

  // Open editor, type note, click outside -> should auto-save
  marks(p, rec.id)[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const editor1 = popover(p, 'editor');
  assert.ok(editor1);
  editor1.shadowRoot.querySelector('.cs-hl-note-input').value = '点击外部自动保存';
  p.document.body.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  await flush(20);
  assert.equal(popover(p, 'editor'), null);
  assert.equal(p.hl.getSummary().records[0].note, '点击外部自动保存');
  assert.equal((await p.hlStore.listAll())[0].note, '点击外部自动保存');

  // Open editor again, edit note, press Escape -> should cancel without overwriting
  marks(p, rec.id)[0].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const editor2 = popover(p, 'editor');
  assert.ok(editor2);
  const input2 = editor2.shadowRoot.querySelector('.cs-hl-note-input');
  input2.value = '会被取消的修改';
  input2.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await flush(20);
  assert.equal(popover(p, 'editor'), null);
  assert.equal(p.hl.getSummary().records[0].note, '点击外部自动保存');
});

test('HL-12 buildDigestMarkdown preserves highlights with drifted turnHash and openQuoteCard lazy-load uses anchorRect', async t => {
  const url = 'https://grok.com/c/drift-digest';
  const p0 = setup(t, { html: '<div data-role="user">My Q</div><div data-role="assistant"><p>Drifted turn answer body.</p></div>', url });
  const urlHash = p0.hl.getState().urlHash;
  const drifted = [
    p0.hlStore.normalize({ urlHash, turnHash: 'old_drifted_hash', quote: 'answer body', note: 'matched by quote' }),
    p0.hlStore.normalize({ urlHash, turnHash: 'gone_turn_hash', quote: 'No longer in DOM', note: 'fallback bucket' }),
  ];
  const p = setup(t, {
    html: '<div data-role="user">My Q</div><div data-role="assistant"><p>Drifted turn answer body.</p></div>',
    url,
    highlights: drifted,
  });
  await flush(30);

  const md = p.hl.buildDigestMarkdown();
  assert.ok(md.includes('answer body'), 'quote matched to turn even when turnHash drifted');
  assert.ok(md.includes('matched by quote'));
  assert.ok(md.includes('其他高亮摘录'), 'unmatched highlights preserved in fallback section');
  assert.ok(md.includes('No longer in DOM'));

  // openQuoteCard lazy-load path must not throw ReferenceError on anchorRect
  p.w.ChatSavorCardImage = null;
  let cardRendered = false;
  p.w.ChatSavorLazyLoader = {
    ensureLoaded() {
      p.w.ChatSavorCardImage = {
        renderToBlobs() {
          cardRendered = true;
          return Promise.resolve({ blobs: [] });
        },
      };
      return Promise.resolve({ ok: true });
    },
  };
  p.hl.openQuoteCard('Test quote', { left: 100, top: 100, width: 50, height: 20, bottom: 120 });
  await flush(30);
  assert.equal(cardRendered, true, 'lazy-loaded card renderer should run without ReferenceError');
});

test('HL-13 mark and note dot expose hover tooltip with annotation content and update live', async t => {
  const p = setup(t, { html: '<div data-role="user">Q</div><div data-role="assistant"><p id="p">Tooltip preview target text.</p></div>' });
  const rec = await createHighlight(p, p.document.getElementById('p'), 'Tooltip preview', 'yellow');
  assert.equal(marks(p, rec.id)[0].getAttribute('title'), '点击添加/编辑批注');

  p.hl.update(rec.id, { note: '这是悬停可见的批注' });
  await flush(10);
  assert.equal(marks(p, rec.id)[0].getAttribute('title'), '批注：这是悬停可见的批注');
  assert.equal(noteDots(p)[0].getAttribute('title'), '批注：这是悬停可见的批注');
});

test('HL-14 options KB highlights panel renders, filters, edits inline and deletes highlights', async t => {
  const html = read('src/options/options.html');
  const dom = new JSDOM(html, { url: 'chrome-extension://test-id/src/options/options.html', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  const w = dom.window;
  t.after(() => w.close());
  const store = {
    chatsavor_highlights: JSON.stringify([
      { id: 'hl_1', urlHash: 'u1', color: 'yellow', quote: 'Diffusion residual network', note: '核心架构思路', sourceUrl: 'https://grok.com/c/1', title: 'HSI-MSI 讨论', platform: 'Grok', createdAt: 1000, updatedAt: 2000 },
      { id: 'hl_2', urlHash: 'u2', color: 'blue', quote: 'Mamba state space', note: '', sourceUrl: 'https://claude.ai/chat/2', title: 'Mamba 笔记', platform: 'Claude', createdAt: 1500, updatedAt: 1500 },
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
      onChanged: { addListener() {}, removeListener() {} },
    },
  };
  w.eval(read('src/lib/highlight-store.js'));
  w.eval(read('src/options/options.js'));
  await flush(40);

  const items = () => [...w.document.querySelectorAll('#highlightsList .hl-item')];
  assert.equal(items().length, 2, 'renders both highlights');
  assert.ok(items()[0].querySelector('.hl-note').textContent.includes('核心架构思路'));
  assert.equal(items()[0].querySelector('.hl-btn-link').getAttribute('href'), 'https://grok.com/c/1');

  // Filter: only notes
  w.document.getElementById('highlightsOnlyNotes').checked = true;
  w.document.getElementById('highlightsOnlyNotes').dispatchEvent(new w.Event('change'));
  await flush(30);
  assert.equal(items().length, 1);

  // Inline edit note
  items()[0].querySelector('.hl-btn-edit').click();
  const textarea = items()[0].querySelector('.hl-note-editor textarea');
  assert.ok(textarea);
  textarea.value = '更新后的批注内容';
  items()[0].querySelector('.hl-note-editor .btn').click();
  await flush(30);
  assert.ok(items()[0].querySelector('.hl-note').textContent.includes('更新后的批注内容'));

  // Delete highlight
  items()[0].querySelector('.hl-btn-del').click();
  await flush(30);
  assert.equal(items().length, 0);
  assert.equal(JSON.parse(store.chatsavor_highlights).length, 1);
});

test('HL-15 legacy IndexedDB migration never deadlocks on hung open and bridge supports async MIGRATE_LEGACY_HIGHLIGHTS', async t => {
  const p = setup(t, { html: '<div data-role="user">Q</div><div data-role="assistant"><p>Reply</p></div>', url: 'https://grok.com/c/legacy' });
  // Simulate a hung indexedDB.open() that never fires onsuccess/onerror.
  p.w.indexedDB = {
    open() { return {}; },
  };
  p.hlStore.close();
  const start = Date.now();
  const list = await p.hlStore.listAll();
  const elapsed = Date.now() - start;
  assert.ok(Array.isArray(list));
  assert.ok(elapsed < 1500, 'must resolve via timeout instead of deadlocking');

  // Verify bridge async command handling returns true and sends { ok: true, migrated }
  let registeredListener = null;
  p.w.chrome.runtime.onMessage = {
    addListener(fn) { registeredListener = fn; },
    removeListener() {},
    hasListener(fn) { return fn === registeredListener; },
  };
  p.w.eval(read('src/content/bridge.js'));
  // Force a fresh bridge listener check if already registered by setup()
  p.w.ChatSavorHighlightStore.migrateLegacyFromIndexedDB = () => Promise.resolve({ migrated: 2 });
  const resp = await new Promise((resolve) => {
    const keepAlive = registeredListener({ type: 'CHATSAVOR_COMMAND', command: 'MIGRATE_LEGACY_HIGHLIGHTS' }, {}, resolve);
    assert.equal(keepAlive, true, 'bridge onMessage must return true for async Promise response');
  });
  assert.equal(resp.ok, true);
  assert.equal(resp.migrated, 2);
});

test('HL-16 no localStorage mirroring/fallback in extension context, rollback on write failure, and background CHATSAVOR_HIGHLIGHTS_OP serialization', async t => {
  const p = setup(t, {
    html: '<div data-role="user">Q</div><div data-role="assistant"><p id="a1">Important architectural insight.</p></div>',
    url: 'https://grok.com/c/root-fix',
  });
  // Seed stale webpage localStorage; extension context must IGNORE it.
  p.w.localStorage.setItem('chatsavor_highlights', JSON.stringify([{ id: 'stale_local', quote: 'stale', urlHash: 'x' }]));
  const initial = await p.hlStore.listAll();
  assert.equal(initial.length, 0, 'must not fall back to stale webpage localStorage when chrome.storage.local is empty');

  // Writing a highlight must NOT mirror into webpage localStorage.
  await p.hlStore.add({ id: 'fresh_1', urlHash: 'u1', quote: 'fresh insight', color: 'yellow' });
  const lsAfter = JSON.parse(p.w.localStorage.getItem('chatsavor_highlights') || '[]');
  assert.equal(lsAfter.length, 1);
  assert.equal(lsAfter[0].id, 'stale_local', 'must not overwrite or mirror webpage localStorage in extension context');

  // Simulate Extension context invalidated during createHighlightFromSelection -> optimistic <mark> must roll back.
  const origSet = p.w.chrome.storage.local.set;
  p.w.chrome.storage.local.set = (values, cb) => {
    p.w.chrome.runtime.lastError = { message: 'Extension context invalidated.' };
    if (cb) cb();
    p.w.chrome.runtime.lastError = null;
  };
  const a1 = p.document.getElementById('a1');
  selectSubstring(p, a1, 'architectural');
  const host = popover(p, 'selection');
  assert.ok(host);
  host.shadowRoot.querySelector('.cs-hl-color[data-color="yellow"]').click();
  await flush(30);
  assert.equal(marks(p).length, 0, 'optimistic mark must be rolled back when persistence fails');
  assert.equal(p.hl.getRecords().length, 0, 'in-memory records must be rolled back on write failure');
  p.w.chrome.storage.local.set = origSet;

  // Verify background.js declares CHATSAVOR_HIGHLIGHTS_OP and imports highlight-store.js.
  const bgSource = read('src/background.js');
  assert.ok(bgSource.includes("lib/highlight-store.js"), 'background.js must import lib/highlight-store.js');
  assert.ok(bgSource.includes("CHATSAVOR_HIGHLIGHTS_OP"), 'background.js must handle CHATSAVOR_HIGHLIGHTS_OP');
});
