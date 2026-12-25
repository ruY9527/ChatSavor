'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadLib(rel, globalName) {
  const sandbox = { console, URL };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read(rel), sandbox, { filename: rel });
  return sandbox[globalName];
}

test('V310-UI-1 options collection bar wires Anki, RIS, and batch readStatus controls', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  ['collectionAnki', 'collectionRis', 'collectionReadStatus'].forEach((id) => {
    assert.match(html, new RegExp(`id="${id}"`));
    assert.match(js, new RegExp(id));
  });
  assert.match(js, /readStatus: status/);
  assert.match(js, /ChatSavor_文献合集_/);
});

test('V310-ANKI-1 builds merged Anki TSV deck from multiple records', () => {
  const anki = loadLib('src/lib/anki-builder.js', 'ChatSavorAnki');
  const deck = anki.buildFromQaPairs([
    { question: '什么是幂等性？', answer: '多次执行结果相同。', platform: 'ChatGPT', tags: ['backend'] },
    { question: 'Redis 锁如何续期？', answer: 'Watchdog 定时延长 TTL。', platform: 'DeepSeek', tags: ['redis'] }
  ], { mode: 'basic', basename: 'ChatSavor_合集_2026-12-25' });
  assert.equal(deck.count, 2);
  assert.match(deck.tsv, /^#separator:tab/m);
  assert.match(deck.tsv, /什么是幂等性/);
  assert.match(deck.tsv, /Watchdog/);
});

test('V310-RIS-1 deduplicates citation URLs across combined records', () => {
  const scholar = loadLib('src/lib/scholar-tools.js', 'ChatSavorScholar');
  const combined = [
    '笔记 A 参考 [Paper 1](https://arxiv.org/abs/1706.03762) 与 [Doc](https://example.com/a/).',
    '笔记 B 再次引用 [Paper 1 dup](https://arxiv.org/abs/1706.03762#top).'
  ].join('\n\n');
  const cites = scholar.extractCitationsFromText(combined);
  assert.equal(cites.length, 2);
  const ris = scholar.exportRis(cites);
  assert.equal((ris.match(/^TY  - ELEC$/gm) || []).length, 2);
});
