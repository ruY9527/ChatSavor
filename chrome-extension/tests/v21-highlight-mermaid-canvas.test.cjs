const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function loadPage(t, html = '', url = 'https://chatgpt.com/c/1') {
  const dom = new JSDOM(`<!doctype html><html><head><title>Chat</title></head><body>${html}</body></html>`, {
    url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js' || script.includes('/platforms/')) continue;
    dom.window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  return dom;
}

test('V21-P3-1 offline syntax highlighter tokenizes JS/Python/SQL/JSON/Diff and escapes XSS', t => {
  const dom = loadPage(t);
  const hl = dom.window.ChatSavorHighlight;
  assert.ok(hl);

  const jsOut = hl.highlightCode('const x = "<script>alert(1)</script>"; // note', 'javascript');
  assert.ok(jsOut.includes('<span class="cs-hl-keyword">const</span>'));
  assert.ok(jsOut.includes('<span class="cs-hl-comment">// note</span>'));
  assert.ok(!jsOut.includes('<script>alert'), 'raw script tag must be escaped');
  assert.ok(jsOut.includes('&lt;script&gt;'));

  const pyOut = hl.highlightCode('def fib(n):\n  return n + 1', 'python');
  assert.ok(pyOut.includes('<span class="cs-hl-keyword">def</span>'));
  assert.ok(pyOut.includes('<span class="cs-hl-fn">fib</span>'));

  const jsonOut = hl.highlightCode('{"ok": true, "count": 42}', 'json');
  assert.ok(jsonOut.includes('<span class="cs-hl-attr">&quot;ok&quot;</span>'));
  assert.ok(jsonOut.includes('<span class="cs-hl-keyword">true</span>'));
  assert.ok(jsonOut.includes('<span class="cs-hl-number">42</span>'));

  const diffOut = hl.highlightCode('+added\n-removed\n@@ -1,1 +1,1 @@', 'diff');
  assert.ok(diffOut.includes('cs-hl-add'));
  assert.ok(diffOut.includes('cs-hl-del'));
  assert.ok(diffOut.includes('cs-hl-meta'));
});

test('V21-P3-2 ChatSavorMarkdown.render highlights fenced code blocks without altering plain text', t => {
  const dom = loadPage(t);
  const html = dom.window.ChatSavorMarkdown.render('```js\nconst a = 1;\n```');
  assert.ok(html.includes('cs-hl-keyword'));
  const div = dom.window.document.createElement('div');
  div.innerHTML = html;
  assert.equal(div.querySelector('pre code').textContent.trim(), 'const a = 1;');
});

test('V21-P3-3 Mermaid source attribute extracts as mermaid fence and rendered SVG is preserved as data URI', t => {
  const dom = loadPage(t, `
    <div id="a"><div class="mermaid" data-mermaid-source="graph TD; A-->B;"><svg><g></g></svg></div></div>
    <div id="b"><div class="mermaid"><svg id="mermaid-1" viewBox="0 0 100 50"><rect width="100" height="50"/></svg></div></div>
  `);
  const mdA = dom.window.ChatSavorMarkdown.extract(dom.window.document.getElementById('a'));
  assert.ok(mdA.markdown.includes('```mermaid'));
  assert.ok(mdA.markdown.includes('graph TD; A-->B;'));

  const mdB = dom.window.ChatSavorMarkdown.extract(dom.window.document.getElementById('b'));
  assert.ok(mdB.markdown.includes('data:image/svg+xml'));
});

test('V21-P3-4 Claude side-panel Artifact appends to reply without duplicating main prose', t => {
  const dom = loadPage(t, `
    <main>
      <div class="font-claude-message"><p>Here is your component.</p></div>
      <aside data-testid="artifact-panel"><h4>Button.tsx</h4><pre><code class="language-tsx">export const Btn = () => null;</code></pre></aside>
    </main>
  `, 'https://claude.ai/chat/1');
  dom.window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/claude.js'), 'utf8'));
  const res = dom.window.ChatSavorBridge.handle('LATEST');
  assert.equal(res.ok, true);
  const shadow = dom.window.document.querySelector('.ai-saver-modal-host').shadowRoot;
  const raw = shadow.querySelector('.raw-md').value;
  assert.ok(raw.includes('Here is your component.'));
  assert.ok(raw.includes('### Artifact'));
  assert.ok(raw.includes('export const Btn = () => null;'));
});
