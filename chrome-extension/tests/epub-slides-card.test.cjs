// Phase 4 regression: EPUB 3.0 builder, offline slides, card-image social presets, zip STORED.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

// ---------- harness ----------
function page(t, html = '') {
  const dom = new JSDOM('<!doctype html><html><head><title>Phase4 - ChatGPT</title></head><body>' + html + '</body></html>', {
    url: 'https://chatgpt.com/c/phase4', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  const w = dom.window;
  w.TextEncoder = TextEncoder;
  w.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 320, height: 80 }] : []; };
  t.after(() => w.close());
  const store = { prefs: '{}' };
  w.chrome = {
    storage: {
      local: {
        get(key, callback) { callback({ [key]: store[key] }); },
        set(values, callback) { Object.assign(store, values); if (callback) callback(); },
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
    getTurns() { return [...w.document.querySelectorAll('[data-role]')].map(element => ({ role: element.dataset.role, element })); },
    getResponses() { return [...w.document.querySelectorAll('[data-role="assistant"]')]; },
    extractQuestion(element) { return element.textContent.trim(); },
    extractMarkdown(element) { return { markdown: element.dataset.md ?? element.textContent.trim(), thinking: '' }; },
    scan() {},
  };
  w.ChatSavorBridge.register(adapter);
  return { w, document: w.document, store, core: w.ChatSavorCore, epub: w.ChatSavorEpub, slides: w.ChatSavorSlides, card: w.ChatSavorCardImage, zip: w.ChatSavorZip };
}

// Little-endian local-header walker; also returns compression method + flag.
function zipEntries(bytes) {
  const files = [];
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const flag = bytes.readUInt16LE(offset + 6);
    const method = bytes.readUInt16LE(offset + 8);
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const name = bytes.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    const start = offset + 30 + nameLength + extraLength;
    files.push({ name, flag, method, extraLength, data: bytes.subarray(start, start + size) });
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

const META = { title: '解释 Transformer 注意力机制', platform: 'ChatGPT', platformId: 'chatgpt', date: '2026-11-24', datetime: '2026-11-24 15:04', url: 'https://chatgpt.com/c/phase4' };

// ---------- A. zip.js STORED / order ----------
test('P4-A1 zip keeps STORED method 0, UTF-8 flag and input order for all entries', t => {
  const p = page(t);
  const entries = [
    { name: 'mimetype', data: 'application/epub+zip', store: true },
    { name: 'META-INF/container.xml', data: '<container/>' },
    { name: 'OEBPS/style.css', data: 'body{}' },
  ];
  const parsed = zipEntries(Buffer.from(p.zip.packBytes(entries)));
  assert.deepEqual(parsed.map(f => f.name), ['mimetype', 'META-INF/container.xml', 'OEBPS/style.css']);
  parsed.forEach(file => {
    assert.equal(file.method, 0, file.name + ' must be STORED');
    assert.equal(file.extraLength, 0, file.name + ' must have no extra field');
    assert.equal(file.flag & 0x0800, 0x0800, file.name + ' keeps the UTF-8 flag');
  });
  assert.equal(parsed[0].data.toString('utf8'), 'application/epub+zip');
});

test('P4-A2 zip pack exposes the STORED constant and mixes text/binary payloads', t => {
  const p = page(t);
  assert.equal(p.zip.STORED, 0);
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parsed = zipEntries(Buffer.from(p.zip.packBytes([{ name: 'a.txt', data: 'hi' }, { name: 'b.png', data: bytes }])));
  assert.equal(parsed[0].data.toString('utf8'), 'hi');
  assert.deepEqual(Array.from(parsed[1].data), Array.from(bytes));
});

// ---------- B. EPUB ----------
test('P4-B1 buildEpubBlob produces a valid EPUB 3.0 container with mimetype first', async t => {
  const p = page(t);
  const result = p.epub.buildEpubBlob('# 第一章\n\n正文。\n\n---\n\n# 第二章\n\n更多正文。', META);
  const entries = zipEntries(await readBlob(p, result.blob));
  assert.equal(entries[0].name, 'mimetype', 'mimetype must be the first entry');
  assert.equal(entries[0].method, 0, 'mimetype must be STORED');
  assert.equal(entries[0].extraLength, 0, 'mimetype must carry no extra field');
  assert.equal(entries[0].data.toString('utf8'), 'application/epub+zip');
  assert.equal(result.blob.type, 'application/epub+zip');
  const names = entries.map(f => f.name);
  ['META-INF/container.xml', 'OEBPS/content.opf', 'OEBPS/nav.xhtml', 'OEBPS/style.css', 'OEBPS/chapter_01.xhtml', 'OEBPS/chapter_02.xhtml']
    .forEach(name => assert.ok(names.includes(name), name + ' missing from ' + names.join(',')));
  assert.match(result.filename, /\.epub$/);
});

test('P4-B2 content.opf and nav.xhtml carry the required metadata', async t => {
  const p = page(t);
  const result = p.epub.buildEpubBlob('# 甲\n\n甲正文\n\n---\n\n# 乙\n\n乙正文', META);
  const files = Object.fromEntries(zipEntries(await readBlob(p, result.blob)).map(f => [f.name, f.data.toString('utf8')]));
  const opf = files['OEBPS/content.opf'];
  assert.match(opf, /<package[^>]+version="3\.0"/);
  assert.match(opf, /urn:uuid:[0-9a-f-]{36}/);
  assert.match(opf, /<dc:title>解释 Transformer 注意力机制<\/dc:title>/);
  assert.match(opf, /<dc:creator>ChatGPT<\/dc:creator>/);
  assert.match(opf, /<dc:language>zh-CN<\/dc:language>/);
  assert.match(opf, /dcterms:modified/);
  assert.match(opf, /properties="nav"/);
  assert.match(opf, /idref="chapter_01"/);
  assert.match(opf, /idref="chapter_02"/);
  const nav = files['OEBPS/nav.xhtml'];
  assert.match(nav, /epub:type="toc"/);
  assert.match(nav, /href="chapter_01\.xhtml"/);
  assert.match(nav, /甲/);
  const container = files['META-INF/container.xml'];
  assert.match(container, /full-path="OEBPS\/content\.opf"/);
  assert.match(container, /media-type="application\/oebps-package\+xml"/);
});

test('P4-B3 chapters are strict XHTML and strip scripts, styles and inline handlers', async t => {
  const p = page(t);
  const md = '# 章\n\n正文 <script>alert(1)</script>\n\n<img src="x" onerror="alert(1)">';
  const result = p.epub.buildEpubBlob(md, META);
  const files = Object.fromEntries(zipEntries(await readBlob(p, result.blob)).map(f => [f.name, f.data.toString('utf8')]));
  const chapter = files['OEBPS/chapter_01.xhtml'];
  assert.ok(chapter.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.match(chapter, /xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/);
  assert.ok(!/<script/i.test(chapter), 'no script tag');
  assert.ok(!/onerror/i.test(chapter), 'no inline handler');
  assert.ok(!/alert\(1\)/.test(chapter), 'no script body');
  const parsed = new p.w.DOMParser().parseFromString(chapter, 'application/xml');
  assert.equal(parsed.querySelector('parsererror'), null, 'chapter is well-formed XML');
});

test('P4-B4 splitChapters honours dividers and level-2 headings and skips fences', t => {
  const p = page(t);
  const md = [
    '## 第一节',
    '内容一',
    '```',
    '## 代码里的标题不该分章',
    '```',
    '---',
    '## 第二节',
    '内容二',
  ].join('\n');
  const chapters = p.epub.splitChapters(md);
  assert.equal(chapters.length, 2, JSON.stringify(chapters.map(c => c.title)));
  assert.equal(chapters[0].title, '第一节');
  assert.ok(chapters[0].markdown.includes('## 代码里的标题不该分章'));
  assert.equal(chapters[1].title, '第二节');
});

test('P4-B5 a single reply becomes exactly one chapter and escapeXml is strict', t => {
  const p = page(t);
  const chapters = p.epub.splitChapters('只有一段普通回复。');
  assert.equal(chapters.length, 1);
  assert.equal(p.epub.escapeXml('<a href="x">&</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  const result = p.epub.buildEpubBlob('无标题回复正文', { platform: 'DeepSeek' });
  assert.equal(result.chapters.length, 1);
  assert.match(result.filename, /DeepSeek/);
});

// ---------- C. slides ----------
test('P4-C1 slides split into a cover plus one page per section', t => {
  const p = page(t);
  const md = '# 标题一\n\n内容一\n\n---\n\n## 标题二\n\n内容二\n\n---\n\n## 标题三\n\n内容三';
  const html = p.slides.buildSlidesHtml(md, META);
  const dom = new JSDOM(html);
  const slides = dom.window.document.querySelectorAll('.slide');
  assert.equal(slides.length, 4, 'cover + 3 pages, got ' + slides.length);
  const cover = slides[0];
  assert.ok(cover.querySelector('.cover'), 'cover section present');
  assert.match(cover.textContent, /解释 Transformer 注意力机制/);
  assert.match(cover.textContent, /ChatGPT/);
  assert.match(cover.textContent, /2026-11-24/);
  assert.equal(slides[1].classList.contains('slide'), true);
});

test('P4-C2 slides HTML is self-contained and wires the keyboard nav', t => {
  const p = page(t);
  const html = p.slides.buildSlidesHtml('## A\n\n内容', META);
  assert.ok(!/<link[^>]+href=/i.test(html), 'no external stylesheet link');
  assert.ok(!/<script[^>]+src=/i.test(html), 'no external script');
  assert.ok(!/https?:\/\/(?!chatgpt\.com)[^\s"']+\.(?:js|css)/i.test(html), 'no CDN asset URLs');
  assert.ok(html.includes('<style>'));
  for (const key of ['ArrowRight', 'ArrowLeft', '" "', '"o"', '"t"', '"f"', 'fullscreen', 'overview']) {
    assert.ok(html.includes(key), 'nav script mentions ' + key);
  }
  assert.ok(html.includes('class="progress"'), 'progress bar present');
  assert.ok(html.includes('class="indicator"'), 'page indicator present');
});

test('P4-C3 slides render markdown through the sanitizer and drop scripts', t => {
  const p = page(t);
  const html = p.slides.buildSlidesHtml('## 页\n\n正文 <script>alert(9)</script>\n\n**粗体**', META);
  const dom = new JSDOM(html);
  const body = dom.window.document.body.innerHTML;
  assert.ok(!/alert\(9\)/.test(body), 'raw script body must not survive');
  assert.ok(dom.window.document.querySelectorAll('.slide').length >= 2);
  assert.ok(dom.window.document.querySelectorAll('script').length <= 1, 'only the nav script may remain');
});

test('P4-C4 splitSlides and filenameFor behave predictably', t => {
  const p = page(t);
  const pages = p.slides.splitSlides('## 一\n\nA\n\n---\n\n## 二\n\nB');
  assert.equal(pages.length, 2);
  assert.match(p.slides.filenameFor(META), /^2026-11-24_.*\.slides\.html$/);
  assert.equal(p.slides.splitSlides('').length, 0);
});

// ---------- D. card-image presets ----------
test('P4-D1 layout presets expose the specced widths and slice heights', t => {
  const p = page(t);
  const presets = p.card.LAYOUT_PRESETS;
  assert.equal(presets.standard.width, 760);
  assert.equal(presets.standard.maxSliceHeight, 3600);
  assert.equal(presets.mobile.width, 480);
  assert.equal(presets['xhs-3x4'].width, 600);
  assert.equal(presets['xhs-3x4'].maxSliceHeight, 800);
  assert.equal(p.card.resolvePreset({ layoutPreset: 'mobile' }).preset.width, 480);
  assert.equal(p.card.resolvePreset({}).key, 'standard');
  assert.equal(p.card.resolvePreset({ layoutPreset: 'nope' }).key, 'standard', 'unknown falls back to standard');
});

test('P4-D2 mobile and xhs presets change slice geometry, standard stays 760', t => {
  const p = page(t);
  const html = Array.from({ length: 14 }, (_, i) => '<p>这是第 ' + i + ' 段正文，用来撑起高度以触发分片。</p>').join('');
  const standard = p.card.buildCardSlicesDom(html, { title: 'T', platform: 'ChatGPT' }, { theme: 'light' });
  const mobile = p.card.buildCardSlicesDom(html, { title: 'T', platform: 'ChatGPT' }, { theme: 'light', layoutPreset: 'mobile' });
  const xhs = p.card.buildCardSlicesDom(html, { title: 'T', platform: 'ChatGPT' }, { theme: 'light', layoutPreset: 'xhs-3x4' });
  assert.equal(standard[0].cardWidth, 760);
  assert.equal(standard[0].outerWidth, 760 + 32 * 2);
  assert.equal(mobile[0].cardWidth, 480);
  assert.equal(mobile[0].outerWidth, 480 + 18 * 2);
  assert.equal(xhs[0].cardWidth, 600);
  assert.equal(xhs[0].outerWidth, 600 + 24 * 2);
  assert.ok(xhs.length >= standard.length, 'narrow slices must not produce fewer pages (xhs ' + xhs.length + ' vs standard ' + standard.length + ')');
});

test('P4-D3 xhs-3x4 slices respect the 800px block budget', t => {
  const p = page(t);
  const blocks = [];
  for (let i = 0; i < 12; i++) blocks.push({ index: i, top: i * 300, bottom: i * 300 + 280, height: 280 });
  const slices = p.card.computeSlices(blocks, p.card.LAYOUT_PRESETS['xhs-3x4'].maxSliceHeight);
  assert.ok(slices.length >= 4, 'expected several 800px slices, got ' + slices.length);
  slices.forEach(slice => {
    const total = slice.reduce((sum, b) => sum + b.height, 0);
    assert.ok(total <= 800 || slice.length === 1, 'slice budget respected: ' + total);
  });
});

test('P4-D4 page numbers and footer signature render per slice', t => {
  const p = page(t);
  const html = Array.from({ length: 20 }, (_, i) => '<p>第 ' + i + ' 段，用于分片。</p>').join('');
  const slices = p.card.buildCardSlicesDom(html, { title: 'T', platform: 'ChatGPT', datetime: '2026-11-24' }, {
    theme: 'light', layoutPreset: 'xhs-3x4', footerSignature: '@我的ID · 由 ChatSavor 生成',
  });
  assert.ok(slices.length > 1, 'need multiple slices, got ' + slices.length);
  const first = slices[0].xhtml;
  assert.ok(first.includes('@我的ID · 由 ChatSavor 生成'), 'signature in xhtml');
  assert.ok(/\d+ \/ \d+/.test(first) || slices.length === 1, 'page number rendered when sliced');
  const last = slices[slices.length - 1].xhtml;
  assert.ok(last.includes(slices.length + ' / ' + slices.length), 'last slice shows N / N');
});

test('P4-D5 showPageNumber and showHeader toggles are honoured', t => {
  const p = page(t);
  const html = Array.from({ length: 20 }, (_, i) => '<p>第 ' + i + ' 段。</p>').join('');
  const noNumber = p.card.buildCardSlicesDom(html, { title: 'T', platform: 'ChatGPT' }, { theme: 'light', showPageNumber: false });
  noNumber.forEach(slice => assert.ok(!/\d+ \/ \d+/.test(slice.xhtml), 'page numbers suppressed'));
  const noHeader = p.card.buildCardSlicesDom('<p>正文</p>', { title: 'T', platform: 'ChatGPT' }, { theme: 'light', showHeader: false });
  assert.ok(!noHeader[0].xhtml.includes('class="brand"'), 'brand header suppressed');
  const withHeader = p.card.buildCardSlicesDom('<p>正文</p>', { title: 'T', platform: 'ChatGPT' }, { theme: 'light' });
  assert.ok(withHeader[0].xhtml.includes('class="brand"'), 'brand header on by default');
});

test('P4-D6 default options reproduce the historical card geometry exactly', t => {
  const p = page(t);
  const html = '<h1>标题</h1><p>正文</p>';
  const plain = p.card.buildCardSlicesDom(html, { title: '标题', platform: 'ChatGPT' });
  const explicit = p.card.buildCardSlicesDom(html, { title: '标题', platform: 'ChatGPT' }, { layoutPreset: 'standard', theme: 'light', showHeader: true, showPageNumber: true });
  assert.equal(plain[0].cardWidth, 760);
  assert.equal(plain[0].outerWidth, 824);
  assert.equal(plain[0].outerHeight, explicit[0].outerHeight);
  assert.ok(plain[0].xhtml.includes('class="brand"'));
  assert.ok(plain[0].xhtml.includes('class="cs-card-stage"'));
  assert.ok(plain[0].svgDataUrl.startsWith('data:image/svg+xml'));
});

// ---------- E. core.js integration ----------
test('P4-E1 the dock exposes .epub and .slides.html without touching the 12-label footer', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  p.core.showPreviewModal('# 标题\n\n正文\n\n---\n\n## 第二节\n\n内容', { mode: 'single' });
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const footerLabels = Array.from(shadow.querySelectorAll('.modal-footer button'), node => node.textContent);
  assert.deepEqual(footerLabels, [
    '复制 Markdown', '复制富文本', '发送到 Obsidian', '保存到本地库',
    '复制长图', '下载长图', '.md', '.pdf', '.docx', '.tex', '.html', '.zip (离线含图)',
  ]);
  const dockLabels = Array.from(shadow.querySelectorAll('.structured-dock button'), node => node.textContent);
  assert.deepEqual(dockLabels, ['.json', '.jsonl', '.epub', '.slides.html', '.pptx', '✨ AI PPT', '复制公众号', '分发', '纯净复制']);
});

test('P4-E2 the card capsule gains the layout preset select', t => {
  const p = page(t, '<div data-role="assistant">x</div>');
  p.core.showPreviewModal('正文', { mode: 'single' });
  const shadow = p.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const capsule = shadow.querySelector('.card-capsule');
  assert.ok(capsule.querySelector('select.card-theme-select'), 'theme select kept');
  const layout = capsule.querySelector('select.card-layout-select');
  assert.ok(layout, 'layout preset select present');
  assert.deepEqual(Array.from(layout.options, option => option.value), ['standard', 'mobile', 'xhs-3x4']);
  assert.deepEqual(Array.from(layout.options, option => option.textContent), ['标准 760', '手机 480', '小红书 3:4']);
});

test('P4-E3 both builders are registered offline in dependency order', () => {
  const resident = manifest.content_scripts[0].js;
  assert.ok(!resident.includes('src/lib/epub-builder.js'), 'epub-builder is lazy in production');
  assert.ok(!resident.includes('src/lib/slides-builder.js'), 'slides-builder is lazy in production');
  const scripts = require('./helpers/content-scripts.cjs')(manifest);
  const at = name => scripts.indexOf(name);
  assert.ok(at('src/lib/epub-builder.js') !== -1, 'epub-builder registered');
  assert.ok(at('src/lib/slides-builder.js') !== -1, 'slides-builder registered');
  assert.ok(at('src/lib/zip.js') < at('src/lib/epub-builder.js'), 'zip loads before epub');
  assert.ok(at('src/lib/marked.js') < at('src/lib/slides-builder.js'), 'renderer loads before slides');
  assert.ok(at('src/lib/epub-builder.js') < at('src/content/core.js'));
  assert.ok(at('src/lib/slides-builder.js') < at('src/content/core.js'));
  for (const file of ['src/lib/epub-builder.js', 'src/lib/slides-builder.js']) {
    const source = read(file);
    assert.ok(!/\beval\s*\(/.test(source), file + ' must not use eval');
    assert.ok(!/new\s+Function\s*\(/.test(source), file + ' must not use new Function');
    assert.ok(!/<script[^>]+src=/i.test(source), file + ' must not emit external scripts');
  }
});
