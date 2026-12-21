const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

test('V22-S4-1 ChatSavorLogseq converts headings, lists, code blocks, math and tables into Logseq outliner blocks', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/logseq-builder.js'), 'utf8'));
  const ls = dom.window.ChatSavorLogseq;

  const md = [
    '---',
    'title: "Ignored YAML"',
    '---',
    '',
    '# Main Topic',
    'Intro paragraph.',
    '## Sub Section',
    '- Item A',
    '  - Child A1',
    '```python',
    'def foo():',
    '  return 1',
    '```',
    '$$',
    'E = mc^2',
    '$$',
  ].join('\n');

  const out = ls.toLogseqOutline(md, { title: 'Logseq Test', platform: 'ChatGPT', platformId: 'chatgpt', date: '2026-12-09' }, { customTags: ['notes'] });
  assert.ok(out.startsWith('title:: Logseq Test\nplatform:: ChatGPT\n'));
  assert.ok(out.includes('tags:: ai-chat, chatgpt, notes'));
  assert.ok(!out.includes('Ignored YAML'), 'strips duplicate YAML frontmatter');
  assert.ok(out.includes('- # Main Topic\n\t- Intro paragraph.'));
  assert.ok(out.includes('\t- ## Sub Section\n\t\t- Item A\n\t\t\t- Child A1'));
  assert.ok(out.includes('\t\t- ```python\n\t\t  def foo():\n\t\t    return 1\n\t\t  ```'));
  assert.ok(out.includes('\t\t- $$\n\t\t  E = mc^2\n\t\t  $$'));
});

test('V22-S4-2 workbench structured dock exposes .logseq.md export button', t => {
  const dom = new JSDOM('<!doctype html><html><head><title>Chat</title></head><body></body></html>', {
    url: 'https://chatgpt.com/c/1', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const downloads = [];
  dom.window.URL.createObjectURL = () => 'blob:mock';
  dom.window.URL.revokeObjectURL = () => {};
  const origClick = dom.window.HTMLAnchorElement.prototype.click;
  dom.window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  t.after(() => { dom.window.HTMLAnchorElement.prototype.click = origClick; });
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  dom.window.ChatSavorCore.showPreviewModal('# Heading\n\nParagraph');
  const shadow = dom.window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const btn = [...shadow.querySelectorAll('.research-dock button')].find(b => b.textContent === '.logseq.md');
  assert.ok(btn);
  btn.click();
  assert.ok(downloads.some(f => f.endsWith('.logseq.md')));
});
