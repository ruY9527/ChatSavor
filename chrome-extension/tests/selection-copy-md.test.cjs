const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('background registers chatsavor-copy-selection-md menu and dispatches SELECTION_COPY_MD', () => {
  const bg = read('src/background.js');
  assert.match(bg, /var SELECTION_COPY_MD_MENU_ID\s*=\s*'chatsavor-copy-selection-md'/);
  assert.match(bg, /title:\s*'复制选中内容为 Markdown'/);
  assert.match(bg, /dispatchCommand\(tabId,\s*'SELECTION_COPY_MD',\s*\{\s*force:\s*true\s*\}\)/);
});

test('bridge SELECTION_COPY_MD preserves KaTeX LaTeX annotation and copies markdown', async () => {
  const dom = new JSDOM(
    '<!doctype html><html><body>' +
    '<div class="katex-display"><span class="katex"><span class="katex-mathml"><math><semantics>' +
    '<mrow><mo>‖</mo><mi>E</mi><mo>‖</mo></mrow>' +
    '<annotation encoding="application/x-tex">\\|E\\|_1 = \\|E_O\\|_1 + \\|E_N\\|_1</annotation>' +
    '</semantics></math></span><span class="katex-html"><span id="inner">||E||_1</span></span></span></div>' +
    '</body></html>',
    { url: 'https://chatgpt.com/c/test', runScripts: 'outside-only' }
  );
  const w = dom.window;
  let copied = '';
  let capturedHtml = '';
  w.ChatSavorCore = {
    extractMarkdown(el) {
      capturedHtml = el.innerHTML;
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      return { markdown: ann ? `$$\n${ann.textContent}\n$$` : el.textContent.trim() };
    }
  };
  w.ChatSavorMarkdown = {
    copyText(text) {
      copied = text;
      return Promise.resolve(true);
    }
  };

  vm.runInContext(read('src/content/bridge.js'), dom.getInternalVMContext());
  const inner = w.document.getElementById('inner');
  const range = w.document.createRange();
  range.selectNodeContents(inner);
  const sel = w.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);

  const res = await w.ChatSavorBridge.handle('SELECTION_COPY_MD');
  assert.equal(res.ok, true);
  assert.equal(res.copied, true);
  assert.ok(capturedHtml.includes('application/x-tex'), 'expected enclosing katex annotation to be preserved');
  assert.equal(copied, '$$\n\\|E\\|_1 = \\|E_O\\|_1 + \\|E_N\\|_1\n$$');
  const toast = w.document.getElementById('chatsavor-selection-toast');
  assert.ok(toast && /Markdown/.test(toast.textContent));
});
