const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');

function loadSearch(t) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chrome-extension.local/options.html', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  dom.window.eval(fs.readFileSync(path.join(root, 'src/lib/local-search.js'), 'utf8'));
  return dom.window.ChatSavorLocalSearch;
}

test('V22-S1-1 inverted index supports CJK bigram + English stemming + codeLang/contentType facets', t => {
  const ls = loadSearch(t);
  const records = [
    { id: '1', title: 'Transformer 注意力机制', platform: 'ChatGPT', tags: ['ml'], markdown: '自注意力公式 $E=mc^2$\n```python\ndef attn(): pass\n```' },
    { id: '2', title: 'Rust Ownership Guide', platform: 'Claude', tags: ['rust'], markdown: 'Borrowing rules\n```rust\nfn main() {}\n```' },
    { id: '3', title: 'Architecture Diagram', platform: 'Gemini', tags: ['arch'], markdown: '![arch](https://example.com/a.png)' },
  ];
  const idx = ls.buildIndex(records);
  assert.deepEqual([...idx.allCodeLangs()], ['python', 'rust']);

  const r1 = idx.search('注意力');
  assert.equal(r1.length, 1);
  assert.equal(r1[0].record.id, '1');

  const r2 = idx.search('borrow', { codeLang: 'rust' });
  assert.equal(r2.length, 1);
  assert.equal(r2[0].record.id, '2');

  const rMath = idx.search('', { contentType: 'math' });
  assert.equal(rMath.length, 1);
  assert.equal(rMath[0].record.id, '1');

  const rImg = idx.search('', { contentType: 'image' });
  assert.equal(rImg.length, 1);
  assert.equal(rImg[0].record.id, '3');
});

test('V22-S1-2 generateObsidianMoc produces valid frontmatter and [[wikilinks]] grouped by platform or tag', t => {
  const ls = loadSearch(t);
  const moc = ls.generateObsidianMoc([
    { id: '1', title: 'Note [A]', platform: 'ChatGPT', time: '2026-12-09 10:00', tags: ['ai'], sourceUrl: 'https://chatgpt.com/c/1' },
    { id: '2', title: 'Note B', platform: 'Claude', time: '2026-12-09 11:00', tags: ['rust'] },
  ], { title: 'My Research MOC' });
  assert.ok(moc.includes('type: moc'));
  assert.ok(moc.includes('# My Research MOC'));
  assert.ok(moc.includes('[[Note A]]'));
  assert.ok(moc.includes('[[Note B]]'));
  assert.ok(moc.includes('## ChatGPT (1)'));
  assert.ok(moc.includes('## Claude (1)'));
});

test('V22-S1-3 findDuplicates and diffSnapshots identify duplicate snapshots and line changes', t => {
  const ls = loadSearch(t);
  const recs = [
    { id: 'new1', sourceUrl: 'https://chatgpt.com/c/1?x=2', markdown: '# Hello\n\nLine 1\nLine 2' },
    { id: 'dup1', sourceUrl: 'https://chatgpt.com/c/1', markdown: '# Hello\n\nLine 1\nLine 2' },
    { id: 'old1', sourceUrl: 'https://chatgpt.com/c/1', markdown: '# Hello\n\nLine 1' },
  ];
  const byContent = ls.findDuplicates(recs, 'content');
  assert.deepEqual([...byContent.duplicateIds], ['dup1']);
  const byUrl = ls.findDuplicates(recs, 'url');
  assert.deepEqual([...byUrl.duplicateIds], ['dup1', 'old1']);

  const diff = ls.diffSnapshots('# Hello\nLine 1\nRemoved', '# Hello\nLine 1\nAdded');
  assert.equal(diff.addedCount, 1);
  assert.equal(diff.removedCount, 1);
  assert.deepEqual([...diff.added], ['Added']);
  assert.deepEqual([...diff.removed], ['Removed']);
});

test('V22-S1-4 options KB wires faceted filter, MOC export and duplicate cleanup', async t => {
  const html = fs.readFileSync(path.join(root, 'src/options/options.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'https://chrome-extension.local/options.html#kb', runScripts: 'outside-only', virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const store = {
    history: JSON.stringify([
      { id: 'a1', title: 'Py Note', platform: 'ChatGPT', time: '2026-12-09 10:00', markdown: '```python\nprint(1)\n```', tags: [] },
      { id: 'a2', title: 'Py Note Dup', platform: 'ChatGPT', time: '2026-12-09 09:00', markdown: '```python\nprint(1)\n```', tags: [] },
      { id: 'b1', title: 'Math Note', platform: 'Claude', time: '2026-12-09 08:00', markdown: 'Formula $$a^2+b^2=c^2$$', tags: [] },
    ]),
  };
  const downloads = [];
  dom.window.URL.createObjectURL = () => 'blob:mock';
  dom.window.URL.revokeObjectURL = () => {};
  const origClick = dom.window.HTMLAnchorElement.prototype.click;
  dom.window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  t.after(() => { dom.window.HTMLAnchorElement.prototype.click = origClick; });
  dom.window.chrome = {
    storage: { local: { get(k, cb) { cb({ [k]: store[k] }); }, set(obj, cb) { Object.assign(store, obj); if (cb) cb(); } } },
  };
  for (const s of ['src/lib/local-search.js', 'src/options/options.js']) {
    dom.window.eval(fs.readFileSync(path.join(root, s), 'utf8'));
  }
  const doc = dom.window.document;
  // Filter by contentType = math
  doc.getElementById('historyContentType').value = 'math';
  doc.getElementById('historyContentType').dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.querySelectorAll('.history-item').length, 1);

  // Select and export MOC
  doc.querySelector('.history-check').click();
  doc.getElementById('collectionMoc').click();
  assert.ok(downloads.some(f => /ChatSavor_MOC_.*\.md$/.test(f)));

  // Dedupe removes exact duplicate a2
  doc.getElementById('historyContentType').value = '';
  doc.getElementById('dedupeHistory').click();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(JSON.parse(store.history).length, 2);
});
