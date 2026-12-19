const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const EXT_ROOT = path.resolve(__dirname, '..');

function loadScript(ctx, relPath) {
  const full = path.join(EXT_ROOT, relPath);
  const code = fs.readFileSync(full, 'utf8');
  vm.runInContext(code, ctx, { filename: relPath });
}

function createDomCtx() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/test-123',
    pretendToBeVisual: true,
  });
  const ctx = vm.createContext(dom.window);
  ctx.globalThis = dom.window;
  ctx.console = console;
  ctx.Blob = globalThis.Blob;
  ctx.atob = (s) => Buffer.from(s, 'base64').toString('binary');
  ctx.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
  ctx.TextEncoder = TextEncoder;
  ctx.TextDecoder = TextDecoder;
  loadScript(ctx, 'src/lib/marked.js');
  loadScript(ctx, 'src/lib/katex.js');
  loadScript(ctx, 'src/lib/syntax-highlight.js');
  loadScript(ctx, 'src/lib/zip.js');
  loadScript(ctx, 'src/content/markdown.js');
  loadScript(ctx, 'src/lib/wechat-formatter.js');
  loadScript(ctx, 'src/lib/pptx-builder.js');
  return ctx;
}

function parseZipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map();
  let offset = 0;
  const decoder = new TextDecoder('utf-8');
  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const data = bytes.subarray(dataStart, dataStart + compSize);
    entries.set(name, decoder.decode(data));
    offset = dataStart + compSize;
  }
  return entries;
}

test('V23B-1 WeChat formatter emits pure inline-styled HTML with no style/script/on*', () => {
  const ctx = createDomCtx();
  const md = [
    '# 标题一',
    '',
    '## 标题二',
    '',
    '参考 [OpenAI](https://openai.com) 的文档。',
    '',
    '> 引用一段内容',
    '',
    '| 列A | 列B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '<script>alert(1)</script><img src="x" onerror="alert(2)">',
  ].join('\n');

  const out = ctx.ChatSavorWechat.renderWechatHtml(md, { theme: 'tech-blue', footnotes: true });
  assert.ok(out.html.includes('style="'));
  assert.ok(!/<script/i.test(out.html));
  assert.ok(!/<style/i.test(out.html));
  assert.ok(!/\sonerror=/i.test(out.html));
  assert.ok(out.html.includes('border-left:4px solid'));
  assert.ok(out.html.includes('参考链接'));
  assert.equal(out.footnotes.length, 1);
  assert.equal(out.footnotes[0].url, 'https://openai.com');
  assert.ok(out.html.includes('[1] OpenAI: https://openai.com'));
});

test('V23B-2 WeChat formatter inlines syntax-highlight tokens inside code blocks', () => {
  const ctx = createDomCtx();
  const md = '```js\nconst x = "hello"; // comment\n```';
  const out = ctx.ChatSavorWechat.renderWechatHtml(md, { theme: 'minimal-ink' });
  assert.ok(!out.html.includes('cs-hl-keyword'));
  assert.ok(out.html.includes('color:#93c5fd'));
  assert.ok(out.html.includes('color:#86efac'));
  assert.ok(out.html.includes('color:#94a3b8'));
  assert.ok(out.html.includes('overflow-x:auto'));
});

test('V23B-3 WeChat formatter supports 3 themes and strips native math tags', () => {
  const ctx = createDomCtx();
  const themes = ctx.ChatSavorWechat.listThemes();
  assert.equal(themes.length, 3);
  const md = '行内公式 $E=mc^2$ 和块级公式：\n\n$$\n\\sum_{i=1}^n i\n$$';
  const out = ctx.ChatSavorWechat.renderWechatHtml(md, { theme: 'academic-warm' });
  assert.ok(!/<math[\s>]/i.test(out.html));
  assert.ok(out.html.includes('E=mc^2') || out.html.includes('mc'));
});

test('V23B-4 PPTX builder produces valid OOXML package with unique shape IDs', async () => {
  const ctx = createDomCtx();
  const md = [
    '# 第一章 背景',
    '- 要点 1',
    '- 要点 2',
    '- 要点 3',
    '- 要点 4',
    '- 要点 5',
    '- 要点 6',
    '- 要点 7',
    '- 要点 8 溢出续页',
    '',
    '## 第二章 对比表',
    '| 模型 | 分数 |',
    '| --- | --- |',
    '| GPT | 95 |',
    '| Claude | 96 |',
    '',
    '## 第三章 示例\x07代码',
    '```python',
    'def hi(name):',
    '    return f"hello {name}"',
    '```',
  ].join('\n');

  const blob = ctx.ChatSavorPptx.build(md, { title: '测试汇报', platform: 'ChatGPT', date: '2026-12-19' }, { theme: 'dark-tech' });
  assert.ok(blob && blob.size > 0);
  const buf = new Uint8Array(await blob.arrayBuffer());
  const entries = parseZipEntries(buf);

  assert.ok(entries.has('[Content_Types].xml'));
  assert.ok(entries.has('_rels/.rels'));
  assert.ok(entries.has('ppt/presentation.xml'));
  assert.ok(entries.has('ppt/_rels/presentation.xml.rels'));
  assert.ok(entries.has('ppt/slides/slide1.xml'));

  // Cover + 2 bullets slides (overflow) + table + code + closing = 6 slides
  assert.equal(entries.has('ppt/slides/slide6.xml'), true);
  assert.ok(entries.get('ppt/slides/slide4.xml').includes('<a:tbl>'));
  assert.ok(entries.get('ppt/slides/slide5.xml').includes('Consolas'));
  // Illegal control character \x07 stripped
  assert.ok(!entries.get('ppt/slides/slide5.xml').includes('\x07'));

  // Check cNvPr id uniqueness inside each slide
  for (const [name, xml] of entries.entries()) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(name)) continue;
    const ids = [...xml.matchAll(/<p:cNvPr id="(\d+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `Duplicate cNvPr id in ${name}`);
  }
});

test('V23B-5 PPTX builder embeds data-URI images into ppt/media', async () => {
  const ctx = createDomCtx();
  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const md = `## 图表\n![示例图](${tinyPng})`;
  const blob = await ctx.ChatSavorPptx.buildAsync(md, { title: '图文汇报' });
  const buf = new Uint8Array(await blob.arrayBuffer());
  const entries = parseZipEntries(buf);
  assert.ok(entries.has('ppt/media/image1.png'));
  assert.ok(entries.get('ppt/slides/slide2.xml').includes('<p:pic>'));
  assert.ok(entries.get('ppt/slides/_rels/slide2.xml.rels').includes('../media/image1.png'));
});
