'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadScholar() {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/scholar-tools.js'), sandbox, { filename: 'src/lib/scholar-tools.js' });
  return sandbox.ChatSavorScholar;
}

test('V39-REEXPORT-1 options per-record reexport exposes podcast, srt, vtt, anki and ris', () => {
  const js = read('src/options/options.js');
  ['podcast', 'srt', 'vtt', 'anki', 'ris'].forEach((fmt) => {
    assert.match(js, new RegExp(`fmt === '${fmt}'|fmt === 'srt' \\|\\| fmt === 'vtt'`));
    assert.match(js, new RegExp(`\\['${fmt}',`));
  });
  assert.match(js, /buildFromQaPairs\(/);
  assert.match(js, /extractCitationsFromText\(md\)/);
});

test('V39-SELECT-1 options collection bar wires collectionSelectAll button', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionSelectAll"/);
  assert.match(js, /\$\('collectionSelectAll'\)/);
  assert.match(js, /selectedIds\[item\.id\] = true/);
});

test('V39-SCHOLAR-1 extracts markdown citation links and exports valid RIS', () => {
  const scholar = loadScholar();
  const cites = scholar.extractCitationsFromText('参考 [Attention Is All You Need](https://arxiv.org/abs/1706.03762) 和 [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110)。');
  assert.equal(cites.length, 2);
  const ris = scholar.exportRis(cites);
  assert.match(ris, /^TY  -/m);
  assert.match(ris, /^UR  - https:\/\/arxiv\.org\/abs\/1706\.03762$/m);
  assert.match(ris, /^ER  -/m);
});
