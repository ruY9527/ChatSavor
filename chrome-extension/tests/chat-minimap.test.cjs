const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

const flush = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

function turnsHtml(count, extra = {}) {
  let html = '';
  for (let i = 1; i <= count; i++) {
    const question = extra.questions && extra.questions[i - 1] ? extra.questions[i - 1] : `Question ${i}`;
    const answer = extra.answers && extra.answers[i - 1] ? extra.answers[i - 1] : `Answer ${i}`;
    html += `<div data-role="user">${question}</div><div data-role="assistant">${answer}</div>`;
  }
  return html;
}

function setup(t, options = {}) {
  const html = options.html ?? turnsHtml(options.count || 3, options);
  const dom = new JSDOM('<!doctype html><html><head><title>Minimap - ChatGPT</title></head><body><main>' + html + '</main></body></html>', {
    url: options.url || 'https://chatgpt.com/c/minimap-test',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  t.after(() => w.close());
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };

  const store = options.sharedStore || {};
  if (!options.sharedStore) {
    if (options.prefs !== undefined) store.prefs = JSON.stringify(options.prefs);
    for (const key of Object.keys(options.storage || {})) store[key] = options.storage[key];
  }
  const writes = [];
  const storageListeners = [];
  const messages = [];
  w.chrome = {
    runtime: {
      lastError: null,
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message, callback) {
        messages.push(message);
        const response = { ok: true, mode: 'silent', written: 1 };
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
  const ioInstances = [];
  w.IntersectionObserver = class {
    constructor(cb, opts) { this.cb = cb; this.options = opts; this.observed = []; this.disconnected = false; ioInstances.push(this); }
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
    getTurns() { return [...document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: element.dataset.thinking || '' }; },
  };
  if (options.register !== false) w.ChatSavorBridge.register(adapter);
  return {
    w, dom, document, store, writes, storageListeners, messages, adapter, ioInstances,
    bridge: w.ChatSavorBridge,
    minimap: w.ChatSavorMinimap,
    model: w.ChatSavorMultiQAModel,
    core: w.ChatSavorCore,
    domApi: w.ChatSavorDOM,
    md: w.ChatSavorMarkdown,
    prefs: w.ChatSavorPrefs,
    storeApi: w.ChatSavorMinimapStore,
  };
}

const hostOf = p => p.document.querySelector('.ai-saver-minimap-host');
const shadowOf = p => { const host = hostOf(p); return host ? host.shadowRoot : null; };
const itemsOf = p => [...shadowOf(p).querySelectorAll('.mm-item')];
const openDrawer = p => { p.w.ChatSavorMinimap.open(); assert.ok(shadowOf(p)); };
const search = (p, value) => {
  const input = shadowOf(p).querySelector('.mm-search');
  input.value = value;
  input.dispatchEvent(new p.w.Event('input', { bubbles: true }));
};

test('CM-1 conversation below minimapMinTurns stays hidden; reaching threshold renders rail; manual toggle forces show/hide', t => {
  const p = setup(t, { count: 2 });
  assert.equal(hostOf(p), null, 'two turns must stay hidden under default threshold 3');
  assert.equal(p.minimap.isVisible(), false);

  const opened = p.bridge.handle('TOGGLE_MINIMAP');
  assert.equal(opened.ok, true);
  assert.equal(opened.minimapOpen, true);
  assert.ok(hostOf(p), 'manual toggle below threshold must force mount');
  const shadow = shadowOf(p);
  assert.equal(shadow.querySelector('.mm-drawer').hidden, false);
  assert.equal(itemsOf(p).length, 2);

  const closed = p.bridge.handle('TOGGLE_MINIMAP');
  assert.equal(closed.ok, true);
  assert.equal(closed.minimapOpen, false);
  assert.equal(hostOf(p), null, 'second toggle below threshold collapses to hidden');

  p.document.querySelector('main').insertAdjacentHTML('beforeend', '<div data-role="user">Question 3</div><div data-role="assistant">Answer 3</div>');
  p.minimap.sync();
  assert.ok(hostOf(p), 'reaching threshold mounts automatically');
  const rail = shadowOf(p).querySelector('.mm-rail');
  assert.equal(rail.hidden, false);
  assert.equal(shadowOf(p).querySelector('.mm-drawer').hidden, true);
  assert.equal(shadowOf(p).querySelectorAll('.mm-tick').length, 3);
  assert.equal(shadowOf(p).querySelector('.mm-count').textContent, '3');

  p.bridge.handle('TOGGLE_MINIMAP');
  assert.equal(shadowOf(p).querySelector('.mm-drawer').hidden, false);
  p.bridge.handle('TOGGLE_MINIMAP');
  assert.ok(hostOf(p), 'above threshold second toggle returns to rail rather than hiding');
  assert.equal(shadowOf(p).querySelector('.mm-rail').hidden, false);
  assert.equal(shadowOf(p).querySelector('.mm-drawer').hidden, true);
});

test('CM-2 clicking an outline item locates and pulses for 1.2s; reply H2/H3 sub-outline jumps to sections; IO tracks current turn', async t => {
  const html = turnsHtml(3, {
    answers: [
      'Plain answer one.',
      '<h2>Intro</h2><p>Body</p><h3>Details</h3><p>More</p>',
      'Plain answer three.',
    ],
  });
  const p = setup(t, { html });
  openDrawer(p);
  const shadow = shadowOf(p);
  const replies = p.adapter.getResponses();
  const questions = [...p.document.querySelectorAll('[data-role="user"]')];
  const scrolls = [];
  const spy = element => { element.scrollIntoView = opts => { scrolls.push({ element, opts }); }; };
  replies.forEach(spy);
  questions.forEach(spy);

  const firstCard = shadow.querySelectorAll('.mm-item')[0];
  firstCard.querySelector('.mm-content').click();
  assert.ok(scrolls.some(s => s.element === replies[0]), 'reply target must scroll');
  assert.ok(scrolls.some(s => s.element === questions[0]), 'question target must scroll');
  assert.equal(scrolls[0].opts.behavior, 'smooth');
  assert.equal(scrolls[0].opts.block, 'start');
  assert.match(replies[0].style.outline, /2px/);
  assert.ok(firstCard.classList.contains('is-current'));
  assert.ok(shadow.querySelectorAll('.mm-tick')[0].classList.contains('is-current'));

  const secondCard = shadow.querySelectorAll('.mm-item')[1];
  const secondToggle = secondCard.querySelector('.mm-heading-toggle');
  assert.equal(secondToggle.hidden, false, 'two headings show the sub-outline toggle');
  assert.equal(shadow.querySelectorAll('.mm-item')[0].querySelector('.mm-heading-toggle').hidden, true);
  assert.equal(shadow.querySelectorAll('.mm-item')[0].querySelectorAll('.mm-subitem').length, 0);
  secondToggle.click();
  const subitems = [...secondCard.querySelectorAll('.mm-subitem')];
  assert.deepEqual(subitems.map(node => node.querySelector('.mm-subtext').textContent), ['Intro', 'Details']);
  const headings = p.model.extractHeadings(replies[1]);
  assert.equal(headings.length, 2);
  assert.deepEqual(Array.from(headings, h => h.level), [2, 3]);
  assert.equal(headings[0].element.tagName, 'H2');
  spy(headings[0].element);
  scrolls.length = 0;
  subitems[0].click();
  assert.ok(scrolls.some(s => s.element === headings[0].element));
  assert.match(headings[0].element.style.outline, /2px/);
  assert.ok(secondCard.classList.contains('is-current'));

  // IntersectionObserver observes turn reply containers with the reading-band rootMargin.
  const io = p.ioInstances[p.ioInstances.length - 1];
  assert.ok(io);
  assert.equal(io.options.rootMargin, '-15% 0px -65% 0px');
  assert.deepEqual(io.observed, replies);
  io.cb([{ target: replies[2], isIntersecting: true, boundingClientRect: { top: 120 } }]);
  assert.ok(shadow.querySelectorAll('.mm-item')[2].classList.contains('is-current'));
  assert.ok(shadow.querySelectorAll('.mm-tick')[2].classList.contains('is-current'));

  await flush(1300);
  assert.equal(replies[0].style.outline, '', 'pulse outline restores after 1.2s');
  assert.equal(headings[0].element.style.outline, '');
});

test('CM-3 keyword search highlights safely (no innerHTML / XSS) and structural chips filter correctly', t => {
  const p = setup(t, {
    register: false,
    count: 3,
    html: turnsHtml(3, {
      questions: [
        'Alpha code question',
        'Beta math question',
        'Gamma table question',
      ],
      answers: [
        'Code answer <pre><code>const x = 1;</code></pre>',
        'Math answer $$x^2$$',
        'Table answer <table><tr><td>cell</td></tr></table>',
      ],
    }),
  });
  // Persist a cursor for the first three turns, then add a fourth turn so the NEW filter has content.
  const firstItems = p.model.collectQAItems(p.adapter);
  p.w.ChatSavorIncremental.saveCursor(p.w.location.href, firstItems);
  p.document.querySelector('main').insertAdjacentHTML('beforeend',
    '<div data-role="user">Delta &lt;img src=x onerror="window.__minimapXss=1"&gt;</div><div data-role="assistant">Delta fresh answer with &lt;script&gt;x&lt;/script&gt;</div>');
  p.bridge.register(p.adapter);
  openDrawer(p);
  const shadow = shadowOf(p);
  assert.equal(itemsOf(p).length, 4);

  // Search is case-insensitive, marks hits with safe DOM nodes, and never injects raw HTML.
  search(p, 'beta');
  assert.equal(itemsOf(p).length, 1);
  assert.equal(shadow.querySelectorAll('.mm-item .mm-hit').length, 1);
  assert.equal(shadow.querySelector('.mm-hit').textContent, 'Beta');
  assert.equal(shadow.querySelector('.mm-question img'), null);
  assert.equal(p.w.__minimapXss, undefined);

  search(p, '<img');
  assert.equal(itemsOf(p).length, 1);
  assert.equal(shadow.querySelector('.mm-question img'), null, 'search must never parse extracted text as HTML');
  assert.match(shadow.querySelector('.mm-question').textContent, /<img/);

  search(p, '');
  assert.equal(itemsOf(p).length, 4);

  const chip = key => shadow.querySelector(`.mm-chip[data-filter="${key}"]`);
  chip('code').click();
  assert.equal(itemsOf(p).length, 1);
  assert.match(itemsOf(p)[0].textContent, /Alpha/);
  assert.ok(chip('code').classList.contains('is-active'));

  chip('math').click();
  assert.equal(itemsOf(p).length, 1);
  assert.match(itemsOf(p)[0].textContent, /Beta/);

  chip('table').click();
  assert.equal(itemsOf(p).length, 1);
  assert.match(itemsOf(p)[0].textContent, /Gamma/);

  chip('new').click();
  assert.equal(itemsOf(p).length, 1);
  assert.match(itemsOf(p)[0].textContent, /Delta/);
  assert.ok(itemsOf(p)[0].querySelector('.mm-new-badge'));

  chip('starred').click();
  assert.equal(itemsOf(p).length, 0);
  assert.ok(shadow.querySelector('.mm-empty'));

  chip('all').click();
  assert.equal(itemsOf(p).length, 4);
  shadow.querySelectorAll('.mm-item')[1].querySelector('.mm-star').click();
  chip('starred').click();
  assert.equal(itemsOf(p).length, 1);
  assert.match(itemsOf(p)[0].textContent, /Beta/);
});

test('CM-4 stars, pinned state and dock position persist locally with hashes only and restore after reload', t => {
  const p = setup(t, {
    count: 3,
    questions: ['SECRET_QUESTION_ALPHA keep private', 'Question 2', 'Question 3'],
    answers: ['SECRET_ANSWER_BETA keep private', 'Answer 2', 'Answer 3'],
  });
  openDrawer(p);
  const shadow = shadowOf(p);
  const firstCard = itemsOf(p)[0];
  firstCard.querySelector('.mm-star').click();
  assert.equal(firstCard.querySelector('.mm-star').textContent, '★');
  assert.equal(firstCard.querySelector('.mm-star').getAttribute('aria-pressed'), 'true');
  assert.ok(shadow.querySelectorAll('.mm-tick')[0].classList.contains('is-starred'));

  shadow.querySelector('.mm-pin').click();
  assert.equal(shadow.querySelector('.mm-pin').getAttribute('aria-pressed'), 'true');

  // Drag the rail grip upward; dockTop is remembered.
  const grip = shadow.querySelector('.mm-rail .mm-grip');
  grip.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true, clientY: 300, button: 0 }));
  p.document.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true, clientY: 180 }));
  p.document.dispatchEvent(new p.w.MouseEvent('mouseup', { bubbles: true, clientY: 180 }));
  const storedRaw = p.store.minimapState;
  assert.ok(storedRaw, 'minimapState must be written to chrome.storage.local');
  assert.equal(storedRaw.indexOf('SECRET_QUESTION_ALPHA'), -1, 'never persist question prose');
  assert.equal(storedRaw.indexOf('SECRET_ANSWER_BETA'), -1, 'never persist answer prose');
  assert.equal(storedRaw.indexOf('keep private'), -1);
  const stored = JSON.parse(storedRaw);
  const keys = Object.keys(stored);
  assert.equal(keys.length, 1);
  assert.equal(keys[0], p.storeApi.hashUrl(p.w.location.href));
  const conv = stored[keys[0]];
  assert.equal(conv.starred.length, 1);
  assert.match(conv.starred[0], /^t:[0-9a-f]+:\d+$/);
  assert.equal(conv.pinned, true);
  assert.equal(typeof conv.dockTop, 'number');
  assert.ok(conv.dockTop > 0);
  const localRaw = p.w.localStorage.getItem('chatsavor_minimapState');
  assert.ok(localRaw);
  assert.equal(localRaw.indexOf('SECRET_QUESTION_ALPHA'), -1);

  // Reload into a brand-new document with the same extension storage.
  const p2 = setup(t, {
    sharedStore: p.store,
    count: 3,
    questions: ['SECRET_QUESTION_ALPHA keep private', 'Question 2', 'Question 3'],
    answers: ['SECRET_ANSWER_BETA keep private', 'Answer 2', 'Answer 3'],
  });
  openDrawer(p2);
  const shadow2 = shadowOf(p2);
  const card2 = itemsOf(p2)[0];
  assert.equal(card2.querySelector('.mm-star').textContent, '★', 'star restores after reload');
  assert.equal(card2.querySelector('.mm-star').getAttribute('aria-pressed'), 'true');
  assert.ok(shadow2.querySelectorAll('.mm-tick')[0].classList.contains('is-starred'));
  assert.equal(shadow2.querySelector('.mm-pin').getAttribute('aria-pressed'), 'true');
  const host = hostOf(p2);
  assert.equal(host.style.top, conv.dockTop + 'px');
  assert.equal(host.style.transform, 'none');
});

test('CM-5 inline multi-select supports Shift range and exports through applyRedaction for copy, preview and vault', async t => {
  const secret = 'sk-ant-abcdefghijklmnopqrstuvwx';
  const p = setup(t, {
    prefs: { redaction: true, redactMode: 'placeholder', redactWords: '' },
    count: 3,
    questions: ['Q1', 'Q2', 'Q3'],
    answers: [
      `Secret answer ${secret} contact ops@example.com`,
      'Second normal answer',
      'Third answer with 13812345678',
    ],
  });
  openDrawer(p);
  const shadow = shadowOf(p);
  const checks = [...shadow.querySelectorAll('.mm-check')];
  checks[0].click();
  assert.equal(shadow.querySelector('.mm-batch-bar').hidden, false);
  assert.equal(shadow.querySelector('.mm-selected-count').textContent, '已选 1 轮');
  checks[2].dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  assert.equal(shadow.querySelector('.mm-selected-count').textContent, '已选 3 轮');
  assert.ok(checks.every(input => input.checked), 'Shift click selects the contiguous range');
  assert.equal(shadow.querySelector('.mm-default-actions').hidden, true);

  let redactionCalls = 0;
  const originalRedact = p.core.applyRedaction;
  p.core.applyRedaction = function (text) { redactionCalls += 1; return originalRedact.call(this, text); };

  let copied = '';
  Object.defineProperty(p.w.navigator, 'clipboard', {
    configurable: true,
    value: { writeText(text) { copied = text; return Promise.resolve(); } },
  });
  shadow.querySelector('.mm-copy').click();
  await flush(10);
  assert.ok(redactionCalls > 0, 'copy path must call ChatSavorCore.applyRedaction');
  assert.ok(copied.includes('[REDACTED_KEY]'), copied);
  assert.ok(copied.includes('Second normal answer'));
  assert.equal(copied.indexOf(secret), -1);
  assert.equal(copied.indexOf('ops@example.com'), -1);
  assert.equal(copied.indexOf('13812345678'), -1);

  // Vault write also receives redacted content only.
  shadow.querySelector('.mm-vault').click();
  await flush(40);
  const vaultMessage = p.messages.find(m => m && m.type === 'CHATSAVOR_WRITE_VAULT_BATCH');
  assert.ok(vaultMessage, 'vault batch message must be sent');
  const vaultText = JSON.stringify(vaultMessage.files);
  assert.ok(vaultText.includes('[REDACTED_KEY]'));
  assert.equal(vaultText.indexOf(secret), -1);
  assert.equal(vaultText.indexOf('13812345678'), -1);

  // Preview merge also renders the redacted Markdown.
  shadow.querySelector('.mm-preview').click();
  const modalHost = p.document.querySelector('.ai-saver-modal-host');
  assert.ok(modalHost, 'preview modal must open');
  const preview = modalHost.shadowRoot.querySelector('.preview');
  assert.ok(preview.textContent.includes('[REDACTED_KEY]'));
  assert.equal(preview.innerHTML.indexOf(secret), -1);
  assert.equal(preview.innerHTML.indexOf('ops@example.com'), -1);

  shadow.querySelector('.mm-cancel').click();
  assert.equal(shadow.querySelector('.mm-batch-bar').hidden, true);
  assert.equal(shadow.querySelector('.mm-default-actions').hidden, false);
  assert.equal(shadow.querySelector('.mm-selected-count').textContent, '已选 0 轮');
});

test('CM-6 minimap host is fully ignored by ChatSavorDOM, Markdown extraction and platform selectors', t => {
  const p = setup(t, { count: 3 });
  openDrawer(p);
  const host = hostOf(p);
  assert.ok(host);
  const shadow = host.shadowRoot;
  assert.ok(shadow.querySelector('.mm-drawer').textContent.includes('对话大纲'));

  // ChatSavorDOM: text(), clone(), roots() and queryAll() must not include minimap UI or its shadow tree.
  assert.equal(p.domApi.text(p.document.body).includes('对话大纲'), false);
  assert.equal(p.domApi.text(p.document.body).includes('打开完整多问答工作台'), false);
  assert.equal(p.domApi.text(host), '');
  const cloned = p.domApi.clone(p.document.body);
  assert.equal(cloned.querySelector('.ai-saver-minimap-host'), null);
  assert.equal(cloned.textContent.includes('打开完整多问答工作台'), false);
  assert.equal(p.domApi.roots().includes(shadow), false);
  assert.equal(p.domApi.queryAll('button').some(node => node.textContent.includes('预览合并')), false);

  // Markdown extraction over the whole body never picks up minimap labels/buttons.
  const extracted = p.md.extract(p.document.body);
  assert.equal(extracted.markdown.includes('对话大纲'), false);
  assert.equal(extracted.markdown.includes('打开完整多问答工作台'), false);
  assert.equal(extracted.markdown.includes('预览合并'), false);
  assert.ok(extracted.markdown.includes('Answer 3'));

  // Platform exclusion selectors include the host class.
  const base = read('src/content/platform-base.js');
  const domJs = read('src/content/dom.js');
  assert.match(base, /DEFAULT_EXCLUDED_SELECTOR[\s\S]*\.ai-saver-minimap-host/);
  assert.match(domJs, /OWN_UI[\s\S]*\.ai-saver-minimap-host/);
  for (const file of ['src/content/platforms/deepseek.js', 'src/content/platforms/yuanbao.js', 'src/content/platforms/kimi.js']) {
    assert.match(read(file), /\.ai-saver-minimap-host/, file + ' must exclude minimap host');
  }
});

test('CM-7 SPA route switch resets search/selection and reloads stars; non-active route and dispose leave no host; hot reload has no duplicates', t => {
  const p = setup(t, { count: 3 });
  openDrawer(p);
  let shadow = shadowOf(p);
  search(p, 'question');
  shadow.querySelectorAll('.mm-check')[0].click();
  shadow.querySelectorAll('.mm-star')[0].click();
  assert.equal(shadow.querySelector('.mm-selected-count').textContent, '已选 1 轮');
  assert.equal(shadow.querySelectorAll('.mm-star')[0].textContent, '★');

  p.w.history.pushState({}, '', '/c/another-chat');
  p.minimap.sync();
  shadow = shadowOf(p);
  assert.equal(p.document.querySelectorAll('.ai-saver-minimap-host').length, 1, 'SPA switch must not duplicate host');
  assert.equal(shadow.querySelector('.mm-search').value, '');
  assert.equal(shadow.querySelector('.mm-selected-count').textContent, '已选 0 轮');
  assert.equal(shadow.querySelector('.mm-batch-bar').hidden, true);
  assert.equal(shadow.querySelectorAll('.mm-star')[0].textContent, '☆', 'new conversation has its own star state');
  assert.equal(p.minimap.getState().search, '');
  assert.equal(p.minimap.getState().selectedIds.length, 0);

  // Inactive SPA route hides the minimap and disconnects its observer.
  const ioBefore = p.ioInstances[p.ioInstances.length - 1];
  assert.ok(ioBefore);
  p.minimap.onRouteChange(p.w.location.href, false);
  assert.equal(hostOf(p), null);
  assert.equal(p.minimap.isVisible(), false);
  assert.equal(ioBefore.disconnected, true, 'inactive route must disconnect IntersectionObserver');
  p.minimap.onRouteChange(p.w.location.href, true);
  assert.ok(hostOf(p));

  // Full dispose (used by bridge.dispose / extension hot reload) removes everything safely.
  p.bridge.dispose();
  assert.equal(p.document.querySelectorAll('.ai-saver-minimap-host').length, 0);
  assert.equal(p.minimap.isVisible(), false);
  assert.equal(p.minimap.status().attached, false);
  assert.doesNotThrow(() => p.minimap.dispose());

  // Re-injecting the content scripts / hot reload must converge on a single mounted host.
  p.w.eval(read('src/content/chat-minimap.js'));
  p.w.ChatSavorMinimap.attach(p.adapter);
  p.w.ChatSavorMinimap.toggle();
  assert.equal(p.document.querySelectorAll('.ai-saver-minimap-host').length, 1);
  assert.ok(hostOf(p));
});

test('CM-8 right-side Artifact/Canvas panel triggers horizontal avoidance and narrow viewport converges to compact trigger', t => {
  const p = setup(t, { count: 3 });
  const host = hostOf(p);
  assert.equal(host.style.right, '0px');
  const aside = p.document.createElement('aside');
  aside.getBoundingClientRect = () => ({ width: 320, height: 600, left: 704, right: 1024, top: 0, bottom: 600 });
  p.document.body.appendChild(aside);
  p.minimap.sync();
  assert.ok(parseFloat(host.style.right) >= 300, 'host shifts left of the right panel, got ' + host.style.right);

  Object.defineProperty(p.w, 'innerWidth', { configurable: true, value: 820 });
  p.minimap.sync();
  const shadow = shadowOf(p);
  assert.equal(shadow.querySelector('.mm-rail').hidden, true);
  assert.equal(shadow.querySelector('.mm-drawer').hidden, true);
  assert.equal(shadow.querySelector('.mm-compact').hidden, false);
  assert.equal(p.minimap.status().mode, 'compact');
  shadow.querySelector('.mm-compact').click();
  assert.equal(shadow.querySelector('.mm-drawer').hidden, false);
  assert.equal(shadow.querySelector('.mm-compact').hidden, true);
});

test('CM-9 manifest, preferences, options page and locale catalogs are wired for minimap', t => {
  const scripts = manifest.content_scripts[0].js;
  const at = name => scripts.indexOf(name);
  assert.ok(at('src/content/multi-qa-model.js') !== -1);
  assert.ok(at('src/content/multi-qa-model.js') < at('src/lib/minimap-store.js'));
  assert.ok(at('src/lib/minimap-store.js') < at('src/content/chat-minimap.js'));
  assert.ok(at('src/content/chat-minimap.js') < at('src/content/platform-base.js'));
  assert.equal(manifest.commands['toggle-minimap'].suggested_key.default, 'Alt+Shift+O');
  assert.ok(manifest.commands['toggle-minimap'].description);
  assert.match(read('src/background.js'), /'toggle-minimap':\s*'TOGGLE_MINIMAP'/);
  assert.match(read('src/popup/popup.html'), /id="toggle-minimap"/);
  assert.match(read('src/popup/controller.js'), /TOGGLE_MINIMAP/);

  const zh = JSON.parse(read('_locales/zh_CN/messages.json'));
  const en = JSON.parse(read('_locales/en/messages.json'));
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  for (const key of ['cmdToggleMinimap', 'popupToggleMinimap']) {
    assert.ok(zh[key] && zh[key].message);
    assert.ok(en[key] && en[key].message);
  }

  // Prefs defaults
  const p = setup(t, { register: false });
  assert.equal(p.prefs.DEFAULTS.minimapEnabled, true);
  assert.equal(p.prefs.DEFAULTS.minimapMinTurns, 3);
  assert.equal(p.prefs.DEFAULTS.minimapDefaultExpanded, false);

  // Options page exposes the controls and saves them immediately on change.
  const optionsDom = new JSDOM(read('src/options/options.html'), {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => optionsDom.window.close());
  const store = {};
  optionsDom.window.chrome = {
    storage: { local: {
      get(key, cb) { const out = {}; out[key] = store[key]; cb(out); },
      set(obj, cb) { Object.assign(store, obj); if (cb) cb(); },
    } },
  };
  optionsDom.window.eval(read('src/options/options.js'));
  const doc = optionsDom.window.document;
  assert.equal(doc.getElementById('minimapEnabled').checked, true);
  assert.equal(doc.getElementById('minimapMinTurns').value, '3');
  assert.equal(doc.getElementById('minimapDefaultExpanded').checked, false);
  doc.getElementById('minimapMinTurns').value = '5';
  doc.getElementById('minimapMinTurns').dispatchEvent(new optionsDom.window.Event('change', { bubbles: true }));
  const saved = JSON.parse(store.prefs);
  assert.equal(saved.minimapMinTurns, 5);
  assert.equal(saved.minimapEnabled, true);
  assert.equal(saved.minimapDefaultExpanded, false);
  assert.equal(optionsDom.window.localStorage.getItem('chatsavor_minimapMinTurns'), '5');

  // Real-time preference sync hides an already-mounted minimap without refreshing the page.
  p.bridge.register(p.adapter);
  assert.ok(hostOf(p));
  const nextPrefs = JSON.stringify({ minimapEnabled: false });
  p.store.prefs = nextPrefs;
  p.storageListeners.forEach(fn => fn({ prefs: { newValue: nextPrefs } }, 'local'));
  assert.equal(hostOf(p), null, 'storage.onChanged must apply minimapEnabled=false live');
  const enabledPrefs = JSON.stringify({ minimapEnabled: true, minimapMinTurns: 3 });
  p.store.prefs = enabledPrefs;
  p.storageListeners.forEach(fn => fn({ prefs: { newValue: enabledPrefs } }, 'local'));
  assert.ok(hostOf(p), 're-enabling restores the minimap live');
});

test('CM-10 rail hover tooltip and toast never collapse into a 20px vertical strip', () => {
  const src = read('src/content/chat-minimap.js');
  assert.match(src, /\.mm-tooltip\{[^}]*width:max-content/);
  assert.match(src, /\.mm-tooltip\{[^}]*min-width:140px/);
  assert.match(src, /\.mm-tooltip\{[^}]*max-width:260px/);
  assert.match(src, /\.mm-tooltip\{[^}]*-webkit-line-clamp:3/);
  assert.match(src, /\.mm-tooltip\[hidden\]\{display:none\}/);
  assert.match(src, /\.mm-toast\{[^}]*width:max-content/);
  assert.match(src, /if \(!isFinite\(n\) \|\| n < 0\) n = 3;/, 'minimapMinTurns=0 must be supported for always-on display');
  assert.match(read('src/options/options.html'), /id="minimapMinTurns"[^>]*min="0"/);
});
