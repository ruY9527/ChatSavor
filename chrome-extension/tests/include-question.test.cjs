const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

function setup(t, options = {}) {
  const dom = new JSDOM(options.optionsPage ? read('src/options/options.html') :
    '<!doctype html><html><head><title>ChatGPT</title></head><body><main>' + (options.html || '') + '</main></body></html>', {
    url: 'https://' + (options.host || 'chatgpt.com') + '/c/question-test',
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const w = dom.window;
  const store = { prefs: JSON.stringify(options.prefs || {}) };
  const listeners = [];
  const messages = [];
  const updatePrefs = value => {
    store.prefs = JSON.stringify(value);
    listeners.forEach(listener => listener({ prefs: { newValue: store.prefs } }, 'local'));
  };
  if (options.chrome !== false) w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) {
          Object.assign(store, values);
          if (values.prefs) listeners.forEach(listener => listener({ prefs: { newValue: values.prefs } }, 'local'));
          if (callback) callback();
        },
      },
      onChanged: { addListener(listener) { listeners.push(listener); } },
    },
    runtime: {
      onMessage: { addListener() {}, removeListener() {} },
      sendMessage(message) { messages.push(message); return Promise.resolve({ ok: true }); },
    },
  };
  w.HTMLElement.prototype.getClientRects = function() {
    for (let el = this; el; el = el.parentElement) {
      const style = w.getComputedStyle(el);
      if (el.hidden || el.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return [];
    }
    return this.isConnected ? [{ width: 200, height: 20 }] : [];
  };
  if (options.optionsPage) w.eval(read('src/options/options.js'));
  else {
    for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
      if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
      w.eval(read(script));
    }
    if (options.platform) w.eval(read('src/content/platforms/' + options.platform + '.js'));
  }
  return {
    w, document: w.document, store, messages, updatePrefs,
    md: w.ChatSavorMarkdown, core: w.ChatSavorCore,
    adapter: options.platform === 'chatgpt' ? w.ChatSavorChatGPTAdapter : w.ChatSavorAdapters?.[options.platform],
  };
}

function modal(p, answer = 'AI 正文', options = {}) {
  p.core.showPreviewModal(answer, options);
  return p.document.querySelector('.ai-saver-modal-host').shadowRoot;
}
function change(p, el, value) {
  if (el.type === 'checkbox') el.checked = value;
  else el.value = value;
  el.dispatchEvent(new p.w.Event('change'));
}
const button = (shadow, text) => [...shadow.querySelectorAll('button')].find(btn => btn.textContent === text);
const flush = () => new Promise(resolve => setImmediate(resolve));
function readBlob(p, blob, binary = false) {
  return new Promise((resolve, reject) => {
    const reader = new p.w.FileReader();
    reader.onload = () => resolve(binary ? Buffer.from(reader.result) : reader.result);
    reader.onerror = reject;
    if (binary) reader.readAsArrayBuffer(blob);
    else reader.readAsText(blob);
  });
}
function zipEntries(bytes) {
  const files = {};
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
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
function downloads(p) {
  const items = [];
  p.w.URL.createObjectURL = blob => { items.push({ blob }); return 'blob:question-test'; };
  p.w.URL.revokeObjectURL = () => {};
  p.w.HTMLAnchorElement.prototype.click = function() { items.at(-1).filename = this.download; };
  return items;
}

const platforms = [
  {
    platform: 'gemini', host: 'gemini.google.com',
    user: (id, text) => `<user-query id="${id}"><div class="query-content"><p>${text}</p></div></user-query>`,
    reply: (id, text) => `<model-response id="${id}"><p>${text}</p></model-response>`,
  },
  {
    platform: 'chatgpt', host: 'chatgpt.com',
    user: (id, text) => `<article id="${id}" data-turn="user"><div data-message-author-role="user"><h5 data-conversation-role="user">You said:</h5><p>${text}</p></div></article>`,
    reply: (id, text) => `<article id="${id}" data-message-author-role="assistant"><p>${text}</p></article>`,
  },
  {
    platform: 'doubao', host: 'www.doubao.com',
    user: (id, text) => `<div data-message-list-item-id="${id}"><div data-message-id="${id}" class="justify-end"><div id="${id}" class="send-msg-bubble"><p>${text}</p></div></div><div data-foundation-type="send-message-action-bar">操作栏</div></div>`,
    reply: (id, text) => `<div data-message-list-item-id="${id}"><div id="${id}" data-message-id="${id}"><div class="flow-markdown-body"><p>${text}</p></div></div><div data-foundation-type="receive-message-action-bar">操作栏</div></div>`,
  },
];

for (const fixture of platforms) {
  test(`Q-01 ${fixture.platform}: nested users deduplicate; Nth and consecutive replies pair correctly`, t => {
    const p = setup(t, { ...fixture, html: fixture.reply('welcome', '欢迎') + fixture.user('u1', '第一问') +
      fixture.reply('a1', '第一答') + fixture.reply('again', '继续回答') + fixture.user('u2', '第二问') + fixture.reply('a2', '第二答') });
    assert.equal(p.adapter.getTurns().filter(t => t.role === 'user').length, 2);
    assert.equal(p.adapter.getQuestionForReply(p.document.getElementById('welcome')), '');
    for (const [id, question] of [['a1', '第一问'], ['again', '第一问'], ['a2', '第二问']]) {
      assert.equal(p.adapter.getQuestionForReply(p.document.getElementById(id)), question);
      assert.equal(p.adapter.getQuestionForReply(p.document.querySelector('#' + id + ' p')), question);
    }
    // A newly replaced reply body without an adapter selector still uses document order.
    const dynamic = p.document.createElement('section'); dynamic.textContent = '动态替换';
    p.document.querySelector('main').appendChild(dynamic);
    assert.equal(p.adapter.getQuestionForReply(dynamic), '第二问');
    const previews = [];
    p.core.showPreviewModal = (md, opts) => previews.push({ md, opts });
    p.adapter.scan(true);
    const a1 = p.document.getElementById('a1');
    const pill = a1.querySelector('.ai-saver-host') || a1.nextElementSibling;
    pill.shadowRoot.querySelector('.save-btn').click();
    assert.equal(previews[0].opts.question, '第一问');
  });

  test(`Q-01 ${fixture.platform}: extraction removes UI noise while preserving code, lists and math`, t => {
    const rich = '<p>解释 <code>model(x)</code> 与 <span data-latex="x^2"></span></p><p>第二段</p>' +
      '<ul><li>列表内容</li></ul><pre><code class="language-js">const x = 1;\nconsole.log(x);</code></pre>' +
      '<button>按钮噪音</button><span role="button">操作噪音</span><span class="sr-only">朗读噪音</span>' +
      '<span aria-hidden="true">隐藏噪音</span><h4 data-conversation-role="user">You said:</h4><h5 data-conversation-role="user">You said:</h5>' +
      '<div data-message-actions>操作栏噪音</div><div data-message-content-controls>控制栏噪音</div>' +
      '<div data-foundation-type="send-message-action-bar">豆包操作噪音</div><div class="message-action-bar">通用栏噪音</div>' +
      '<div class="ai-saver-select-mark">✓</div>';
    const p = setup(t, { ...fixture, html: fixture.user('u1', '占位') + fixture.reply('a1', '回答') });
    const user = p.adapter.getTurns().find(t => t.role === 'user').element;
    user.innerHTML = rich;
    const before = user.innerHTML;
    const question = p.adapter.getQuestionForReply(p.document.getElementById('a1'));
    assert.match(question, /`model\(x\)`/);
    assert.match(question, /\$x\^2\$/);
    assert.match(question, /\n\n第二段/);
    assert.match(question, /-\s+列表内容/);
    assert.match(question, /```js\nconst x = 1;\nconsole.log\(x\);\n```/);
    assert.doesNotMatch(question, /噪音|You said|✓/);
    assert.doesNotMatch(question, /\n{3}/);
    assert.equal(user.innerHTML, before, 'the source page stays intact');
  });
}

for (const fixture of platforms.slice(0, 2)) {
  test(`Q-01 ${fixture.platform}: excludes hidden, composer and oversized mixed user containers`, t => {
    const broad = fixture.platform === 'chatgpt' ? 'data-turn="user"' : 'class="query-content"';
    const p = setup(t, { ...fixture, html: `<div ${broad}>` + fixture.reply('mixed', '混合容器里的回答') + '</div>' +
      '<footer>' + fixture.user('footer-user', '导航') + '</footer>' +
      '<div hidden>' + fixture.user('hidden-user', '隐藏') + '</div>' + fixture.user('real-user', '真实提问') + fixture.reply('answer', '正常回答') });
    const users = p.adapter.getTurns().filter(t => t.role === 'user');
    assert.equal(users.length, 1);
    assert.equal(users[0].element.id, 'real-user');
  });
}

test('Q-01 base adapter supports question lookup/extraction overrides and text fallback', t => {
  const p = setup(t, { html: '<div id="user">fallback</div><div class="reply">answer</div>' });
  const adapter = p.w.ChatSavorPlatform.create({ id: 'custom', responseSelectors: ['.reply'],
    findQuestion(reply, ctx) { assert.equal(ctx.core, p.core); return p.document.getElementById('user'); },
    extractQuestion(user, ctx) { assert.ok(ctx.dom); return '  自定义：' + user.textContent + '  '; },
  });
  assert.equal(adapter.getQuestionForReply(p.document.querySelector('.reply')), '自定义：fallback');
  const fallback = p.w.ChatSavorPlatform.create({ id: 'fallback', responseSelectors: ['.reply'], userSelector: '#user' });
  p.core.extractMarkdown = () => null;
  assert.equal(fallback.extractQuestion(p.document.getElementById('user')), 'fallback');
  assert.equal(fallback.extractQuestion(null), '');
  assert.equal(fallback.getQuestionForReply(null), '');
});

for (const style of ['callout', 'heading', 'quote']) {
  test(`Q-02 ${style}: exact Markdown, multiline blank lines and reversible stripping`, t => {
    const p = setup(t);
    const answer = 'AI 正文\n\n> 正文引用\n\n---\n\n## 后续章节';
    const question = '第一段 $x^2$\n\n- 条目\n\n```js\nconst x = 1;\n\nconsole.log(x);\n```';
    const result = p.md.applyQuestionMode(answer, question, true, style);
    const quoted = question.split('\n').map(line => line ? '> ' + line : '>').join('\n');
    const expected = style === 'callout' ? '> [!question] 提问\n' + quoted + '\n\n---\n\n' + answer :
      style === 'heading' ? '## 提问\n\n' + question + '\n\n---\n\n## 回答\n\n' + answer : '> **提问**：\n' + quoted + '\n\n' + answer;
    assert.equal(result, expected);
    assert.equal(p.md.stripQuestionBlock(result), answer);
    assert.equal(p.md.stripQuestionBlock('\n\n' + result.replace(/\n/g, '\r\n')), answer);
    if (style !== 'heading') {
      const holder = p.document.createElement('div'); holder.innerHTML = p.md.render(result);
      assert.equal(holder.querySelectorAll(style === 'callout' ? '.cs-question-block' : 'blockquote').length, style === 'callout' ? 1 : 2);
      const q = holder.querySelector(style === 'callout' ? '.cs-question-body' : 'blockquote');
      assert.ok(q.querySelector('li')); assert.ok(q.querySelector('pre code'));
    }
  });
}

test('Q-02 disabled/empty questions preserve source; single-line quote and invalid style fallbacks', t => {
  const p = setup(t);
  const answer = '\n  正文\n\n';
  for (const [question, enabled] of [['问题', false], ['', true], ['  \n ', true], [null, true]]) {
    assert.equal(p.md.applyQuestionMode(answer, question, enabled), answer);
  }
  assert.equal(p.md.applyQuestionMode('正文', '为什么', true, 'quote'), '> **提问**：为什么\n\n正文');
  assert.equal(p.md.stripQuestionBlock('> **提问**：为什么\n\n正文'), '正文');
  assert.equal(p.md.stripQuestionBlock(answer), answer);
  assert.match(p.md.applyQuestionMode('正文', '为什么', true, 'invalid'), /^> \[!question\]/);
  assert.equal(p.md.stripQuestionBlock('正文\n\n> [!question] 提问\n> 内文'), '正文\n\n> [!question] 提问\n> 内文');
});

test('Q-02 question -> thinking -> answer order for all 3 styles and both CoT wrappers', t => {
  const p = setup(t);
  for (const style of ['callout', 'heading', 'quote']) for (const cot of ['details', 'callout']) {
    const md = p.md.applyQuestionMode(p.md.applyThinkingMode('ANSWER', 'THINKING', cot), 'QUESTION', true, style);
    assert.ok(md.indexOf('QUESTION') < md.indexOf('THINKING'));
    assert.ok(md.indexOf('THINKING') < md.indexOf('ANSWER'));
    assert.equal(p.md.stripQuestionBlock(md), p.md.applyThinkingMode('ANSWER', 'THINKING', cot));
  }
});

test('Q-02 semantic question card preserves first paragraph, rich blocks and sanitized MathML', t => {
  const p = setup(t);
  const question = '**第一段** 和 $x^2$\n第二行\n\n- 项目一\n- 项目二\n\n```python\nprint("hello")\n```\n\n$$\nx+y\n$$';
  const html = p.md.render(p.md.applyQuestionMode('AI 回答', question, true));
  const holder = p.document.createElement('div'); holder.innerHTML = html;
  assert.equal(holder.querySelectorAll('.cs-question-block').length, 1);
  assert.equal(holder.querySelector('.cs-question-badge').textContent, 'Q');
  assert.equal(holder.querySelector('.cs-question-label').textContent, '提问');
  const body = holder.querySelector('.cs-question-body');
  assert.match(body.textContent, /第一段.*第二行/s);
  assert.ok(body.querySelector('strong')); assert.ok(body.querySelector('pre code'));
  assert.equal(body.querySelectorAll('li').length, 2);
  assert.equal(body.querySelectorAll('math').length, 2);
  assert.ok(holder.querySelector('hr.cs-qa-divider'));
  assert.doesNotMatch(html, /\[!question\]/);
  const explicitBreak = p.md.render('> [!question] 自定义标题<br>第一段 **加粗**\n\n> 第二段');
  assert.match(explicitBreak, /cs-question-label">自定义标题/);
  assert.match(explicitBreak, /<strong>加粗<\/strong>/);
  assert.match(explicitBreak, /第二段/);
});

test('Q-02 question cards never widen the XSS attribute or protocol allowlist', t => {
  const p = setup(t);
  const html = p.md.render(p.md.applyQuestionMode('回答', '<script>alert(1)</script>\n\n' +
    '<span onclick="alert(1)" style="color:red" data-unsafe="x">safe</span>\n\n' +
    '<img src="javascript:alert(1)" onerror="alert(1)">\n\n[危险](javascript:alert(1))', true));
  const holder = p.document.createElement('div'); holder.innerHTML = html;
  assert.ok(holder.querySelector('.cs-question-block'));
  assert.equal(holder.querySelector('script, [onclick], [onerror], [style], [data-unsafe]'), null);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(holder.textContent, /safe/);
});

test('Q-03 new preference defaults are false/callout and only single replies get a toggle', t => {
  const p = setup(t);
  assert.equal(p.core.getPrefs().includeQuestion, false);
  assert.equal(p.core.getPrefs().questionStyle, 'callout');
  for (const options of [{}, { question: '' }, { question: '  ' }, { question: '问题', mode: 'conversation' }, { question: '问题', mode: 'selection' }]) {
    assert.equal(modal(p, '回答', options).querySelector('.question-toggle'), null);
  }
  const s = modal(p, '回答', { question: '问题', thinking: '思考' });
  assert.ok(s.querySelector('.question-toggle'));
  assert.equal(s.querySelector('.question-toggle input').checked, false);
  assert.equal(s.querySelector('.raw-md-editor').value, '回答');
  assert.deepEqual([...s.querySelector('.tabs-controls').children].map(el => el.className), ['cot-mode', 'question-toggle', 'frontmatter-toggle']);
});

test('Q-03 toggle refreshes preview, both editor values, stats, formulas and persistent prefs', t => {
  const p = setup(t);
  const s = modal(p, '回答', { question: '解释 $q^2$' });
  const toggle = s.querySelector('.question-toggle input');
  change(p, toggle, true);
  const editor = s.querySelector('.raw-md-editor');
  assert.match(editor.value, /\[!question\]/);
  assert.equal(editor.value, editor.textContent);
  assert.ok(s.querySelector('.preview .cs-question-block'));
  assert.equal(s.querySelector('.doc-stats').textContent, editor.value.length + ' 字符');
  assert.ok(button(s, '公式 (1)'));
  assert.equal(s.querySelectorAll('.formula-item').length, 1);
  assert.equal(JSON.parse(p.store.prefs).includeQuestion, true);
  assert.equal(p.w.localStorage.getItem('chatsavor_includeQuestion'), 'true');
  button(s, '公式 (1)').click();
  change(p, toggle, false);
  assert.equal(editor.value, '回答'); assert.equal(editor.textContent, '回答');
  assert.equal(s.querySelector('.preview .cs-question-block'), null);
  assert.equal(button(s, '公式 (0)'), undefined);
  assert.equal(s.querySelectorAll('.formula-item').length, 0);
  assert.equal(s.querySelector('.tab.active').textContent, '预览');
  assert.equal(s.querySelector('.preview').style.display, '');
  assert.equal(JSON.parse(p.store.prefs).includeQuestion, false);
});

for (const style of ['callout', 'heading', 'quote']) {
  test(`Q-03 ${style}: manual body edits survive immediate and debounced Q/CoT switches without duplication`, async t => {
    const p = setup(t, { prefs: { includeQuestion: true, questionStyle: style, cotMode: 'callout' } });
    const s = modal(p, 'ORIGINAL $a$', { question: 'QUESTION $q$', thinking: 'THINKING $t$' });
    const editor = s.querySelector('.raw-md-editor');
    const toggle = s.querySelector('.question-toggle input');
    const cot = s.querySelector('.cot-mode');
    editor.value = editor.value.replace('ORIGINAL', 'EDITED');
    editor.dispatchEvent(new p.w.Event('input'));
    change(p, cot, 'details'); // before the 200 ms edit debounce
    assert.match(editor.value, /EDITED/);
    assert.equal((editor.value.match(/QUESTION/g) || []).length, 1);
    assert.equal((editor.value.match(/THINKING/g) || []).length, 1);
    editor.value += '\n\nTAIL $z$'; editor.dispatchEvent(new p.w.Event('input'));
    await new Promise(resolve => setTimeout(resolve, 230));
    change(p, toggle, false);
    assert.match(editor.value, /EDITED[\s\S]*TAIL \$z\$/);
    assert.doesNotMatch(editor.value, /QUESTION/);
    change(p, cot, 'omit');
    assert.doesNotMatch(editor.value, /THINKING/);
    change(p, toggle, true);
    change(p, cot, 'callout');
    assert.ok(editor.value.indexOf('QUESTION') < editor.value.indexOf('THINKING'));
    assert.ok(editor.value.indexOf('THINKING') < editor.value.indexOf('EDITED'));
    assert.equal((editor.value.match(/QUESTION/g) || []).length, 1);
    assert.equal((editor.value.match(/THINKING/g) || []).length, 1);
    assert.match(editor.value, /TAIL \$z\$/);
    assert.ok(button(s, '公式 (4)'));
  });
}

test('Q-03 toggling never strips a question-like block native to the AI body', t => {
  const p = setup(t);
  const body = '> [!question] 提问\n> 正文中的例子\n\n---\n\n正文结尾';
  const s = modal(p, body, { question: '用户问题' });
  const editor = s.querySelector('.raw-md-editor');
  editor.value += '\n\n编辑'; editor.dispatchEvent(new p.w.Event('input'));
  change(p, s.querySelector('.question-toggle input'), true);
  assert.equal(p.md.stripQuestionBlock(editor.value), body + '\n\n编辑');
});

test('Q-03 long question folds only preview; expand/collapse and every export keep the full source', async t => {
  const question = '长提问段落 '.repeat(90) + '\n\n最后一段 $q$';
  const p = setup(t, { prefs: { includeQuestion: true }, html: '<p></p>' });
  const s = modal(p, '回答', { question });
  const card = s.querySelector('.preview .cs-question-block');
  const expand = card.querySelector('.cs-question-expand-btn');
  assert.ok(card.classList.contains('is-collapsed'));
  assert.equal(expand.textContent, '展开完整提问');
  expand.click(); assert.equal(card.classList.contains('is-collapsed'), false);
  assert.equal(expand.textContent, '收起提问'); assert.equal(expand.getAttribute('aria-expanded'), 'true');
  expand.click(); assert.ok(card.classList.contains('is-collapsed'));
  let copied, cardMd, wordMd, latexMd, zipMd, vaultMd;
  p.md.copy = md => { copied = md; return Promise.resolve(false); };
  p.w.ChatSavorCardImage.renderToBlobs = md => { cardMd = md; return Promise.resolve({ blobs: [new p.w.Blob(['png'])], sliced: false }); };
  p.w.ChatSavorDocx.build = md => { wordMd = md; return new p.w.Blob(['docx']); };
  p.w.ChatSavorLatex.build = md => { latexMd = md; return 'tex'; };
  p.w.ChatSavorAssets.buildMarkdownZip = md => { zipMd = md; return Promise.resolve({ blob: new p.w.Blob(['zip']), filename: 'test.zip', stats: {} }); };
  p.w.ChatSavorAssets.collectAndFetchAssets = md => { vaultMd = md; return Promise.resolve({ markdown: md, assets: [] }); };
  const items = downloads(p);
  for (const text of ['复制 Markdown', '复制富文本', '下载长图', '.pdf', '.docx', '.tex', '.zip (离线含图)', '保存到本地库']) button(s, text).click();
  button(s, '.md').click(); const mdBlob = items.at(-1).blob;
  button(s, '.html').click(); const htmlBlob = items.at(-1).blob;
  await flush();
  const source = s.querySelector('.raw-md-editor').value;
  for (const md of [copied, cardMd, wordMd, latexMd, zipMd, vaultMd]) assert.equal(md, source);
  const pdf = p.messages.find(m => m.type === 'CHATSAVOR_OPEN_PRINT');
  assert.equal(pdf.payload.markdown, source);
  assert.match(pdf.payload.html, /最后一段/);
  assert.doesNotMatch(pdf.payload.html, /is-collapsed|cs-question-expand-btn/);
  assert.equal(await readBlob(p, mdBlob), source);
  const html = await readBlob(p, htmlBlob);
  const exported = new p.w.DOMParser().parseFromString(html, 'text/html');
  assert.match(exported.querySelector('.cs-question-body').textContent, /最后一段/);
  assert.equal(exported.querySelector('.is-collapsed, .cs-question-expand-btn'), null);
  assert.match(exported.querySelector('style').textContent, /prefers-color-scheme:dark/);
});

test('Q-03 measured height also folds short-text questions without truncating their DOM', t => {
  const p = setup(t, { prefs: { includeQuestion: true } });
  Object.defineProperty(p.w.HTMLElement.prototype, 'scrollHeight', { configurable: true, get() { return this.className === 'cs-question-body' ? 220 : 0; } });
  const s = modal(p, '回答', { question: '短文本但高公式' });
  assert.ok(s.querySelector('.cs-question-block.is-collapsed'));
  assert.equal(s.querySelector('.cs-question-body').textContent.trim(), '短文本但高公式');
});

test('Q-03 export immediately after typing flushes the pending edit', async t => {
  const p = setup(t, { prefs: { includeQuestion: true } });
  const s = modal(p, '旧正文', { question: '问题' });
  const editor = s.querySelector('.raw-md-editor');
  editor.value = editor.value.replace('旧正文', '刚输入的正文');
  editor.dispatchEvent(new p.w.Event('input'));
  let copied; p.md.copy = md => { copied = md; return Promise.resolve(false); };
  button(s, '复制 Markdown').click();
  assert.match(copied, /刚输入的正文/); assert.doesNotMatch(copied, /旧正文/);
});

for (const fixture of platforms) {
  test(`Q-04 ${fixture.platform}: quick copy follows prefs, carries Q before frontmatter and saves history`, async t => {
    const p = setup(t, { ...fixture, prefs: { includeQuestion: true, questionStyle: 'heading', frontmatter: true },
      html: fixture.user('u1', '用户问题') + fixture.reply('a1', 'AI 回答') });
    let copied; p.md.copy = md => { copied = md; return Promise.resolve(false); };
    p.adapter.scan(true);
    const reply = p.document.getElementById('a1');
    const pill = reply.querySelector('.ai-saver-host') || reply.nextElementSibling;
    assert.ok(pill.shadowRoot.querySelector('.quick-copy-btn'));
    pill.shadowRoot.querySelector('.quick-copy-btn').click();
    await flush();
    assert.match(copied, /^---\ntitle: "用户问题"/);
    assert.match(copied, /## 提问\n\n用户问题\n\n---\n\n## 回答\n\nAI 回答/);
    assert.match(JSON.parse(p.store.history)[0].markdown, /^## 提问/);
    p.updatePrefs({ includeQuestion: false, frontmatter: false });
    pill.shadowRoot.querySelector('.quick-copy-btn').click(); await flush();
    assert.equal(copied, 'AI 回答');
  });
}

test('Q-04 ChatGPT transcript-mounted capsule also offers question-aware quick copy', async t => {
  const p = setup(t, { platform: 'chatgpt', prefs: { includeQuestion: true }, html:
    '<ol><li data-message-role="user"><p>Transcript question</p></li><li data-message-role="assistant"><p>Transcript answer</p></li></ol>' });
  let copied; p.md.copy = md => { copied = md; return Promise.resolve(false); };
  p.adapter.scan(true);
  p.document.querySelector('li[data-message-role="assistant"] .ai-saver-host').shadowRoot.querySelector('.quick-copy-btn').click();
  await flush();
  assert.match(copied, /> Transcript question/);
  assert.match(copied, /Transcript answer/);
});

test('Q-04 LATEST passes paired Q and CoT; selection/export-all/multi-select do not stack Q', t => {
  const f = platforms[0];
  const p = setup(t, { ...f, prefs: { includeQuestion: true }, html: f.user('u1', '问题') + f.reply('a1', '回答') });
  const original = p.adapter.extractMarkdown;
  p.adapter.extractMarkdown = el => ({ ...original(el), thinking: '思考过程' });
  const seen = [];
  p.core.showPreviewModal = (md, options) => seen.push({ md, options });
  p.w.ChatSavorBridge.handle('LATEST');
  assert.equal(seen[0].options.question, '问题'); assert.equal(seen[0].options.thinking, '思考过程');
  p.w.ChatSavorBridge.handle('EXPORT_ALL');
  assert.equal(seen[1].options.mode, 'conversation'); assert.equal(seen[1].options.question, undefined);
  const range = p.document.createRange(); range.selectNodeContents(p.document.querySelector('#a1 p'));
  p.w.getSelection().addRange(range);
  p.w.ChatSavorBridge.handle('SELECTION');
  assert.equal(seen[2].options?.question, undefined);
  p.w.getSelection().removeAllRanges();
  p.w.ChatSavorBridge.handle('TOGGLE_SELECT_MODE');
  const selectShadow = p.document.querySelector('.ai-saver-select-host').shadowRoot;
  button(selectShadow, '仅选 AI 回复').click(); button(selectShadow, '导出选中').click();
  assert.equal(seen[3].options.mode, 'selection'); assert.equal(seen[3].options.question, undefined);
});

test('Q-04 welcome-only LATEST yields no question switch even when preference is enabled', t => {
  const f = platforms[0];
  const p = setup(t, { ...f, prefs: { includeQuestion: true }, html: f.reply('welcome', '你好') });
  p.w.ChatSavorBridge.handle('LATEST');
  const s = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  assert.equal(s.querySelector('.question-toggle'), null);
  assert.equal(s.querySelector('.raw-md-editor').value, '你好');
});

test('Q-04 metadata and filenames use the real question for all three styles', t => {
  const p = setup(t);
  for (const style of ['callout', 'heading', 'quote']) for (const title of ['ChatGPT', '新对话']) {
    p.document.title = title;
    const md = p.md.applyQuestionMode('好的当然可以', '解释Transformer注意力\n\n第二段', true, style);
    const meta = p.w.ChatSavorMeta.getPageMeta('chatgpt', md);
    assert.equal(meta.title, '解释Transformer注意力');
    assert.match(p.w.ChatSavorMeta.buildFilename(meta, 'md'), /_ChatGPT_解释Transformer注意力\.md$/);
  }
  assert.equal(p.w.ChatSavorMeta.getPageMeta('chatgpt', '> **提问**：单行提问\n\n回答').title, '单行提问');
  assert.equal(p.w.ChatSavorMeta.getPageMeta('chatgpt', '> [!abstract]- 思考过程\n> 实际内容').title, '实际内容');
  assert.equal(p.w.ChatSavorMeta.getPageMeta('chatgpt', '<details>\n<summary>思考过程</summary>\n实际内容').title, '实际内容');
});

for (const [theme, qBg, qBorder] of [['light', '#f5f7ff', '#dde3ff'], ['dark', '#1e293b', '#334155'], ['paper', '#f4efe4', '#e2d9c5']]) {
  test(`Q-04 ${theme} card: correct palette, valid XHTML and Q preserved as a whole top-level block`, t => {
    const p = setup(t);
    const html = p.md.render(p.md.applyQuestionMode('回答\n\n' + '正文 '.repeat(200), '问题 $x$\n\n第二段', true));
    const slices = p.w.ChatSavorCardImage.buildCardSlicesDom(html, { title: '分享卡片' }, { theme, maxSliceHeight: 180 });
    assert.equal(p.w.ChatSavorCardImage.THEMES[theme].qBg, qBg);
    assert.equal(p.w.ChatSavorCardImage.THEMES[theme].qBorder, qBorder);
    const docs = slices.map(slice => new p.w.DOMParser().parseFromString(slice.xhtml, 'application/xhtml+xml'));
    for (const doc of docs) assert.equal(doc.querySelector('parsererror'), null);
    assert.equal(docs.reduce((n, doc) => n + doc.querySelectorAll('.cs-question-block').length, 0), 1);
    const card = docs[0].querySelector('.cs-question-block');
    assert.ok(card); assert.equal(card.parentElement.className.baseVal || card.parentElement.getAttribute('class'), 'card-body');
    assert.match(card.textContent, /第二段/); assert.ok(card.querySelector('math'));
    const css = docs[0].querySelector('style').textContent;
    assert.ok(css.includes('background:' + qBg)); assert.ok(css.includes('border:1px solid ' + qBorder));
    assert.doesNotMatch(css, /max-height:160px|mask-image/);
  });
}

test('Q-04 Word build: no raw question marker, styled paragraphs, native math/code/lists and valid XML', async t => {
  const p = setup(t);
  const md = p.md.applyQuestionMode('AI 回答', '问题 $x^2$\n\n- 条目\n\n```js\nconst n = 1;\n```\n\n$$\nx+y\n$$', true);
  const bytes = await readBlob(p, p.w.ChatSavorDocx.build(md), true);
  const text = bytes.toString('utf8');
  assert.doesNotMatch(text, /\[!question\]/); assert.match(text, /Q · 提问/);
  assert.match(text, /w:fill="F1F5F9"/); assert.match(text, /w:left w:val="single" w:sz="18" w:space="8" w:color="4F46E5"/);
  const xml = p.w.ChatSavorDocx.markdownToDocumentXml(md);
  const doc = new p.w.DOMParser().parseFromString(xml, 'application/xml');
  assert.equal(doc.querySelector('parsererror'), null);
  assert.match(xml, /<m:oMath>/); assert.match(xml, /<m:oMathPara>/);
  assert.match(xml, /const n = 1;/); assert.match(xml, /ListParagraph/); assert.doesNotMatch(xml, /```/);
  const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const last = [...doc.getElementsByTagNameNS(ns, 'p')].at(-1);
  assert.match(last.textContent, /AI 回答/); assert.equal(last.getElementsByTagNameNS(ns, 'shd').length, 0);
});

test('Q-04 async Word media pipeline keeps Q styling, math and heading formatting too', async t => {
  const p = setup(t);
  const uri = 'data:image/png;base64,iVBORw0KGgo=';
  const md = p.md.applyQuestionMode('## AI 回答\n\n$x^2$', '问题\n\n![图](' + uri + ')\n\n- 条目', true);
  const bytes = await readBlob(p, await p.w.ChatSavorDocx.buildAsync(md), true);
  const text = bytes.toString('utf8');
  assert.doesNotMatch(text, /\[!question\]|CHATSAVORIMAGE|data:image\/png/);
  assert.match(text, /Q · 提问/); assert.match(text, /F1F5F9/);
  assert.match(text, /word\/media\/image1.png/); assert.match(text, /<w:drawing>/);
  assert.match(text, /Heading2/); assert.match(text, /<m:oMath>/);
  const xml = zipEntries(bytes)['word/document.xml'].toString('utf8');
  assert.equal(new p.w.DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror'), null);
});

test('Q-04 LaTeX build: clean Q label, rich content and untouched formula source', t => {
  const p = setup(t);
  const md = p.md.applyQuestionMode('AI 回答', '问题 $x^2$\n\n- 条目\n\n```python\nx = 1\n```\n\n$$\nx+y\n$$', true);
  const tex = p.w.ChatSavorLatex.build(md, { title: '问答导出' });
  assert.doesNotMatch(tex, /\[!question\]/); assert.match(tex, /\\begin\{quote\}\n\\textbf\{提问：\}\\par/);
  assert.match(tex, /\$x\^2\$/); assert.match(tex, /\\begin\{itemize\}/);
  assert.match(tex, /x = 1/); assert.match(tex, /\\begin\{equation\*\}\nx\+y/);
  assert.ok(tex.indexOf('提问：') < tex.indexOf('AI 回答'));
});

test('Q-04 print screen/print styles preserve frame, IDs and allow long questions to span pages', t => {
  const p = setup(t);
  const html = read('src/export/print.html');
  const doc = new p.w.DOMParser().parseFromString(html, 'text/html');
  assert.ok(doc.querySelector('table.print-frame > tbody .page-body-cell > #content'));
  for (const id of ['toolbar', 'status', 'content', 'running-header', 'running-footer', 'print', 'dynamic-page-style']) assert.ok(doc.getElementById(id));
  assert.match(html, /#content \.cs-question-block\s*\{/);
  assert.match(html, /@media print[\s\S]*\.cs-question-header\s*\{[^}]*break-after: avoid/);
  assert.match(html, /-webkit-print-color-adjust: exact/);
  assert.doesNotMatch(html, /\.cs-question-block\s*\{[^}]*(?:break-inside|max-height)/);
});

test('Q-05 options defaults, controls and storage-backed load/save with compatibility mirrors', t => {
  const p = setup(t, { optionsPage: true });
  const get = id => p.document.getElementById(id);
  assert.equal(get('includeQuestion').checked, false); assert.equal(get('questionStyle').value, 'callout');
  assert.deepEqual([...get('questionStyle').options].map(o => o.value), ['callout', 'heading', 'quote']);
  get('includeQuestion').checked = true; get('questionStyle').value = 'heading'; get('save').click();
  assert.equal(JSON.parse(p.store.prefs).includeQuestion, true); assert.equal(JSON.parse(p.store.prefs).questionStyle, 'heading');
  assert.equal(p.w.localStorage.getItem('chatsavor_includeQuestion'), '1'); assert.equal(p.w.localStorage.getItem('chatsavor_questionStyle'), 'heading');
  const loaded = setup(t, { optionsPage: true, prefs: { includeQuestion: true, questionStyle: 'quote' } });
  assert.equal(loaded.document.getElementById('includeQuestion').checked, true);
  assert.equal(loaded.document.getElementById('questionStyle').value, 'quote');
  const invalid = setup(t, { optionsPage: true, prefs: { questionStyle: 'invalid' } });
  assert.equal(invalid.document.getElementById('questionStyle').value, 'callout');
});

test('Q-05 storage.local is authoritative across origins, onChanged updates prefs and legacy-only fallback works', t => {
  const p = setup(t, { prefs: { includeQuestion: false, questionStyle: 'quote' } });
  p.w.localStorage.setItem('chatsavor_includeQuestion', 'true');
  assert.equal(modal(p, '回答', { question: '问题' }).querySelector('.question-toggle input').checked, false);
  p.updatePrefs({ includeQuestion: true, questionStyle: 'heading' });
  assert.equal(p.core.getPrefs().questionStyle, 'heading');
  assert.match(modal(p, '回答', { question: '问题' }).querySelector('.raw-md-editor').value, /^## 提问/);
  const legacy = setup(t, { chrome: false });
  legacy.w.localStorage.setItem('chatsavor_includeQuestion', '1'); legacy.w.localStorage.setItem('chatsavor_questionStyle', 'quote');
  assert.equal(modal(legacy, '回答', { question: '问题' }).querySelector('.raw-md-editor').value, '> **提问**：问题\n\n回答');
});
