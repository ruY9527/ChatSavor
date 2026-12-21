const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('V22-S2-1 ChatSavorResearch builds TOC skipping fenced code blocks and preserves YAML frontmatter', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/research-enhancer.js'), 'utf8'));
  const r = dom.window.ChatSavorResearch;
  const md = [
    '---',
    'title: "Deep Research"',
    '---',
    '',
    '# Overview',
    '```bash',
    '# not a heading',
    '```',
    '## Key Findings',
    '### Benchmark',
  ].join('\n');
  const headings = r.extractHeadings(md);
  assert.equal(headings.length, 3);
  assert.equal(headings[0].text, 'Overview');
  assert.equal(headings[1].text, 'Key Findings');

  const withToc = r.insertToc(md);
  assert.ok(withToc.startsWith('---\ntitle: "Deep Research"\n---'));
  assert.ok(withToc.includes('## 目录'));
  assert.ok(withToc.includes('- [Overview](#overview)'));
  assert.ok(withToc.includes('  - [Key Findings](#key-findings)'));
  // Idempotent on second call
  assert.equal(r.insertToc(withToc), withToc);
});

test('V22-S2-2 ChatSavorResearch extracts links and formats BibTeX, APA, IEEE and Markdown footnotes', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/research-enhancer.js'), 'utf8'));
  const r = dom.window.ChatSavorResearch;
  const md = 'See [Attention Is All You Need](https://arxiv.org/abs/1706.03762) and https://openai.com/research .';
  const links = r.extractLinks(md);
  assert.equal(links.length, 2);

  const bib = r.formatReferences(links, 'bibtex', { date: '2026-12-09' });
  assert.ok(bib.includes('@misc{ref1_arxivorg,'));
  assert.ok(bib.includes('title = {Attention Is All You Need}'));
  assert.ok(bib.includes('year = {2026}'));

  const apa = r.formatReferences(links, 'apa', { date: '2026-12-09' });
  assert.ok(apa.includes('1. arxiv.org. (2026). *Attention Is All You Need*.'));

  const ieee = r.formatReferences(links, 'ieee', { date: '2026-12-09' });
  assert.ok(ieee.includes('[1] "Attention Is All You Need," arxiv.org.'));

  const fn = r.formatReferences(links, 'markdown');
  assert.ok(fn.includes('[^1]: [Attention Is All You Need](https://arxiv.org/abs/1706.03762)'));
});

test('V22-S2-3 ChatSavorScrollCollector collects virtualized turns across scroll steps and restores scrollTop', async t => {
  const dom = new JSDOM('<!doctype html><html><body><div id="scroller"></div></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content/scroll-collector.js'), 'utf8'));

  const scroller = dom.window.document.getElementById('scroller');
  let scrollPos = 500;
  Object.defineProperty(scroller, 'scrollTop', { get: () => scrollPos, set: v => { scrollPos = v; } });
  Object.defineProperty(scroller, 'scrollHeight', { get: () => 2000 });
  Object.defineProperty(scroller, 'clientHeight', { get: () => 500 });

  // Simulate virtualized list: visible turns depend on current scrollTop
  const virtualWindows = [
    [{ role: 'user', text: 'Q1' }, { role: 'assistant', text: 'A1' }],
    [{ role: 'assistant', text: 'A1' }, { role: 'user', text: 'Q2' }, { role: 'assistant', text: 'A2' }],
    [{ role: 'user', text: 'Q3' }, { role: 'assistant', text: 'A3' }],
  ];
  const adapter = {
    getTurns() {
      const idx = Math.min(virtualWindows.length - 1, Math.floor(scrollPos / 500));
      return virtualWindows[idx].map(item => {
        const el = dom.window.document.createElement('div');
        el.textContent = item.text;
        return { role: item.role, element: el };
      });
    },
    extractMarkdown(el) { return { markdown: el.textContent }; },
  };

  const res = await dom.window.ChatSavorScrollCollector.collectVirtualizedTurns(adapter, { container: scroller, stepDelayMs: 0, maxSteps: 10 });
  assert.equal(res.turns.length, 6, 'all 6 unique turns collected without duplicates');
  assert.equal(scrollPos, 500, 'original scrollTop restored');
});

test('V22-S2-4 workbench structured dock inserts TOC into active preview', t => {
  const dom = new JSDOM('<!doctype html><html><head><title>Chat</title></head><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  dom.window.ChatSavorCore.showPreviewModal('# Intro\n\n## Details\n\nText');
  const shadow = dom.window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const tocBtn = [...shadow.querySelectorAll('.research-dock button')].find(b => b.textContent === '插入目录');
  assert.ok(tocBtn);
  tocBtn.click();
  assert.ok(shadow.querySelector('.raw-md').value.includes('## 目录'));
});
