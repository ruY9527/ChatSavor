const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const defaults = { includeQuestions: true, qaStyle: 'callout', numbering: true, includeToc: false, cotMode: 'omit', includeCitations: true };

function setup(t, options = {}) {
  const html = options.html ?? Array.from({ length: options.count || 3 }, (_, i) =>
    `<div data-role="user">Question ${i + 1}</div><div data-role="assistant">Answer ${i + 1}</div>`).join('');
  const dom = new JSDOM('<!doctype html><html><head><title>Multi-QA - ChatGPT</title></head><body><main>' + html + '</main></body></html>', {
    url: 'https://chatgpt.com/c/multi-test', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder; // Match the native UTF-8 encoder supplied by Chrome MV3.
  t.after(() => w.close());
  const store = { prefs: JSON.stringify(options.prefs || {}), multiQaPrefs: JSON.stringify(options.multiPrefs || {}) };
  const writes = [];
  const storageListeners = [];
  if (options.chrome !== false) w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) { writes.push(values); Object.assign(store, values); if (callback) callback(); },
      },
      onChanged: { addListener(fn) { storageListeners.push(fn); } },
    },
    runtime: { onMessage: { addListener() {}, removeListener() {} }, sendMessage() { return Promise.resolve({ ok: true }); } },
  };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  const document = w.document;
  const calls = { answer: 0, question: 0 };
  const adapter = {
    platform: 'chatgpt',
    getTurns() { return [...document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { calls.question++; return element.textContent.trim(); },
    extractMarkdown(element) { calls.answer++; return { markdown: element.textContent.trim(), thinking: element.dataset.thinking || '' }; },
  };
  w.ChatSavorBridge.register(adapter);
  return { w, document, store, writes, adapter, calls, model: w.ChatSavorMultiQAModel, picker: w.ChatSavorMultiQAPicker, core: w.ChatSavorCore, md: w.ChatSavorMarkdown };
}

function shadow(p) { return p.document.querySelector('.ai-saver-multiqa-host').shadowRoot; }
function click(p, selector) { shadow(p).querySelector(selector).click(); }
function search(p, value) {
  const input = shadow(p).querySelector('.mqa-search');
  input.value = value; input.dispatchEvent(new p.w.Event('input'));
}
function pref(p, key, value) {
  const control = shadow(p).querySelector(`[data-pref="${key}"]`);
  if (control.type === 'checkbox') control.checked = value;
  else control.value = value;
  control.dispatchEvent(new p.w.Event('change'));
}
function selected(p) { return [...shadow(p).querySelectorAll('.mqa-check')].map(input => input.checked); }
function titles(p) { return [...shadow(p).querySelectorAll('.mqa-question')].map(node => node.textContent); }
const rounds = () => [{ question: 'First\n\nSecond', answer: 'Answer one', thinking: 'Reason one' }, { question: 'Next', answer: 'Answer two', thinking: 'Reason two' }];
function zipEntries(bytes) {
  const files = {};
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files[name] = bytes.subarray(start, start + size).toString('utf8');
    offset = start + size;
  }
  return files;
}
function readBlob(p, blob) {
  return new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result)); reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}

function zipDownloads(p) {
  const downloads = [];
  const revoked = [];
  p.w.URL.createObjectURL = blob => {
    const url = 'blob:multi-qa-' + (downloads.length + 1);
    downloads.push({ blob, url });
    return url;
  };
  p.w.URL.revokeObjectURL = url => revoked.push(url);
  p.w.HTMLAnchorElement.prototype.click = function () {
    assert.equal(this.isConnected, true);
    const download = downloads.find(item => item.url === this.href);
    assert.ok(download); download.filename = this.download;
  };
  p.core.downloadBlob = () => assert.fail('binary ZIP must not pass through the text download helper');
  return { downloads, revoked };
}

test('MQA collect pairs three rounds in original order without extracting and keeps stable IDs', t => {
  const p = setup(t);
  const items = p.model.collectQAItems(p.adapter);
  assert.equal(items.length, 3);
  items.forEach((item, i) => {
    assert.equal(item.questionEl.textContent, 'Question ' + (i + 1));
    assert.equal(item.replyEl.textContent, 'Answer ' + (i + 1));
    assert.equal(item.originalIndex, i); assert.equal(item.hasQuestion, true);
    assert.equal(item.selected, true); assert.equal(item._extracted, null);
  });
  assert.equal(new Set(items.map(item => item.id)).size, 3);
  const again = p.model.collectQAItems(p.adapter);
  assert.deepEqual(Array.from(again, item => item.id), Array.from(items, item => item.id));
  assert.deepEqual(p.calls, { question: 0, answer: 0 });
});

test('MQA collect preserves greetings and consecutive answers, skips blank replies', t => {
  const p = setup(t, { html: '<div data-role="assistant">Greeting</div><div data-role="user">Q</div><div data-role="assistant">A1</div><div data-role="assistant"> \n </div><div data-role="assistant">A2</div>' });
  const items = p.model.collectQAItems(p.adapter);
  assert.equal(items.length, 3); assert.equal(items[0].hasQuestion, false); assert.equal(items[0].questionEl, null);
  assert.equal(items[1].questionEl, items[2].questionEl);
  assert.equal(items[2].answerPreview, 'A2');
});

test('MQA collect falls back to responses and question lookup when turns are empty or absent', t => {
  const p = setup(t);
  p.adapter.getTurns = () => [];
  let lookups = 0;
  p.adapter.findQuestionElement = reply => { lookups++; return reply.previousElementSibling; };
  assert.equal(p.model.collectQAItems(p.adapter)[2].questionPreview, 'Question 3');
  assert.equal(lookups, 3);
  delete p.adapter.getTurns;
  assert.equal(p.model.collectQAItems(p.adapter).length, 3);
  assert.equal(lookups, 6);
  assert.equal(p.calls.answer, 0);
});

test('MQA collect truncates previews and does no conversion on a 60-round conversation', t => {
  const p = setup(t, { count: 60 });
  const first = p.adapter.getResponses()[0]; first.textContent = 'a'.repeat(2400);
  first.previousElementSibling.textContent = 'q'.repeat(300);
  const items = p.model.collectQAItems(p.adapter);
  assert.equal(items.length, 60); assert.equal(items[0].questionPreview.length, 120);
  assert.equal(items[0].answerPreview.length, 160); assert.equal(items[0].charCount, 2400);
  assert.deepEqual(p.calls, { question: 0, answer: 0 });
});

test('MQA thinking badges are scoped to each answer instead of the shared conversation parent', t => {
  const p = setup(t, { html: '<div data-role="assistant"><div class="reasoning">Reason</div>Answer 1</div><div data-role="assistant">Answer 2</div>' });
  const items = p.model.collectQAItems(p.adapter);
  assert.equal(items[0].hasThinking, true); assert.equal(items[1].hasThinking, false);
  p.picker.open(p.adapter);
  assert.equal(shadow(p).querySelectorAll('.missing').length, 2);
  const cards = [...shadow(p).querySelectorAll('.mqa-item')];
  assert.match(cards[0].textContent, /含思考/); assert.doesNotMatch(cards[1].textContent, /含思考/);
});

test('MQA extract caches Markdown, thinking and citations without mutating the document', t => {
  const p = setup(t, { html: '<div data-role="user">Q</div><div data-role="assistant" data-thinking="Reason"><a href="https://example.com/source">Source</a></div>' });
  const item = p.model.collectQAItems(p.adapter)[0];
  const html = p.document.body.innerHTML;
  const result = p.model.extractQAItem(p.adapter, item);
  assert.equal(result.questionMd, 'Q'); assert.equal(result.answerMd, 'Source'); assert.equal(result.thinking, 'Reason');
  assert.equal(result.citations[0].url, 'https://example.com/source');
  assert.equal(p.model.extractQAItem(p.adapter, item), result);
  assert.deepEqual(p.calls, { question: 1, answer: 1 });
  assert.equal(p.document.body.innerHTML, html);
});

test('MQA extract uses core fallback for questions and handles missing questions', t => {
  const p = setup(t);
  delete p.adapter.extractQuestion;
  const item = p.model.collectQAItems(p.adapter)[0];
  item.questionEl.innerHTML = '<strong>Question</strong>';
  assert.equal(p.model.extractQAItem(p.adapter, item).questionMd, '**Question**');
  item._extracted = null; item.questionEl = null;
  assert.equal(p.model.extractQAItem(p.adapter, item).questionMd, '');
});

const templates = {
  callout: '> [!question] 提问 1\n> First\n>\n> Second\n\nAnswer one',
  heading: '## Q1：First Second\n\n### 提问\n\nFirst\n\nSecond\n\n### 回答\n\nAnswer one',
  quote: '> **提问 1**：\n> First\n>\n> Second\n\nAnswer one',
  dialogue: '## 👤 提问 1\n\nFirst\n\nSecond\n\n## 🤖 回答 1\n\nAnswer one',
};
for (const [qaStyle, expected] of Object.entries(templates)) {
  test('MQA compose emits exact ' + qaStyle + ' template', t => {
    const p = setup(t);
    assert.equal(p.model.composeMultiQAMarkdown([rounds()[0]], { qaStyle }), expected);
    const noNumbers = p.model.composeMultiQAMarkdown([rounds()[0]], { qaStyle, numbering: false });
    assert.doesNotMatch(noNumbers, /提问 1|回答 1|Q1/);
    assert.match(noNumbers, /First/); assert.match(noNumbers, /Answer one/);
  });
}

test('MQA compose omits questions, numbers answers, skips empty items and inserts a directory', t => {
  const p = setup(t);
  const result = p.model.composeMultiQAMarkdown([{ question: ' ', answer: '' }, ...rounds()], { includeQuestions: false, includeToc: true });
  assert.equal(result, '## 目录\n\n1. 回答 1\n2. 回答 2\n\n---\n\n## 回答 1\n\nAnswer one\n\n---\n\n## 回答 2\n\nAnswer two');
  assert.equal(p.model.composeMultiQAMarkdown([{ question: '', answer: 'Greeting' }]), 'Greeting');
  assert.equal(p.model.composeMultiQAMarkdown([], { includeToc: true }), '');
  assert.match(p.model.composeMultiQAMarkdown(rounds(), { includeToc: true }), /^## 目录\n\n1\. First Second\n2\. Next\n\n---/);
});

for (const cotMode of ['details', 'callout', 'omit']) {
  test('MQA compose applies thinking mode to every round: ' + cotMode, t => {
    const p = setup(t);
    const result = p.model.composeMultiQAMarkdown(rounds(), { cotMode });
    if (cotMode === 'omit') assert.doesNotMatch(result, /Reason/);
    else {
      assert.match(result, /Reason one/); assert.match(result, /Reason two/);
      assert.equal((result.match(cotMode === 'details' ? /<details>/g : /\[!abstract\]/g) || []).length, 2);
    }
  });
}

test('MQA compose globally deduplicates citation URLs, remaps local markers and never mutates inputs', t => {
  const p = setup(t);
  const items = [
    { question: 'Q1', answer: '[A](https://example.com/a) [^7]', citations: [{ index: 7, title: 'A', url: 'https://example.com/a' }] },
    { question: 'Q2', answer: '[B](https://example.com/b) and [A](https://example.com/a)', citations: [{ index: 1, title: 'B', url: 'https://example.com/b' }, { index: 2, title: 'Again A', url: 'https://example.com/a' }] },
  ];
  const before = JSON.stringify(items);
  const result = p.model.composeMultiQAMarkdown(items);
  assert.match(result, /\[A\]\(https:\/\/example.com\/a\) \[\^1\]/);
  assert.match(result, /\[B\]\(https:\/\/example.com\/b\) \[\^2\]/);
  assert.equal((result.match(/^\[\^\d+\]:/gm) || []).length, 2);
  assert.doesNotMatch(result, /\[\^7\]/); assert.equal(JSON.stringify(items), before);
  const disabled = p.model.composeMultiQAMarkdown(items, { includeCitations: false });
  assert.doesNotMatch(disabled, /^\[\^\d+\]:/m);
});

test('MQA citation annotation leaves Markdown links in code samples unchanged', t => {
  const p = setup(t);
  const code = '```md\n[A](https://example.com/a)\n```\n`[A](https://example.com/a)`';
  const result = p.model.composeMultiQAMarkdown([{ answer: code + '\n[A](https://example.com/a)', citations: [{ url: 'https://example.com/a', title: 'A' }] }]);
  assert.ok(result.startsWith(code + '\n[A](https://example.com/a) [^1]'));
});

test('MQA repeated local citation markers on one line all use the global numbering', t => {
  const p = setup(t);
  const result = p.model.composeMultiQAMarkdown([{ answer: '[A](https://example.com/a) [^9] and [A](https://example.com/a) [^9]', citations: [{ url: 'https://example.com/a' }] }]);
  assert.equal((result.match(/\) \[\^1\]/g) || []).length, 2);
  assert.doesNotMatch(result, /\[\^9\]/);
});

test('MQA render integration produces all question cards with their custom numbered labels', t => {
  const p = setup(t);
  const rendered = p.document.createElement('div');
  rendered.innerHTML = p.md.render(p.model.composeMultiQAMarkdown(rounds()));
  assert.equal(rendered.querySelectorAll('.cs-question-block').length, 2);
  assert.deepEqual([...rendered.querySelectorAll('.cs-question-label')].map(node => node.textContent), ['提问 1', '提问 2']);
});

test('MQA split ZIP contains two standalone Markdown notes, frontmatter and an index with valid links', async t => {
  const p = setup(t, { prefs: { frontmatter: true } });
  const { downloads } = zipDownloads(p);
  const meta = { platform: 'ChatGPT', platformId: 'chatgpt', title: 'Bundle', date: '2026-11-29', datetime: '2026-11-29 19:00', url: 'https://chatgpt.com/c/1' };
  const items = [{ question: '同题 / [x] (#1)', answer: 'First' }, { question: '同题 / [x] (#1)', answer: 'Second' }];
  const result = p.model.buildSplitZip(items, { includeToc: true, numbering: true }, meta);
  assert.match(result.filename, /_multi-qa_2items\.zip$/); assert.equal(downloads.length, 1);
  assert.equal(downloads[0].blob, result.blob); assert.equal(downloads[0].blob.type, 'application/zip');
  assert.equal(downloads[0].filename, result.filename);
  const files = zipEntries(await readBlob(p, result.blob));
  const names = Object.keys(files);
  assert.equal(names.length, 3); assert.ok(names.includes('00_目录索引.md'));
  const notes = names.filter(name => !name.startsWith('00_'));
  assert.match(notes[0], /^01_/); assert.match(notes[1], /^02_/);
  for (const name of notes) {
    assert.doesNotMatch(name, /[<>:"/\\|?*]/);
    assert.match(files[name], /^---\ntitle:/); assert.match(files[name], /> \[!question\] 提问\n/);
    assert.doesNotMatch(files[name], /提问 [12]|## 目录/);
    assert.ok(files['00_目录索引.md'].includes(encodeURIComponent(name).replace(/[()']/g, c => '%' + c.charCodeAt(0).toString(16))));
  }
  assert.match(files[notes[0]], /First/); assert.match(files[notes[1]], /Second/);
  assert.match(files['00_目录索引.md'], /ChatGPT/); assert.match(files['00_目录索引.md'], /2026-11-29 19:00/);
});

test('MQA split ZIP respects disabled frontmatter and rejects an empty export', async t => {
  const p = setup(t);
  zipDownloads(p);
  const result = p.model.buildSplitZip([{ answer: 'Only answer' }]);
  const files = zipEntries(await readBlob(p, result.blob));
  assert.equal(files['01_Only answer.md'], 'Only answer');
  assert.throws(() => p.model.buildSplitZip([]), /至少选择/);
});

test('MQA split ZIP safely truncates emoji titles at the filename boundary', async t => {
  const p = setup(t); zipDownloads(p);
  const result = p.model.buildSplitZip([{ question: 'a'.repeat(39) + '👤', answer: 'Answer' }]);
  const files = zipEntries(await readBlob(p, result.blob));
  assert.equal(Object.keys(files)[1], '01_' + 'a'.repeat(39) + '.md');
});

test('MQA bridge opens an isolated picker without eagerly extracting any answers', t => {
  const p = setup(t);
  const response = p.w.ChatSavorBridge.handle('OPEN_MULTI_QA');
  assert.equal(response.ok, true); assert.equal(response.multiQaOpen, true); assert.equal(response.count, 3);
  assert.equal(p.picker.isOpen(), true); assert.equal(shadow(p).querySelectorAll('.mqa-item').length, 3);
  assert.equal(p.document.querySelectorAll('.mqa-item').length, 0);
  assert.equal(shadow(p).querySelector('h2').textContent, '多问答选择与导出');
  assert.deepEqual(p.calls, { question: 0, answer: 0 });
});

test('MQA picker is excluded from cross-shadow scanning, text and cloning by the existing DOM contract', t => {
  const p = setup(t); const dom = p.w.ChatSavorDOM;
  const textBefore = dom.text(p.document.body);
  const cloneBefore = dom.clone(p.document.body).textContent;
  p.picker.open(p.adapter);
  assert.equal(dom.queryAll('.mqa-item').length, 0, 'platform scanners cannot discover picker content');
  assert.equal(dom.text(p.document.body), textBefore);
  assert.equal(dom.clone(p.document.body).textContent, cloneBefore);
  assert.equal(shadow(p).querySelectorAll('.mqa-item').length, 3, 'picker still renders normally');
});

test('MQA picker bulk selection respects search, and recent selection follows original order', t => {
  const p = setup(t, { count: 5 }); p.picker.open(p.adapter);
  click(p, '.mqa-clear'); assert.deepEqual(selected(p), [false, false, false, false, false]);
  assert.equal(shadow(p).querySelector('.mqa-preview').disabled, true); assert.equal(shadow(p).querySelector('.mqa-split').disabled, true);
  search(p, 'qUeStIoN 2'); click(p, '.mqa-all'); assert.deepEqual(selected(p), [true]);
  search(p, ''); assert.deepEqual(selected(p), [false, true, false, false, false]);
  search(p, 'ANSWER 1'); click(p, '.mqa-invert'); search(p, '');
  assert.deepEqual(selected(p), [true, true, false, false, false]);
  search(p, 'Question 2'); click(p, '.mqa-clear'); search(p, '');
  assert.deepEqual(selected(p), [true, false, false, false, false]);
  click(p, '.mqa-up'); click(p, '.mqa-item:last-child .mqa-up'); click(p, '.mqa-recent');
  assert.equal(selected(p).filter(Boolean).length, 3);
  click(p, '.mqa-reset'); assert.deepEqual(selected(p), [false, false, true, true, true]);
});

test('MQA picker sorting changes export order without changing host DOM and reset restores it', t => {
  const p = setup(t); const before = p.document.querySelector('main').innerHTML;
  p.picker.open(p.adapter); click(p, '.mqa-down');
  assert.deepEqual(titles(p), ['Question 2', 'Question 1', 'Question 3']);
  click(p, '.mqa-item:last-child .mqa-up');
  assert.deepEqual(titles(p), ['Question 2', 'Question 3', 'Question 1']);
  click(p, '.mqa-reset'); assert.deepEqual(titles(p), ['Question 1', 'Question 2', 'Question 3']);
  assert.equal(p.document.querySelector('main').innerHTML, before);
});

test('MQA preview extracts selected items after removal and Back preserves order, search, selection and settings', t => {
  const p = setup(t, { prefs: { includeQuestion: true, questionStyle: 'heading' } });
  const extract = p.adapter.extractMarkdown;
  p.adapter.extractMarkdown = element => {
    assert.equal(p.document.querySelector('.ai-saver-multiqa-host'), null);
    return extract(element);
  };
  p.picker.open(p.adapter); click(p, '.mqa-down'); click(p, '.mqa-check');
  pref(p, 'includeToc', true); search(p, 'question'); click(p, '.mqa-preview');
  assert.equal(p.picker.isOpen(), false); assert.equal(p.calls.answer, 2);
  let modal = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  assert.equal(modal.querySelector('h2').textContent, '多问答预览与导出');
  assert.equal(modal.querySelector('.question-toggle'), null);
  assert.equal(modal.querySelectorAll('.cs-question-block').length, 2);
  assert.equal(modal.querySelector('.back-picker-btn').textContent, '← 重选问答');
  modal.querySelector('.back-picker-btn').click();
  assert.equal(p.document.querySelector('.ai-saver-modal-host'), null);
  assert.deepEqual(titles(p), ['Question 2', 'Question 1', 'Question 3']);
  assert.deepEqual(selected(p), [false, true, true]);
  assert.equal(shadow(p).querySelector('.mqa-search').value, 'question');
  assert.equal(shadow(p).querySelector('[data-pref="includeToc"]').checked, true);
  click(p, '.mqa-preview'); assert.equal(p.calls.answer, 2, 'cached extraction reused on subsequent preview');
});

test('MQA picker split export also removes its host before extraction and recovers on extraction failure', t => {
  const p = setup(t); let splits = 0;
  p.model.buildSplitZip = items => { assert.equal(p.picker.isOpen(), false); assert.equal(items.length, 3); splits++; };
  const extract = p.adapter.extractMarkdown;
  p.adapter.extractMarkdown = element => { assert.equal(p.document.querySelector('.ai-saver-multiqa-host'), null); return extract(element); };
  p.picker.open(p.adapter); click(p, '.mqa-split'); assert.equal(splits, 1); assert.equal(p.picker.isOpen(), true);
  p.picker.close(); p.picker.open(p.adapter);
  p.adapter.extractMarkdown = () => { throw new Error('conversion failed'); };
  click(p, '.mqa-preview'); assert.equal(p.picker.isOpen(), true);
  assert.match(shadow(p).querySelector('.mqa-status').textContent, /conversion failed/);
  assert.deepEqual(selected(p), [true, true, true]);
});

test('MQA locate scrolls to the answer and Escape/dispose restore exact inline outline values and priorities', t => {
  const p = setup(t); const target = p.adapter.getResponses()[0]; const scrolls = [];
  target.style.setProperty('outline', '1px dotted red', 'important');
  target.style.setProperty('outline-offset', '7px', 'important');
  target.scrollIntoView = options => scrolls.push(options);
  p.picker.open(p.adapter); click(p, '.mqa-locate');
  assert.equal(scrolls[0].behavior, 'smooth'); assert.equal(scrolls[0].block, 'center');
  assert.equal(p.document.querySelector('.ai-saver-multiqa-host').style.visibility, 'hidden');
  p.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(p.picker.isOpen(), false); assert.equal(target.style.outline, '1px dotted red');
  assert.equal(target.style.getPropertyPriority('outline'), 'important'); assert.equal(target.style.outlineOffset, '7px');
  assert.equal(target.style.getPropertyPriority('outline-offset'), 'important');
  p.picker.open(p.adapter); click(p, '.mqa-locate'); p.w.ChatSavorBridge.dispose();
  assert.equal(p.document.querySelector('.ai-saver-multiqa-host'), null); assert.equal(target.style.outline, '1px dotted red');
});

test('MQA locate clears after 1200ms, switching targets and closing leave no outline behind', t => {
  const p = setup(t); const timers = [];
  p.w.setTimeout = (fn, delay) => { timers.push({ fn, delay }); return timers.length; }; p.w.clearTimeout = () => {};
  p.picker.open(p.adapter); click(p, '.mqa-locate');
  const timer = timers.find(timer => timer.delay === 1200); assert.ok(timer); timer.fn();
  assert.equal(p.adapter.getResponses()[0].style.outline, '');
  assert.equal(p.document.querySelector('.ai-saver-multiqa-host').style.visibility, '');
  click(p, '.mqa-locate'); click(p, '.mqa-item:nth-child(2) .mqa-locate');
  assert.equal(p.adapter.getResponses()[0].style.outline, '');
  p.picker.close(); assert.equal(p.adapter.getResponses()[1].style.outline, '');
});

test('MQA isolated preferences never change single-reply settings or the single-reply modal', t => {
  const p = setup(t, { prefs: { includeQuestion: false, questionStyle: 'quote', cotMode: 'details' } });
  const singleBefore = p.store.prefs; const coreBefore = JSON.stringify(p.core.getPrefs());
  p.picker.open(p.adapter); pref(p, 'includeQuestions', false); pref(p, 'qaStyle', 'dialogue'); pref(p, 'cotMode', 'callout');
  assert.equal(p.store.prefs, singleBefore); assert.equal(JSON.stringify(p.core.getPrefs()), coreBefore);
  assert.ok(p.writes.every(value => Object.keys(value).join() === 'multiQaPrefs'));
  assert.equal(JSON.parse(p.store.multiQaPrefs).qaStyle, 'dialogue');
  p.picker.close(); p.picker.open(p.adapter); assert.equal(shadow(p).querySelector('[data-pref="includeQuestions"]').checked, false);
  p.picker.close(); p.core.showPreviewModal('Answer', { question: 'Q' });
  const modal = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  assert.equal(modal.querySelector('h2').textContent, 'AI 回复预览'); assert.equal(modal.querySelector('.back-picker-btn'), null);
  assert.equal(modal.querySelector('.question-toggle input').checked, false);
});

test('MQA preference defaults, corrupt values and localStorage fallback stay isolated', t => {
  const p = setup(t, { chrome: false });
  assert.deepEqual(JSON.parse(JSON.stringify(p.model.loadPrefs())), defaults);
  p.w.localStorage.setItem('chatsavor_includeQuestion', 'true'); p.w.localStorage.setItem('chatsavor_questionStyle', 'heading');
  p.model.savePrefs({ includeQuestions: false, qaStyle: 'quote' });
  assert.equal(JSON.parse(p.w.localStorage.getItem('chatsavor_multiqa_prefs')).qaStyle, 'quote');
  assert.equal(p.model.loadPrefs().includeQuestions, false); assert.equal(p.w.localStorage.getItem('chatsavor_questionStyle'), 'heading');
  p.w.localStorage.setItem('chatsavor_multiqa_prefs', '{broken'); assert.equal(p.model.loadPrefs().includeQuestions, true);
  p.w.localStorage.setItem('chatsavor_multiqa_prefs', '{"qaStyle":"invalid","cotMode":"invalid","numbering":"false","includeQuestion":true}');
  assert.deepEqual(JSON.parse(JSON.stringify(p.model.loadPrefs())), defaults);
});

test('MQA delayed preference loading does not overwrite edits or restore a closed picker', t => {
  const p = setup(t); const pending = [];
  p.w.chrome.storage.local.get = (key, callback) => pending.push(callback);
  p.picker.open(p.adapter); pref(p, 'qaStyle', 'dialogue');
  pending.shift()({ multiQaPrefs: JSON.stringify({ qaStyle: 'quote' }) });
  assert.equal(shadow(p).querySelector('[data-pref="qaStyle"]').value, 'dialogue');
  p.picker.close(); p.picker.open(p.adapter); p.picker.close(); pending.shift()({ multiQaPrefs: JSON.stringify(defaults) });
  assert.equal(p.picker.isOpen(), false);
});

test('MQA theme follows core preferences, repeated opens stay disposable and missing adapters fail clearly', t => {
  const p = setup(t, { prefs: { theme: 'dark' } });
  p.picker.open(p.adapter); p.picker.open(p.adapter);
  assert.equal(p.document.querySelectorAll('.ai-saver-multiqa-host').length, 1);
  assert.ok(shadow(p).querySelector('.workbench.dark'));
  p.w.ChatSavorBridge.register(null); assert.throws(() => p.w.ChatSavorBridge.handle('OPEN_MULTI_QA'), /未识别/);
  p.picker.close(); p.picker.close();
  p.w.ChatSavorBridge.register(p.adapter); const picker = p.w.ChatSavorMultiQAPicker; delete p.w.ChatSavorMultiQAPicker;
  assert.throws(() => p.w.ChatSavorBridge.handle('OPEN_MULTI_QA'), /尚未加载/); p.w.ChatSavorMultiQAPicker = picker;
  p.document.querySelector('main').textContent = ''; assert.throws(() => p.picker.open(p.adapter), /没有识别/);
  assert.equal(p.picker.isOpen(), false);
});

test('MQA injection order and popup command preserve all four existing actions', () => {
  const scripts = manifest.content_scripts[0].js;
  assert.equal(scripts[scripts.indexOf('src/content/core.js') + 1], 'src/content/multi-qa-model.js');
  assert.equal(scripts[scripts.indexOf('src/content/core.js') + 2], 'src/content/multi-qa-picker.js');
  const dom = new JSDOM(read('src/popup/popup.html'));
  const buttons = [...dom.window.document.querySelectorAll('.action-grid button')];
  assert.deepEqual(buttons.map(button => button.id), ['export-all', 'multi-select', 'convert-selection', 'scan-page', 'multi-qa-select']);
  assert.equal(buttons[4].textContent, '多问答选择导出'); dom.window.close();
  assert.match(read('src/popup/controller.js'), /getElementById\('multi-qa-select'\)[\s\S]*?await command\('OPEN_MULTI_QA'\); window.close\(\)/);
});

// Reproduce an already open tab running the pre-Multi-QA bridge under the same
// release number. Its unknown-command fallback used to open a single reply.
function installLegacyBridge(p) {
  p.w.ChatSavorBridge.dispose();
  delete p.w.ChatSavorBridge;
  const legacySource = read('src/content/bridge.js')
    .replace(/^    if \(command === 'OPEN_MULTI_QA'\) \{[\s\S]*?^    }\r?\n/m, '')
    .replace(/^      multiQaReady:.*\r?\n/m, '')
    .replace(/^    supportsMultiQA: true,\r?\n/m, '');
  p.w.eval(legacySource);
  p.w.ChatSavorBridge.register(p.adapter);
  return p.w.ChatSavorBridge;
}

const flush = () => new Promise(resolve => setImmediate(resolve));

async function popupForPage(t, p, options = {}) {
  const dom = new JSDOM(read('src/popup/popup.html'), { runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  let closed = false;
  const requests = [];
  const commands = [];
  p.w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  dom.window.close = () => { closed = true; };
  dom.window.chrome = {
    runtime: { getManifest: () => manifest },
    tabs: {
      query: async () => [{ id: 42, url: 'https://chatgpt.com/c/multi-test' }],
      sendMessage: async (tabId, message) => {
        commands.push(message.command);
        try { return p.w.ChatSavorBridge.handle(message.command); }
        catch (error) { return { ok: false, error: error.message, status: p.w.ChatSavorBridge.status() }; }
      },
    },
    scripting: {
      executeScript: async request => {
        if (request.func) return [{ frameId: 0, result: p.w.eval('(' + request.func.toString() + ')()') }];
        requests.push(request);
        if (options.injectionError) throw new Error(options.injectionError);
        request.files.forEach(file => p.w.eval(read(file)));
        return [{ frameId: 0 }];
      },
    },
  };
  dom.window.eval(read('src/connection.js'));
  dom.window.eval(read('src/popup/controller.js'));
  await flush();
  return { document: dom.window.document, requests, commands, closed: () => closed };
}

test('MQA reinjection upgrades a legacy bridge even when its release number is unchanged', t => {
  const p = setup(t);
  const legacy = installLegacyBridge(p);
  p.w.eval(read('src/content/bridge.js'));
  assert.notEqual(p.w.ChatSavorBridge, legacy, 'same version does not prove the new command exists');
  p.w.ChatSavorBridge.register(p.adapter);
  const result = p.w.ChatSavorBridge.handle('OPEN_MULTI_QA');
  assert.equal(result.multiQaOpen, true);
  assert.equal(p.picker.isOpen(), true);
  assert.equal(p.document.querySelector('.ai-saver-modal-host'), null);
});

test('MQA already upgraded bridge remains reusable on repeated injection', t => {
  const p = setup(t); const bridge = p.w.ChatSavorBridge;
  p.w.eval(read('src/content/bridge.js'));
  assert.equal(p.w.ChatSavorBridge, bridge);
  assert.equal(p.w.ChatSavorBridge.handle('OPEN_MULTI_QA').multiQaOpen, true);
});

test('MQA actual popup click upgrades a healthy legacy tab and opens the picker instead of a single reply', async t => {
  const html = '<div data-role="user" data-message-author-role="user">Question 1</div><div data-role="assistant" data-message-author-role="assistant">Answer 1</div>' +
    '<div data-role="user" data-message-author-role="user">Question 2</div><div data-role="assistant" data-message-author-role="assistant">Answer 2</div>';
  const p = setup(t, { html });
  const legacy = installLegacyBridge(p);
  const popup = await popupForPage(t, p);
  assert.equal(popup.requests.length, 0, 'the old status passes the existing version-based health check');
  popup.document.getElementById('multi-qa-select').click();
  await flush();
  assert.equal(popup.requests.length, 1, 'Multi-QA must inject its modules before dispatching the new command');
  assert.deepEqual(Array.from(popup.requests[0].files), manifest.content_scripts[0].js);
  assert.notEqual(p.w.ChatSavorBridge, legacy);
  assert.equal(p.w.ChatSavorMultiQAPicker.isOpen(), true);
  assert.equal(shadow(p).querySelectorAll('.mqa-item').length, 2);
  assert.equal(p.document.querySelector('.ai-saver-modal-host'), null);
  assert.equal(popup.commands.at(-1), 'OPEN_MULTI_QA');
  assert.equal(popup.closed(), true);
});

test('MQA actual popup keeps injection errors visible instead of closing or calling the stale handler', async t => {
  const p = setup(t); installLegacyBridge(p);
  const popup = await popupForPage(t, p, { injectionError: 'Cannot inject Multi-QA' });
  popup.document.getElementById('multi-qa-select').click();
  await flush();
  assert.match(popup.document.getElementById('page-detail').textContent, /Cannot inject Multi-QA/);
  assert.equal(popup.closed(), false);
  assert.equal(popup.commands.includes('OPEN_MULTI_QA'), false);
  assert.equal(popup.document.getElementById('multi-qa-select').disabled, false);
});

test('MQA popup entry spans both grid columns with an accent background and border', t => {
  const dom = new JSDOM(read('src/popup/popup.html'));
  t.after(() => dom.window.close());
  const button = dom.window.document.getElementById('multi-qa-select');
  assert.equal(dom.window.getComputedStyle(button).gridColumn, '1 / -1');
  const rule = [...dom.window.document.styleSheets[0].cssRules].find(rule => rule.selectorText === '.action-grid #multi-qa-select');
  assert.equal(rule.style.getPropertyValue('background'), 'var(--cs-accent-soft)');
  assert.equal(rule.style.getPropertyValue('border-color'), 'var(--cs-accent)');
  assert.equal(rule.style.getPropertyValue('font-weight'), '600');
});

test('MQA multi-reply preview opens the picker only after closing its modal and preserves all 12 exports', t => {
  const p = setup(t);
  p.core.showPreviewModal('Answer', { question: 'Question' });
  const modal = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const entry = modal.querySelector('.header-controls .open-multiqa-btn');
  assert.equal(entry.textContent, '多问答选择');
  const labels = ['复制 Markdown', '复制富文本', '发送到 Obsidian', '保存到本地库', '复制长图', '下载长图', '.md', '.pdf', '.docx', '.tex', '.html', '.zip (离线含图)'];
  assert.deepEqual([...modal.querySelectorAll('.modal-footer button')].map(button => button.textContent), labels);
  const handle = p.w.ChatSavorBridge.handle;
  let commands = 0;
  p.w.ChatSavorBridge.handle = command => {
    assert.equal(p.document.querySelector('.ai-saver-modal-host'), null);
    assert.equal(command, 'OPEN_MULTI_QA'); commands++;
    return handle(command);
  };
  entry.click();
  assert.equal(commands, 1); assert.equal(p.picker.isOpen(), true);
  assert.equal(shadow(p).querySelectorAll('.mqa-item').length, 3);
});

test('MQA preview entry stays absent for one reply, missing adapter, missing modules or broken diagnostics', t => {
  const p = setup(t, { count: 1 });
  function absent() {
    p.core.showPreviewModal('Answer', { question: 'Question' });
    assert.equal(p.document.querySelector('.ai-saver-modal-host').shadowRoot.querySelector('.open-multiqa-btn'), null);
  }
  absent();
  const bridge = p.w.ChatSavorBridge;
  const getStatus = bridge.status;
  bridge.status = () => Object.assign({}, getStatus(), { responseCount: 3, adapter: null }); absent();
  bridge.status = () => Object.assign({}, getStatus(), { responseCount: 3, adapter: 'chatgpt' });
  delete p.w.ChatSavorMultiQAPicker; absent(); p.w.ChatSavorMultiQAPicker = p.picker;
  delete p.w.ChatSavorBridge; absent(); p.w.ChatSavorBridge = bridge;
  bridge.status = () => { throw new Error('stale context'); }; absent();
});

test('MQA preview entry is available for other non-Multi-QA modes but not inside the Multi-QA preview', t => {
  const p = setup(t);
  for (const mode of ['conversation', 'selection']) {
    p.core.showPreviewModal('Answer', { mode });
    assert.ok(p.document.querySelector('.ai-saver-modal-host').shadowRoot.querySelector('.open-multiqa-btn'));
  }
  p.core.showPreviewModal('Answer', { mode: 'multi-qa', onBackToPicker() {} });
  const modal = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  assert.equal(modal.querySelector('.open-multiqa-btn'), null);
  assert.ok(modal.querySelector('.back-picker-btn'));
});

test('MQA status reports readiness only when both independent modules are present', t => {
  const p = setup(t);
  assert.equal(p.w.ChatSavorBridge.status().multiQaReady, true);
  delete p.w.ChatSavorMultiQAModel;
  assert.equal(p.w.ChatSavorBridge.status().multiQaReady, false);
  p.w.ChatSavorMultiQAModel = p.model;
  delete p.w.ChatSavorMultiQAPicker;
  assert.equal(p.w.ChatSavorBridge.status().multiQaReady, false);
  p.w.ChatSavorMultiQAPicker = p.picker;
  assert.equal(p.w.ChatSavorBridge.status().multiQaReady, true);
});

test('MQA connection health distinguishes legacy status from explicitly missing modules', t => {
  const p = setup(t); p.w.eval(read('src/connection.js'));
  const connection = p.w.ChatSavorConnection({ runtime: { getManifest: () => manifest } });
  const status = p.w.ChatSavorBridge.status();
  assert.equal(connection.healthy({ ok: true, status }, 'OPEN_MULTI_QA'), true);
  assert.equal(connection.healthy({ ok: true, status: { ...status, multiQaReady: false } }), false);
  const legacy = { ...status }; delete legacy.multiQaReady;
  assert.equal(connection.healthy({ ok: true, status: legacy }), true, 'legacy single-reply commands remain compatible');
  assert.equal(connection.healthy({ ok: true, status: legacy }, 'OPEN_MULTI_QA'), false, 'legacy tabs need the new command before dispatch');
});

test('MQA ready popup reuses the page modules without forcing reinjection on each click', async t => {
  const p = setup(t);
  const bridge = p.w.ChatSavorBridge;
  for (let i = 0; i < 2; i++) {
    const popup = await popupForPage(t, p);
    popup.document.getElementById('multi-qa-select').click();
    await flush();
    assert.equal(popup.requests.length, 0);
    assert.equal(p.w.ChatSavorBridge, bridge);
    assert.equal(p.w.ChatSavorCore, p.core);
    assert.equal(p.picker.isOpen(), true); assert.equal(popup.closed(), true);
  }
});

test('MQA explicitly missing module is repaired once during connection, then the popup reuses it', async t => {
  const p = setup(t, { html: '<div data-role="user" data-message-author-role="user">Q</div><div data-role="assistant" data-message-author-role="assistant">Answer</div>' });
  delete p.w.ChatSavorMultiQAModel;
  const popup = await popupForPage(t, p);
  assert.equal(popup.requests.length, 1);
  assert.equal(p.w.ChatSavorBridge.status().multiQaReady, true);
  popup.document.getElementById('multi-qa-select').click();
  await flush();
  assert.equal(popup.requests.length, 1, 'no repeated injection after readiness is restored');
  assert.equal(p.w.ChatSavorMultiQAPicker.isOpen(), true); assert.equal(popup.closed(), true);
});

test('MQA filtered sorting swaps visible neighbors while retaining hidden positions and selection', t => {
  const p = setup(t, { count: 4 });
  const questions = [...p.document.querySelectorAll('[data-role="user"]')];
  ['Topic first', 'Hidden middle', 'Topic third', 'Hidden tail'].forEach((text, i) => { questions[i].textContent = text; });
  const html = p.document.querySelector('main').innerHTML;
  p.picker.open(p.adapter); click(p, '.mqa-check'); search(p, 'topic');
  assert.equal(shadow(p).querySelector('.mqa-up').disabled, true);
  assert.equal(shadow(p).querySelector('.mqa-item:last-child .mqa-down').disabled, true);
  click(p, '.mqa-down');
  assert.deepEqual(titles(p), ['Topic third', 'Topic first']);
  assert.deepEqual(selected(p), [true, false]);
  search(p, '');
  assert.deepEqual(titles(p), ['Topic third', 'Hidden middle', 'Topic first', 'Hidden tail']);
  search(p, 'topic'); click(p, '.mqa-item:last-child .mqa-up');
  assert.deepEqual(titles(p), ['Topic first', 'Topic third']);
  search(p, 'hidden middle');
  assert.equal(shadow(p).querySelector('.mqa-up').disabled, true);
  assert.equal(shadow(p).querySelector('.mqa-down').disabled, true);
  assert.equal(p.document.querySelector('main').innerHTML, html);
});

test('MQA clicking card content toggles selection while action buttons leave it unchanged', t => {
  const p = setup(t); p.picker.open(p.adapter); click(p, '.mqa-clear');
  const id = shadow(p).querySelector('.mqa-item').dataset.id;
  click(p, '.mqa-content');
  assert.deepEqual(selected(p), [true, false, false]);
  assert.equal(shadow(p).querySelector('.mqa-preview').disabled, false);
  click(p, '.mqa-question');
  assert.deepEqual(selected(p), [false, false, false]);
  assert.equal(shadow(p).querySelector('.mqa-preview').disabled, true);
  click(p, '.mqa-content'); click(p, '.mqa-down');
  assert.equal(shadow(p).querySelector(`[data-id="${id}"] .mqa-check`).checked, true);
  click(p, `[data-id="${id}"] .mqa-locate`);
  assert.equal(shadow(p).querySelector(`[data-id="${id}"] .mqa-check`).checked, true);
});

test('MQA quote preserves exact single-line output with and without numbering', t => {
  const p = setup(t);
  assert.equal(p.model.composeMultiQAMarkdown([{ question: 'One line', answer: 'Answer' }], { qaStyle: 'quote' }), '> **提问 1**：One line\n\nAnswer');
  assert.equal(p.model.composeMultiQAMarkdown([{ question: 'One line', answer: 'Answer' }], { qaStyle: 'quote', numbering: false }), '> **提问**：One line\n\nAnswer');
});

test('MQA multiline quote retains a leading list and leading code fence as block structures', t => {
  const p = setup(t);
  for (const question of ['- First\n- Second', '```js\nconst value = 1;\n```']) {
    const result = p.model.composeMultiQAMarkdown([{ question, answer: 'Answer' }], { qaStyle: 'quote' });
    assert.ok(result.startsWith('> **提问 1**：\n> '));
    const output = p.document.createElement('div'); output.innerHTML = p.md.render(result);
    const block = output.querySelector('blockquote');
    if (question.startsWith('-')) assert.equal(block.querySelectorAll('ul li').length, 2);
    else assert.equal(block.querySelector('pre code').textContent.trim(), 'const value = 1;');
  }
});

test('MQA ZIP downloads its original binary Blob and revokes its object URL after 1000ms', async t => {
  const p = setup(t); const { downloads, revoked } = zipDownloads(p);
  const timers = [];
  p.w.setTimeout = (fn, delay) => { timers.push({ fn, delay }); return timers.length; };
  const result = p.model.buildSplitZip([{ question: 'Binary ZIP', answer: '中文内容 👤' }]);
  assert.equal(downloads.length, 1); assert.equal(downloads[0].blob, result.blob);
  assert.equal(downloads[0].blob.type, 'application/zip'); assert.equal(downloads[0].filename, result.filename);
  assert.equal(p.document.querySelector('a[download]'), null);
  const bytes = await readBlob(p, downloads[0].blob);
  assert.equal(bytes.readUInt32LE(0), 0x04034b50);
  assert.match(zipEntries(bytes)['01_Binary ZIP.md'], /中文内容 👤/);
  assert.equal(timers.length, 1); assert.equal(timers[0].delay, 1000);
  assert.equal(revoked.length, 0); timers[0].fn(); assert.deepEqual(revoked, [downloads[0].url]);
});
