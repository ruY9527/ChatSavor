// Phase 3 regression: structured extraction (code / tables / JSON-L) + visual rule picker.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

// ---------- harness ----------
function page(t, html) {
  const dom = new JSDOM('<!doctype html><html><head><title>Structured - ChatGPT</title></head><body>' + html + '</body></html>', {
    url: 'https://chatgpt.com/c/structured-test', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  t.after(() => w.close());
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  const store = { prefs: '{}' };
  const writes = [];
  w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) {
          writes.push(values);
          Object.assign(store, values);
          if (callback) callback();
        },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      lastError: null,
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message, callback) { if (callback) callback({ ok: true }); return Promise.resolve({ ok: true }); },
    },
  };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    w.eval(read(script));
  }
  const adapter = {
    platform: 'chatgpt',
    getTurns() { return [...dom.window.document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...dom.window.document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: '' }; },
    scan() {},
  };
  w.ChatSavorBridge.register(adapter);
  return { w, document: dom.window.document, adapter, store, writes, structured: w.ChatSavorStructured, core: w.ChatSavorCore, bridge: w.ChatSavorBridge };
}

function zipEntries(bytes) {
  const files = {};
  for (let offset = 0; bytes.readUInt32LE(offset) === 0x04034b50;) {
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files[name] = bytes.subarray(start, start + size);
    offset = start + size;
  }
  return files;
}

function readBlob(p, blob) {
  return new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(Buffer.from(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
  });
}

// ---------- A. code blocks ----------
test('P3-A1 extractCodeBlocks reads fences, nested markers and line counts', t => {
  const p = page(t, '');
  const md = [
    '```js title="src/app.js"',
    'const a = 1;',
    'const b = 2;',
    '```',
    '',
    '~~~python',
    '# utils/calc.py',
    'def add(a, b):',
    '    return a + b',
    '~~~',
    '',
    '````md',
    '```inner```',
    'still code',
    '````',
  ].join('\n');
  const blocks = p.structured.extractCodeBlocks(md);
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].lang, 'js');
  assert.equal(blocks[0].filename, 'src/app.js');
  assert.equal(blocks[0].lineCount, 2);
  assert.equal(blocks[1].filename, 'utils/calc.py');
  assert.equal(blocks[1].lang, 'python');
  assert.equal(blocks[2].code, '```inner```\nstill code');
  assert.equal(blocks[2].lang, 'md');
});

test('P3-A2 filename heuristics: info string, first-line comment, snippet fallback', t => {
  const p = page(t, '');
  const md = [
    '```html',
    '<!-- index.html -->',
    '<p>hi</p>',
    '```',
    '```css',
    '/* theme/main.css */',
    'body{}',
    '```',
    '```',
    'plain text',
    '```',
    '```',
    'another one',
    '```',
  ].join('\n');
  const blocks = p.structured.extractCodeBlocks(md);
  assert.equal(blocks[0].filename, 'index.html');
  assert.equal(blocks[1].filename, 'theme/main.css');
  assert.equal(blocks[2].filename, 'snippet_01.txt');
  assert.equal(blocks[3].filename, 'snippet_02.txt');
});

test('P3-A3 language to extension mapping covers common languages', t => {
  const p = page(t, '');
  const md = [
    '```typescript\nlet x: number = 1;\n```',
    '```rust\nfn main() {}\n```',
    '```bash\necho hi\n```',
    '```sql\nSELECT 1;\n```',
    '```unknownlang\nbody\n```',
  ].join('\n');
  const blocks = p.structured.extractCodeBlocks(md);
  assert.deepEqual(Array.from(blocks, b => b.filename), ['snippet_01.ts', 'snippet_02.rs', 'snippet_03.sh', 'snippet_04.sql', 'snippet_05.txt']);
});

test('P3-A4 buildCodeZip packs safe paths, dedupes conflicts and blocks traversal', async t => {
  const p = page(t, '');
  const blocks = [
    { index: 1, lang: 'js', filename: '../../etc/passwd', code: 'a' },
    { index: 2, lang: 'js', filename: 'src/index.js', code: 'b' },
    { index: 3, lang: 'js', filename: 'src/index.js', code: 'c' },
    { index: 4, lang: 'js', filename: 'C:\\Windows\\system.ini', code: 'd' },
  ];
  const result = p.structured.buildCodeZip(blocks, '2026-11-24_ChatGPT_demo');
  assert.equal(result.filename, '2026-11-24_ChatGPT_demo_code.zip');
  assert.equal(result.count, 4);
  const entries = zipEntries(await readBlob(p, result.blob));
  const names = Object.keys(entries);
  assert.ok(!names.some(name => name.includes('..')), 'no traversal segments in: ' + names.join(','));
  assert.ok(names.includes('src/index.js'));
  assert.ok(names.includes('src/index_2.js'));
  assert.ok(names.includes('etc/passwd.js'), 'traversal is flattened, not dropped: ' + names.join(','));
  assert.equal(entries['src/index.js'].toString('utf8'), 'b');
});

test('P3-A5 buildCodeZip falls back to a README entry when there is no code', async t => {
  const p = page(t, '');
  const result = p.structured.buildCodeZip([], 'base');
  assert.equal(result.count, 0);
  const entries = zipEntries(await readBlob(p, result.blob));
  assert.deepEqual(Object.keys(entries), ['README.txt']);
});

// ---------- B. tables ----------
test('P3-B1 extractTables parses GFM tables and ignores pipes inside code fences', t => {
  const p = page(t, '');
  const md = [
    '| Name | Value |',
    '| --- | --- |',
    '| a | 1 |',
    '| b | 2 |',
    '',
    '```',
    '| Fake | Table |',
    '| --- | --- |',
    '| x | y |',
    '```',
    '',
    '| Escaped \\| pipe | Note |',
    '|:---|---:|',
    '| "quoted" | ok |',
    '| short |',
  ].join('\n');
  const tables = p.structured.extractTables(md);
  assert.equal(tables.length, 2, 'code fences must not produce tables');
  assert.deepEqual(Array.from(tables[0].headers), ['Name', 'Value']);
  assert.equal(tables[0].rowCount, 2);
  assert.equal(tables[0].colCount, 2);
  assert.deepEqual(Array.from(tables[1].headers), ['Escaped | pipe', 'Note']);
  assert.equal(tables[1].rowCount, 2);
  assert.deepEqual(Array.from(tables[1].rows[1]), ['short', ''], 'short rows are padded to header width');
});

test('P3-B2 tableToCsv emits BOM, CRLF and doubled quotes', t => {
  const p = page(t, '');
  const csv = p.structured.tableToCsv({
    headers: ['A', 'B'],
    rows: [['plain', 'with,comma'], ['say "hi"', 'line\nbreak']],
  });
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes('\r\n'));
  assert.ok(csv.includes('"with,comma"'));
  assert.ok(csv.includes('"say ""hi"""'));
  assert.ok(csv.includes('"line\nbreak"'));
  assert.equal(csv.split('\r\n')[0], '\uFEFFA,B');
});

test('P3-B3 tableToTsv joins with tabs and flattens newlines inside cells', t => {
  const p = page(t, '');
  const tsv = p.structured.tableToTsv({ headers: ['A', 'B'], rows: [['x\ty', 'z\nw']] });
  assert.equal(tsv, 'A\tB\nx y\tz w');
});

// ---------- C. JSON / JSONL ----------
test('P3-C1 buildStructuredExport honours the unified 1.0 schema', t => {
  const p = page(t, '');
  const payload = {
    platform: 'ChatGPT',
    title: '解释注意力机制',
    sourceUrl: 'https://chatgpt.com/c/x',
    mode: 'conversation',
    turns: [
      { question: 'Q1', answer: 'A1', thinking: 'T1', citations: [{ title: 'Doc', url: 'https://a.test/1' }] },
      { questionMd: 'Q2', answerMd: 'A2' },
    ],
  };
  const json = JSON.parse(p.structured.buildStructuredExport(payload, 'json'));
  assert.equal(json.schemaVersion, '1.0');
  assert.equal(json.platform, 'ChatGPT');
  assert.equal(json.title, '解释注意力机制');
  assert.equal(json.sourceUrl, 'https://chatgpt.com/c/x');
  assert.equal(json.mode, 'conversation');
  assert.ok(json.exportedAt);
  assert.equal(json.turns.length, 2);
  assert.equal(json.turns[0].index, 1);
  assert.equal(json.turns[0].question, 'Q1');
  assert.equal(json.turns[0].answer, 'A1');
  assert.equal(json.turns[0].thinking, 'T1');
  assert.deepEqual(Array.from(json.turns[0].citations, c => c.url), ['https://a.test/1']);
  assert.equal(json.turns[1].question, 'Q2');
  assert.equal(json.turns[1].answer, 'A2');
});

test('P3-C2 buildStructuredExport jsonl writes one object per turn with provenance', t => {
  const p = page(t, '');
  const payload = {
    platform: 'ChatGPT', title: 'T', sourceUrl: 'https://chatgpt.com/c/y', mode: 'single',
    turns: [{ question: 'Q1', answer: 'A1' }, { question: 'Q2', answer: 'A2' }],
  };
  const text = p.structured.buildStructuredExport(payload, 'jsonl');
  assert.ok(text.endsWith('\n'));
  const lines = text.trim().split('\n');
  assert.equal(lines.length, 2);
  const first = JSON.parse(lines[0]);
  assert.equal(first.platform, 'ChatGPT');
  assert.equal(first.title, 'T');
  assert.equal(first.sourceUrl, 'https://chatgpt.com/c/y');
  assert.equal(first.index, 1);
  assert.equal(first.answer, 'A1');
  assert.equal(JSON.parse(lines[1]).index, 2);
});

test('P3-C3 extractor is offline-safe: no eval, no new Function, no remote fetches', () => {
  for (const file of ['src/content/structured-extractor.js', 'src/content/rule-picker.js']) {
    const source = read(file);
    assert.ok(!/\beval\s*\(/.test(source), file + ' must not use eval');
    assert.ok(!/new\s+Function\s*\(/.test(source), file + ' must not use new Function');
    assert.ok(!/https?:\/\/[^\s'"]*\.(?:js|css)/.test(source), file + ' must not load remote assets');
  }
});

test('P3-C4 both modules are registered in dependency order', () => {
  const scripts = manifest.content_scripts[0].js;
  const at = name => scripts.indexOf(name);
  assert.ok(at('src/content/structured-extractor.js') !== -1, 'structured-extractor registered');
  assert.ok(at('src/content/rule-picker.js') !== -1, 'rule-picker registered');
  assert.ok(at('src/content/structured-extractor.js') < at('src/content/core.js'), 'extractor loads before core');
  assert.ok(at('src/content/rule-picker.js') > at('src/content/content.js'), 'picker loads after content bootstrap');
  assert.equal(at('src/content/core.js') + 1, at('src/content/multi-qa-model.js'));
  assert.equal(at('src/content/core.js') + 2, at('src/content/multi-qa-picker.js'));
});

// ---------- D. core.js workbench integration ----------
const DOC_MD = [
  '## 代码示例',
  '',
  '```js title="src/demo.js"',
  'const x = 1;',
  'const y = 2;',
  '```',
  '',
  '```python:utils/tool.py',
  'print("hi")',
  '```',
  '',
  '| 列 A | 列 B |',
  '| --- | --- |',
  '| 1 | 2 |',
].join('\n');

function openModal(p) {
  p.core.showPreviewModal(DOC_MD, { mode: 'single' });
  return p.document.querySelector('.ai-saver-modal-host').shadowRoot;
}

test('P3-D1 code and table tabs appear with live counts', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  const shadow = openModal(p);
  const tabs = Array.from(shadow.querySelectorAll('.tab'), node => node.textContent);
  assert.ok(tabs.includes('代码 (2)'), 'code tab present: ' + tabs.join('|'));
  assert.ok(tabs.includes('表格 (1)'), 'table tab present: ' + tabs.join('|'));
});

test('P3-D2 tabs are hidden when the document has neither code nor tables', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  p.core.showPreviewModal('纯文本回复，没有代码也没有表格。', { mode: 'single' });
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const tabs = Array.from(shadow.querySelectorAll('.tab'), node => node.textContent);
  assert.ok(!tabs.some(text => text.startsWith('代码')), 'no code tab: ' + tabs.join('|'));
  assert.ok(!tabs.some(text => text.startsWith('表格')), 'no table tab: ' + tabs.join('|'));
});

test('P3-D3 code tab renders cards with copy/download and a bulk zip button', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  const shadow = openModal(p);
  const codeTab = Array.from(shadow.querySelectorAll('.tab')).find(node => node.textContent === '代码 (2)');
  codeTab.click();
  assert.equal(codeTab.classList.contains('active'), true);
  const list = shadow.querySelector('.code-list');
  assert.equal(list.style.display, '');
  const cards = list.querySelectorAll('.structured-card');
  assert.equal(cards.length, 2);
  const head = cards[0].querySelector('.structured-head');
  assert.ok(head.textContent.includes('src/demo.js'));
  assert.equal(cards[0].querySelector('pre').textContent, 'const x = 1;\nconst y = 2;');
  const labels = Array.from(list.querySelectorAll('button'), node => node.textContent);
  assert.ok(labels.includes('打包全部代码 (.zip)'), labels.join('|'));
  assert.ok(labels.includes('复制代码'));
  assert.ok(labels.includes('下载单文件'));
});

test('P3-D4 table tab renders a preview table plus CSV/TSV actions', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  const shadow = openModal(p);
  const tableTab = Array.from(shadow.querySelectorAll('.tab')).find(node => node.textContent === '表格 (1)');
  tableTab.click();
  const list = shadow.querySelector('.table-list');
  assert.equal(list.style.display, '');
  const table = list.querySelector('table');
  assert.ok(table, 'preview table rendered');
  assert.deepEqual(Array.from(table.querySelectorAll('th'), node => node.textContent), ['列 A', '列 B']);
  assert.deepEqual(Array.from(table.querySelectorAll('td'), node => node.textContent), ['1', '2']);
  const labels = Array.from(list.querySelectorAll('button'), node => node.textContent);
  assert.ok(labels.includes('复制 TSV (Excel)'), labels.join('|'));
  assert.ok(labels.includes('下载 .csv'));
});

test('P3-D5 structured JSON/JSONL actions exist outside the 12-label footer', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  const shadow = openModal(p);
  const footerLabels = Array.from(shadow.querySelectorAll('.modal-footer button'), node => node.textContent);
  assert.deepEqual(footerLabels, [
    '复制 Markdown', '复制富文本', '发送到 Obsidian', '保存到本地库',
    '复制长图', '下载长图', '.md', '.pdf', '.docx', '.tex', '.html', '.zip (离线含图)',
  ]);
  const dock = shadow.querySelector('.structured-dock');
  assert.ok(dock, 'structured dock present');
  const dockLabels = Array.from(dock.querySelectorAll('button'), node => node.textContent);
  assert.ok(dockLabels.includes('.json'), dockLabels.join('|'));
  assert.ok(dockLabels.includes('.jsonl'), dockLabels.join('|'));
});

test('P3-D6 editing the markdown refreshes code and table tab counts', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  const shadow = openModal(p);
  const editor = shadow.querySelector('.raw-md-editor');
  editor.value = '```js\nconst only = 1;\n```';
  editor.dispatchEvent(new p.w.Event('input'));
  return new Promise(resolve => setTimeout(resolve, 320)).then(() => {
    const tabs = Array.from(shadow.querySelectorAll('.tab'), node => node.textContent);
    assert.ok(tabs.includes('代码 (1)'), tabs.join('|'));
    assert.ok(!tabs.some(text => text.startsWith('表格')), 'table tab removed: ' + tabs.join('|'));
  });
});

// ---------- E. rule picker: selector generation ----------
function pickerPage(t, html) {
  const dom = new JSDOM('<!doctype html><html><head><title>Custom Site</title></head><body>' + html + '</body></html>', {
    url: 'https://chat.example.com/c/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  t.after(() => w.close());
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 320, height: 80 }] : []; };
  const store = {};
  const writes = [];
  w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) { writes.push(values); Object.assign(store, values); if (callback) callback(); },
      },
      onChanged: { addListener() {} },
    },
    runtime: { lastError: null, onMessage: { addListener() {}, removeListener() {} } },
  };
  w.eval(read('src/content/rule-picker.js'));
  return { w, document: w.document, store, writes, picker: w.ChatSavorRulePicker };
}

test('P3-E1 random CSS-in-JS hashes are filtered out of generated selectors', t => {
  const p = pickerPage(t, [
    '<div class="conversation">',
    '  <div class="message css-1a2b3c" data-message-author-role="assistant">reply one</div>',
    '  <div class="message sc-bdVaJa" data-message-author-role="assistant">reply two</div>',
    '</div>',
  ].join(''));
  assert.equal(p.picker.isRandomClass('css-1a2b3c'), true);
  assert.equal(p.picker.isRandomClass('sc-bdVaJa'), true);
  assert.equal(p.picker.isRandomClass('message'), false);
  const el = p.document.querySelector('[data-message-author-role="assistant"]');
  const generated = p.picker.generateGeneralSelector(el);
  assert.ok(!/css-1a2b3c|sc-bdVaJa/.test(generated.selector), generated.selector);
  assert.equal(generated.count, 2, 'selector must match every reply, not just one node');
});

test('P3-E2 semantic attributes win over positional paths', t => {
  const p = pickerPage(t, [
    '<main><div class="wrap"><section>',
    '<article data-testid="conversation-turn" data-message-author-role="assistant">a</article>',
    '<article data-testid="conversation-turn" data-message-author-role="assistant">b</article>',
    '</section></div></main>',
  ].join(''));
  const el = p.document.querySelector('article');
  const generated = p.picker.generateGeneralSelector(el);
  assert.ok(generated.selector.includes('data-message-author-role') || generated.selector.includes('data-testid'), generated.selector);
  assert.equal(generated.count, 2);
  assert.ok(Array.from(generated.candidates).length >= 1);
});

test('P3-E3 a unique element falls back to a positional path', t => {
  const p = pickerPage(t, '<div><div><span class="lonely">only</span></div></div>');
  const el = p.document.querySelector('.lonely');
  const generated = p.picker.generateGeneralSelector(el);
  assert.ok(generated.selector.length > 0);
  assert.equal(generated.count, 1);
});

// ---------- F. rule picker: interaction ----------
test('P3-F1 picker opens a shadow host, shows live counts and locks the reply selector', t => {
  const p = pickerPage(t, [
    '<div class="thread">',
    '<div class="msg" data-role="user">q</div>',
    '<div class="msg" data-role="assistant">a</div>',
    '</div>',
  ].join(''));
  const result = p.picker.open();
  assert.equal(result.open, true);
  assert.equal(result.step, 'response');
  const host = p.document.querySelector('.ai-saver-rulepicker-host');
  assert.ok(host, 'host mounted');
  const shadow = host.shadowRoot;
  assert.ok(shadow.querySelector('.panel'));
  assert.match(shadow.querySelector('.step').textContent, /步骤 1 \/ 2/);

  const reply = p.document.querySelector('[data-role="assistant"]');
  reply.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true }));
  assert.match(shadow.querySelector('.count').textContent, /匹配 \d+ 条/);
  assert.ok(shadow.querySelector('.cand').textContent.length > 0);

  reply.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.match(shadow.querySelector('.step').textContent, /步骤 2 \/ 2/);
  assert.equal(p.picker.isOpen(), true);
});

test('P3-F2 picker saves customRules, activates the generic scanner and cleans the DOM', async t => {
  const p = pickerPage(t, [
    '<div class="thread">',
    '<div class="msg" data-role="user">q</div>',
    '<div class="msg" data-role="assistant">a</div>',
    '</div>',
  ].join(''));
  let activated = 0;
  p.w.ChatSavorGeneric = { startWithCustomRules() { activated++; } };
  p.picker.open();
  const host = p.document.querySelector('.ai-saver-rulepicker-host');
  const reply = p.document.querySelector('[data-role="assistant"]');
  reply.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true }));
  reply.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const question = p.document.querySelector('[data-role="user"]');
  question.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true }));
  question.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await new Promise(resolve => setImmediate(resolve));
  const saved = JSON.parse(p.store.customRules);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].hostPattern, 'chat.example.com');
  assert.equal(saved[0].responseSelector, '[data-role="assistant"]');
  assert.equal(saved[0].userSelector, '[data-role="user"]');
  assert.equal(activated, 1, 'generic scanner reactivated');
  assert.equal(p.document.querySelector('.ai-saver-rulepicker-host'), null, 'host removed after save');
  assert.equal(p.picker.isOpen(), false);
});

test('P3-F3 saving the same host twice updates instead of duplicating', async t => {
  const p = pickerPage(t, '<div data-role="assistant">a</div>');
  await new Promise(resolve => p.picker.saveRule({ hostPattern: 'chat.example.com', responseSelector: '.one', userSelector: '' }, resolve));
  await new Promise(resolve => p.picker.saveRule({ hostPattern: 'CHAT.example.com', responseSelector: '.two', userSelector: '.u' }, resolve));
  const saved = JSON.parse(p.store.customRules);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].responseSelector, '.two');
  assert.equal(saved[0].userSelector, '.u');
});

test('P3-F4 Escape cancels without saving and removes the host', t => {
  const p = pickerPage(t, '<div data-role="assistant">a</div>');
  p.picker.open();
  const host = p.document.querySelector('.ai-saver-rulepicker-host');
  p.w.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(p.document.querySelector('.ai-saver-rulepicker-host'), null);
  assert.equal(host.isConnected, false);
  assert.equal(p.picker.isOpen(), false);
  assert.equal(p.store.customRules, undefined, 'nothing saved on escape');
});

test('P3-F5 skip keeps the reply rule only', async t => {
  const p = pickerPage(t, '<div data-role="assistant">a</div>');
  p.picker.open();
  const shadow = p.document.querySelector('.ai-saver-rulepicker-host').shadowRoot;
  const reply = p.document.querySelector('[data-role="assistant"]');
  reply.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true }));
  reply.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  const skip = Array.from(shadow.querySelectorAll('button')).find(node => node.textContent === '跳过，仅用回复规则');
  assert.ok(skip, 'skip button visible in step 2');
  skip.click();
  await new Promise(resolve => setImmediate(resolve));
  const saved = JSON.parse(p.store.customRules);
  assert.equal(saved[0].responseSelector, '[data-role="assistant"]');
  assert.equal(saved[0].userSelector, '');
  assert.equal(p.picker.isOpen(), false);
});

test('P3-F6 bridge exposes START_RULE_PICKER and reopens cleanly', t => {
  const p = page(t, '<div data-role="assistant">a</div>');
  const result = p.bridge.handle('START_RULE_PICKER');
  assert.equal(result.ok, true);
  assert.equal(result.pickerOpen, true);
  assert.ok(p.document.querySelector('.ai-saver-rulepicker-host'));
  const second = p.bridge.handle('START_RULE_PICKER');
  assert.equal(second.ok, true);
  assert.equal(p.document.querySelectorAll('.ai-saver-rulepicker-host').length, 1, 'only one picker at a time');
});

test('P3-F7 popup exposes the rule picker entry without disturbing the action grid', () => {
  const html = read('src/popup/popup.html');
  const dom = new JSDOM(html);
  const grid = Array.from(dom.window.document.querySelectorAll('.action-grid button'), node => node.id);
  assert.deepEqual(grid, ['export-all', 'multi-select', 'convert-selection', 'scan-page', 'multi-qa-select']);
  const pickerBtn = dom.window.document.getElementById('start-rule-picker');
  assert.ok(pickerBtn, 'popup rule picker button exists');
  assert.equal(pickerBtn.textContent, '站点规则拾取');
  const controller = read('src/popup/controller.js');
  assert.match(controller, /getElementById\('start-rule-picker'\)[\s\S]*?START_RULE_PICKER/);
});

test('P3-F8 inspect mode handles mousemove, copies anonymized DOM JSON and cleans up on Escape', async t => {
  const p = pickerPage(t, '<div class="answer-common-card"><div class="qk-markdown"><span class="qk-md-text">机密聊天正文不应该被采样</span></div></div>');
  let copied = '';
  let writeCount = 0;
  Object.defineProperty(p.w.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async text => { writeCount += 1; copied = text; } },
  });
  const opened = p.picker.openInspectMode();
  assert.equal(opened.open, true);
  assert.equal(opened.mode, 'inspect');
  const target = p.document.querySelector('.qk-md-text');
  target.dispatchEvent(new p.w.MouseEvent('mousemove', { bubbles: true }));
  const box = p.document.querySelector('.ai-saver-rulepicker-host').shadowRoot.querySelector('.cs-rp-box');
  p.document.dispatchEvent(new p.w.Event('scroll', { bubbles: true }));
  assert.equal(box.style.display, 'none', 'scroll hides fixed highlight box');
  target.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  target.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writeCount, 1, 'duplicate clicks during auto-close are ignored');
  const parsed = JSON.parse(copied);
  assert.equal(parsed.chain[0].tag, 'span');
  assert.equal(parsed.chain[1].className, 'qk-markdown');
  assert.equal(copied.includes('机密聊天正文不应该被采样'), false);
  p.document.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(p.picker.isOpen(), false);
  assert.equal(p.document.querySelector('.ai-saver-rulepicker-host'), null);

  const html = read('src/popup/popup.html');
  assert.match(html, /id="inspect-dom"/);
  const bridge = read('src/content/bridge.js');
  assert.match(bridge, /command === 'INSPECT_DOM'/);
});
