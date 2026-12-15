const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');

function loadScripts(win, relPaths) {
  relPaths.forEach(p => win.eval(fs.readFileSync(path.join(root, p), 'utf8')));
}

test('AUDIT-01 syntax-highlight escapes stray HTML/CSS injection in XML tags', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/syntax-highlight.js']);
  const out = dom.window.ChatSavorHighlight.highlightCode('<a <style >}body{display:none}</style>', 'xml');
  assert.ok(!out.includes('<style'), 'must not emit raw <style tag');
  assert.ok(out.includes('&lt;style'), 'must escape stray < inside tag attributes');
});

test('AUDIT-02 redactor masks 1-2 char custom words and protects earlier placeholders', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/redactor.js']);
  const r1 = dom.window.ChatSavorRedactor.redact('联系张三和李', { mode: 'mask', customWords: ['张三', '李'] });
  assert.ok(!r1.text.includes('张三'), '2-char custom word must be masked');
  assert.equal(r1.text, '联系张*和*');
  const r2 = dom.window.ChatSavorRedactor.redact('key=sk-1234567890abcdefghijklmnop and KEY', {
    mode: 'placeholder', customWords: ['KEY'],
  });
  assert.ok(r2.text.includes('[REDACTED_KEY]'), 'earlier placeholder must not be corrupted');
  assert.ok(!r2.text.includes('[REDACTED_[REDACTED_CUSTOM]]'));
});

test('AUDIT-03 Perplexity, Claude, AI Studio subdomain matching & manifest wildcards', t => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.ok(manifest.host_permissions.includes('https://*.perplexity.ai/*'));
  assert.ok(manifest.content_scripts[0].matches.includes('https://*.perplexity.ai/*'));

  for (const [host, script, id] of [
    ['www.perplexity.ai', 'src/content/platforms/perplexity.js', 'perplexity'],
    ['app.claude.ai', 'src/content/platforms/claude.js', 'claude'],
    ['sub.aistudio.google.com', 'src/content/platforms/aistudio.js', 'aistudio'],
  ]) {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
      url: `https://${host}/`, runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
    });
    t.after(() => dom.window.close());
    loadScripts(dom.window, ['src/content/dom.js', 'src/content/bridge.js', 'src/content/platform-base.js', script]);
    assert.ok(dom.window.ChatSavorAdapters[id], `${id} adapter should register on ${host}`);
  }
});

test('AUDIT-04 notebooklm.google.com does not mount competing generic adapter', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://notebooklm.google.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, [
    'src/content/dom.js', 'src/content/bridge.js', 'src/content/platform-base.js',
    'src/content/content.js', 'src/content/platforms/notebooklm.js',
  ]);
  assert.equal(dom.window.ChatSavorAdapters.generic, undefined);
  assert.ok(dom.window.ChatSavorAdapters.notebooklm);
});

test('AUDIT-05 docx-builder handles single-line \\[...\\], inline \\(f(x)\\), and strips illegal XML chars', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/katex.js', 'src/lib/omml.js', 'src/lib/docx-builder.js']);
  const md = '\\[ x^2 + 1 \\]\nNext paragraph with \\(f(x) = x\\) and ctrl\x01char';
  const xml = dom.window.ChatSavorDocx.markdownToDocumentXml(md);
  assert.ok(xml.includes('Next paragraph'), 'must not swallow the line after single-line \\[...\\]');
  assert.ok(xml.includes('<m:oMath'), 'must convert both display and inline math to OMML');
  assert.ok(!xml.includes('\x01'), 'must strip illegal XML 1.0 control characters');
  assert.equal(dom.window.ChatSavorDocx.needsAsyncMedia('![pic](data:image/png;base64,AAAA)'), true);
});

test('AUDIT-06 omml.js emits <m:bar> for overline and preserves spaces in <m:t>', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/katex.js', 'src/lib/omml.js']);
  const barXml = dom.window.ChatSavorOmml.latexToOmml('\\overline{x+y}', false);
  assert.ok(barXml && barXml.includes('<m:bar>'), 'overline must emit <m:bar> rather than <m:acc>');
  const spaceXml = dom.window.ChatSavorOmml.latexToOmml('a \\quad b', false);
  assert.ok(spaceXml && spaceXml.includes('xml:space="preserve"'), '<m:t> must include xml:space="preserve"');
});

test('AUDIT-07 latex-builder fixes lstlisting language syntax, ulem, and tight list inline formatting', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/marked.js', 'src/content/markdown.js', 'src/lib/latex-builder.js']);
  const tex = dom.window.ChatSavorLatex.build('- **bold** and ~~del~~\n\n```python\nprint(1)\n```\n', { title: 'Test' });
  assert.ok(tex.includes('\\usepackage[normalem]{ulem}'));
  assert.ok(tex.includes('\\begin{lstlisting}[language=Python]'));
  assert.ok(tex.includes('\\textbf{bold}'));
  assert.ok(tex.includes('\\sout{del}'));
});

test('AUDIT-08 logseq-builder does not crash on empty heading lines', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/logseq-builder.js']);
  const out = dom.window.ChatSavorLogseq.toLogseqOutline('# \n## \nHello world');
  assert.ok(out.includes('- Hello world'));
});

test('AUDIT-09 metadata.js reads filenameTemplate, frontmatterStyle, customFrontmatterTemplate from ChatSavorPrefs', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.ChatSavorPrefs = {
    get() {
      return {
        filenameTemplate: '{{year}}/{{title}}',
        frontmatterStyle: 'custom',
        customFrontmatterTemplate: '---\ncustom_title: "{{title}}"\n---',
        customTags: 'alpha,beta',
      };
    },
  };
  loadScripts(dom.window, ['src/lib/template-engine.js', 'src/content/metadata.js']);
  const meta = { title: 'Hello "World"', platform: 'ChatGPT', platformId: 'chatgpt', date: '2026-12-15' };
  const fn = dom.window.ChatSavorMeta.buildFilename(meta, 'md');
  assert.match(fn, /^2026\/Hello-World\.md$/);
  const fm = dom.window.ChatSavorMeta.withFrontmatter('Body', meta, true);
  assert.ok(fm.includes('custom_title: "Hello \\"World\\""'));
});

test('AUDIT-10 fs-vault writeBundleToDirectory supports nested / subdirectories in mdFilename', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chrome-extension.local/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  loadScripts(dom.window, ['src/lib/fs-vault.js']);
  const files = {};
  function makeDir(prefix) {
    return {
      async getDirectoryHandle(name) { return makeDir(prefix ? `${prefix}/${name}` : name); },
      async getFileHandle(name) {
        if (name.includes('/')) throw new TypeError('Name is not allowed');
        const full = prefix ? `${prefix}/${name}` : name;
        return {
          async createWritable() {
            return {
              async write(data) { files[full] = data; },
              async close() {},
            };
          },
        };
      },
    };
  }
  const res = await dom.window.ChatSavorFsVault.writeBundleToDirectory(makeDir(''), 'Notes', '2026/12/my-note.md', '# Hi', [], 'my-note.md');
  assert.equal(res.filename, 'my-note.md');
  assert.equal(files['Notes/2026/12/my-note.md'], '# Hi');
  dom.window.close();
});

test('AUDIT-11 local-search handles Object.prototype tokens and single CJK char search', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chrome-extension.local/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/local-search.js']);
  const idx = dom.window.ChatSavorLocalSearch.buildIndex([
    { id: '1', title: 'JS constructor guide', markdown: 'How constructor works', platform: 'ChatGPT' },
    { id: '2', title: '红黑树与二叉树', markdown: '平衡树结构', platform: 'Claude' },
  ]);
  const r1 = idx.search('constructor');
  assert.equal(r1.length, 1);
  assert.equal(r1[0].record.id, '1');
  const r2 = idx.search('树');
  assert.equal(r2.length, 1);
  assert.equal(r2[0].record.id, '2');
});

test('AUDIT-12 popup reads vaultProfilesMeta array and applies i18n even without prefs.lang', t => {
  const html = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/src/popup/popup.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  let i18nApplied = false;
  dom.window.ChatSavorI18n = {
    setLang() {},
    applyToDocument() { i18nApplied = true; },
  };
  dom.window.chrome = {
    runtime: {
      getManifest() { return { version: '2.2.0', content_scripts: [{ matches: [], js: [] }] }; },
      sendMessage() {},
    },
    tabs: { query(_q, cb) { cb([]); } },
    storage: {
      local: {
        get(_keys, cb) {
          cb({
            prefs: JSON.stringify({ activeVaultProfile: 'v2' }),
            vaultProfilesMeta: [{ id: 'v2', name: 'WorkVault' }],
          });
        },
      },
    },
  };
  loadScripts(dom.window, ['src/connection.js', 'src/popup/controller.js']);
  assert.equal(i18nApplied, true);
  const badges = dom.window.document.getElementById('quick-badges').textContent;
  assert.ok(badges.includes('库：WorkVault'));
});

test('AUDIT-13 export-runner does not produce double .pdf.pdf filename', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  let sentPayload = null;
  dom.window.chrome = {
    runtime: {
      sendMessage(msg) { sentPayload = msg.payload; return Promise.resolve({ ok: true }); },
    },
  };
  loadScripts(dom.window, ['src/content/export-runner.js']);
  dom.window.ChatSavorExportRunner.downloadPdf('hello', { text: 'hello', filename: '2026-12-15_AI_hello.pdf', meta: { title: 'hello' } });
  assert.equal(sentPayload.filename, '2026-12-15_AI_hello.pdf');
});

test('AUDIT-14 assets-packager rewrites longest URLs first without prefix corruption', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  const b64 = Buffer.from([137, 80, 78, 71]).toString('base64');
  dom.window.chrome = {
    runtime: {
      sendMessage(_msg, cb) { cb({ ok: true, base64: b64, contentType: 'image/png' }); },
    },
  };
  loadScripts(dom.window, ['src/lib/zip.js', 'src/content/assets-packager.js']);
  const md = '![a](https://cdn.example/img.png) ![b](https://cdn.example/img.png?w=800)';
  const res = await dom.window.ChatSavorAssets.collectAndFetchAssets(md);
  assert.equal(res.assets.length, 2);
  assert.equal(res.markdown, '![a](./assets/fig_01.png) ![b](./assets/fig_02.png)');
  dom.window.close();
});

test('AUDIT-15 zip.packBytes tolerates null input without throwing', t => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  loadScripts(dom.window, ['src/lib/zip.js']);
  const bytes = dom.window.ChatSavorZip.packBytes(null);
  assert.ok(bytes instanceof dom.window.Uint8Array);
  assert.equal(bytes.length, 22);
});
