const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function contentPage(t, url = 'https://chatgpt.com/c/1') {
  const dom = new JSDOM('<!doctype html><html><head><title>My Chat - ChatGPT</title></head><body><main></main></body></html>', {
    url, runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  return { window: dom.window, document: dom.window.document };
}

test('REG metadata resolves platform from bridge status().adapter string', t => {
  const p = contentPage(t);
  p.window.ChatSavorBridge.status = function () { return { adapter: 'gemini' }; };
  const meta = p.window.ChatSavorMeta.getPageMeta(null, 'body');
  assert.equal(meta.platform, 'Gemini', 'must read the string adapter from status()');
  assert.equal(meta.platformId, 'gemini');
});

test('REG collectCitations does not mutate the host page DOM', t => {
  const p = contentPage(t);
  const main = p.document.querySelector('main');
  main.innerHTML = '<a href="https://example.com/a">Source</a>';
  const before = main.innerHTML;
  p.window.ChatSavorMarkdown.collectCitations(main);
  assert.equal(main.innerHTML, before, 'citation collection must be side-effect free');
});

test('REG editing markdown does not double-wrap thinking block on CoT switch', async t => {
  const p = contentPage(t);
  p.window.ChatSavorCore.showPreviewModal('plain body', { thinking: 'my thought' });
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const select = shadow.querySelector('select.cot-mode');
  select.value = 'details';
  select.dispatchEvent(new p.window.Event('change'));
  const editor = shadow.querySelector('textarea.raw-md-editor');
  const wrapped = editor.value;
  assert.equal((wrapped.match(/<details>/g) || []).length, 1);
  editor.value = 'user edited body';
  editor.dispatchEvent(new p.window.Event('input'));
  await new Promise(r => setTimeout(r, 260));
  assert.equal(shadow.querySelector('.raw-md-editor').textContent, 'user edited body');
  // BUG-09: switching CoT re-applies the mode to the latest edited body,
  // producing exactly one thinking block (never a double wrap).
  select.value = 'callout';
  select.dispatchEvent(new p.window.Event('change'));
  const finalText = shadow.querySelector('.raw-md-editor').value;
  assert.equal((finalText.match(/思考过程/g) || []).length, 1, 'exactly one thinking block');
  assert.ok(finalText.includes('user edited body'), 'edited body preserved');
  assert.match(finalText, /\[!abstract\]- 思考过程/);
});

test('REG print page payload write completes before opening the tab', async t => {
  const calls = [];
  let setCb = null;
  const context = vm.createContext({
    URL, console: { warn() {}, error() {}, log() {} },
    chrome: {
      runtime: {
        getManifest: () => manifest,
        getURL: p => 'chrome-extension://id/' + p,
        onInstalled: { addListener() {} }, onStartup: { addListener() {} }, onMessage: { addListener: fn => { calls.push(fn); } },
      },
      tabs: {
        query: async () => [],
        create: info => calls.push({ created: info.url }),
        onUpdated: { addListener() {} }, onRemoved: { addListener() {} },
      },
      storage: { session: { set: (obj, cb) => { setCb = cb; } } },
      scripting: { executeScript: async () => [] },
    },
  });
  vm.runInContext(fs.readFileSync(path.join(root, 'src/connection.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'src/background.js'), 'utf8'), context);
  const onMessage = calls[0];
  let responded = false;
  onMessage({ type: 'CHATSAVOR_OPEN_PRINT', payload: { html: '<p>x</p>' } }, {}, () => { responded = true; });
  assert.equal(responded, false, 'must wait for storage.session.set callback');
  assert.ok(setCb, 'storage.session.set must be called');
  setCb();
  assert.equal(responded, true, 'response after persistence');
  assert.ok(calls.some(c => c.created && c.created.includes('print.html?id=')), 'tab opened after write');
});

test('REG grok stays mounted but inactive on x.com/home and activates on /i/grok', t => {
  const dom = new JSDOM('<!doctype html><html><head><title>X</title></head><body><main><div class="message-bubble"><div class="response-content-markdown">Grok answer</div></div></main></body></html>', {
    url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true,
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js') continue;
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  const adapter = window.ChatSavorAdapters.grok;
  assert.ok(adapter, 'mounted on x.com/home');
  assert.equal(adapter.getResponses().length, 0, 'inactive route exposes no replies');
  assert.equal(window.document.querySelectorAll('.ai-saver-host').length, 0);
  window.history.pushState({}, '', '/i/grok');
  // Periodic scan detects pushState (no popstate event fired).
  adapter.scan(false);
  assert.equal(adapter.getResponses().length, 1, 'SPA route activation exposes replies');
});

test('REG katex bundle does not warn in quirks-mode blank subframes', t => {
  // No <!DOCTYPE html> -> document.compatMode === "BackCompat" (same as about:blank iframes).
  const dom = new JSDOM('<html><body></body></html>', { url: 'about:blank', runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  assert.equal(dom.window.document.compatMode, 'BackCompat');
  const warnings = [];
  dom.window.console.warn = (...args) => warnings.push(args.join(' '));
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/katex.js'), 'utf8'));
  assert.equal(warnings.length, 0, 'must not emit quirks-mode console.warn in chrome://extensions errors');
  const mathml = dom.window.katex.renderToString('E = mc^2', { output: 'mathml' });
  assert.match(mathml, /<math/);
});

test('REG flowchart SVG preserves internal <style>, freezes live computed styles, and sanitizes @import', t => {
  const html = `<!doctype html><html><head><style>
    .flow-box { fill: rgb(230, 242, 255); stroke: rgb(147, 197, 253); }
    .flow-edge { fill: none; stroke: rgb(148, 163, 184); stroke-width: 1.5px; }
    .flow-label { fill: rgb(15, 23, 42); text-anchor: middle; font-size: 13px; }
  </style></head><body><div id="reply"><p>动机链：</p><svg viewBox="0 0 400 200">
    <style>@import url("https://evil.example/a.css"); .node-extra { fill: var(--bg-surface); }</style>
    <rect class="flow-box" x="10" y="10" width="160" height="40" rx="8"></rect>
    <path class="flow-edge" d="M 90 50 L 90 120"></path>
    <text class="flow-label" x="90" y="34">节点一</text>
    <text class="flow-label" x="90" y="140">节点二</text>
  </svg></div></body></html>`;
  const dom = new JSDOM(html, { url: 'https://chatgpt.com/c/svg-flow', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole() });
  t.after(() => dom.window.close());
  const { window } = dom;
  for (const script of ['src/content/dom.js', 'src/lib/turndown.js', 'src/lib/marked.js', 'src/content/markdown.js']) {
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  const reply = window.document.getElementById('reply');
  const res = window.ChatSavorMarkdown.extract(reply);
  assert.ok(res && res.markdown, 'markdown extracted');
  const match = /data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/.exec(res.markdown);
  assert.ok(match, 'flowchart serialized as base64 svg image');
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  assert.ok(decoded.includes('<style>'), 'internal <style> inside <svg> must be preserved');
  assert.ok(!/@import/i.test(decoded), '@import inside SVG <style> must be stripped');
  assert.ok(decoded.includes('#f8fafc'), 'CSS var(--bg-surface) inside SVG <style> must be resolved');
  assert.ok(decoded.includes('rgb(230, 242, 255)'), 'live computed fill on <rect> must be frozen');
  assert.ok(decoded.includes('fill: none'), 'live computed fill: none on <path> must be frozen');
  assert.ok(decoded.includes('text-anchor: middle'), 'live computed text-anchor on <text> must be frozen');
});

test('REG table/formula tabs prevent flex-shrink clipping, render KaTeX preview, and clean single-line LaTeX breaks', t => {
  const dom = new JSDOM('<!doctype html><html><body><div id="m"><span class="katex-display"><span class="katex"><annotation encoding="application/x-tex">\\mathcal L_{MSE}\n=\n\\frac{1}{N}</annotation></span></span></div></body></html>', {
    url: 'https://chatgpt.com/c/formula-table-fix', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  for (const script of ['src/content/dom.js', 'src/lib/turndown.js', 'src/lib/marked.js', 'src/lib/katex.js', 'src/content/markdown.js', 'src/content/modal-styles.js', 'src/content/modal-actions.js', 'src/content/modal-tabs.js', 'src/content/modal-thread.js', 'src/content/prefs-store.js', 'src/content/structured-extractor.js', 'src/content/core.js']) {
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }

  // 1) CSS flex-shrink protection for table & formula cards
  const css = window.ChatSavorModalStyles.getModalCss();
  assert.match(css, /\.structured-card\{[^}]*flex-shrink:0/, 'structured-card must not flex-shrink');
  assert.match(css, /\.formula-item\{[^}]*flex-shrink:0/, 'formula-item must not flex-shrink');
  assert.ok(!/\.code-list,\.table-list\{[^}]*max-height:58vh/.test(css), 'table-list must not clip inside a 58vh nested flex box');

  // 2) Single-line LaTeX newline cleanup
  const extracted = window.ChatSavorMarkdown.extract(window.document.getElementById('m'));
  assert.ok(extracted && extracted.markdown.includes('\\mathcal L_{MSE} = \\frac{1}{N}'), 'single-line formula newlines should collapse to spaces');

  // 3) Formula tab renders KaTeX preview + filter
  const sampleMd = '$$\n\\mathcal L_{MSE} = \\frac{1}{N}\n$$\n\n变量 $U$ 和 $X_i$。';
  window.ChatSavorCore.showPreviewModal(sampleMd, {});
  const modalHost = window.document.querySelector('.ai-saver-modal-host');
  assert.ok(modalHost, 'preview modal opened');
  const shadow = modalHost.shadowRoot;
  const formulaItems = shadow.querySelectorAll('.formula-item');
  assert.equal(formulaItems.length, 3, 'renders 1 display + 2 inline formulas');
  assert.ok(formulaItems[0].querySelector('.formula-preview math'), 'renders KaTeX MathML preview inside formula card');

  // 4) Formula MD & PPT copy buttons + Office MathML output
  const formulaBtns = [...formulaItems[0].querySelectorAll('.structured-head button')].map(b => b.textContent);
  assert.deepEqual(formulaBtns, ['复制 MD', '复制 LaTeX', '复制 PPT']);
  const officeMathML = window.ChatSavorMarkdown.toOfficeMathML('\\frac{1}{N}\\sum_{i=1}^N x_i', true);
  assert.ok(officeMathML.startsWith('<math ') && officeMathML.includes('xmlns="http://www.w3.org/1998/Math/MathML"'), 'valid Office MathML root');
  assert.ok(!officeMathML.includes('<annotation') && !officeMathML.includes('<semantics'), 'strips KaTeX annotation/semantics wrappers for PowerPoint');

  // 5) Table MD copy helper & button
  const mdTable = window.ChatSavorStructured.tableToMarkdown({ headers: ['模型', '指标'], rows: [['EMR-Diff', 'PSNR | SAM']] });
  assert.equal(mdTable, '| 模型 | 指标 |\n| --- | --- |\n| EMR-Diff | PSNR \\| SAM |');
  window.ChatSavorCore.showPreviewModal('| A | B |\n| --- | --- |\n| 1 | 2 |', {});
  const shadow2 = window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const tableBtns = [...shadow2.querySelectorAll('.table-card .structured-head button')].map(b => b.textContent);
  assert.deepEqual(tableBtns, ['复制 MD', '复制 TSV (Excel)', '下载 .csv']);
});

test('REG diagrams tab extracts SVG flowcharts and Mermaid blocks with PNG/SVG/MD/ZIP actions', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://grok.com/c/diagram-tab', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  for (const script of ['src/content/dom.js', 'src/lib/turndown.js', 'src/lib/marked.js', 'src/lib/katex.js', 'src/lib/zip.js', 'src/content/markdown.js', 'src/content/modal-styles.js', 'src/content/modal-actions.js', 'src/content/prefs-store.js', 'src/content/structured-extractor.js', 'src/content/core.js']) {
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 680"><rect x="10" y="10" width="200" height="40"/><text x="20" y="35">步骤一</text><text x="20" y="85">步骤二</text></svg>';
  const svgUri = 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
  const md = `研究流程：\n\n![研究流程图](${svgUri})\n\n\`\`\`mermaid\nflowchart TD\n  A[输入] --> B[输出]\n\`\`\`\n`;

  const diagrams = window.ChatSavorStructured.extractDiagrams(md);
  assert.equal(diagrams.length, 2);
  assert.equal(diagrams[0].kind, 'svg');
  assert.equal(diagrams[0].width, 420);
  assert.equal(diagrams[0].height, 680);
  assert.ok(diagrams[0].svgText.includes('步骤一'));
  assert.equal(diagrams[1].kind, 'mermaid');
  assert.ok(diagrams[1].source.includes('flowchart TD'));

  const zipRes = window.ChatSavorStructured.buildDiagramZip(diagrams, 'flow');
  assert.equal(zipRes.count, 2);
  assert.equal(zipRes.filename, 'flow_diagrams.zip');

  window.ChatSavorCore.showPreviewModal(md, {});
  const shadow = window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const tabs = [...shadow.querySelectorAll('.tab')].map(b => b.textContent);
  assert.ok(tabs.includes('图表 (2)'), 'Charts tab appears with count');
  const cards = [...shadow.querySelectorAll('.diagram-card')];
  assert.equal(cards.length, 2);
  assert.deepEqual([...cards[0].querySelectorAll('.structured-head button')].map(b => b.textContent), ['复制 PNG', '下载 .png', '下载 .svg', '复制 MD']);
  assert.ok(cards[0].querySelector('.diagram-preview img'), 'SVG card renders image preview');
  assert.deepEqual([...cards[1].querySelectorAll('.structured-head button')].map(b => b.textContent), ['复制 MD', '复制源码', '下载 .mmd']);
});
