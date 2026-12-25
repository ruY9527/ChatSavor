'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V314-CSV-1 options collection bar wires RFC 4180 CSV export with UTF-8 BOM', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionCsv"/);
  assert.match(js, /if \(kind === 'csv'\)/);
  assert.match(js, /\\uFEFF/);
  assert.match(js, /text\/csv;charset=utf-8/);
  assert.match(js, /ChatSavor_清单_/);
});

test('V314-INVERT-1 options collection bar wires invert-selection button', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionInvert"/);
  assert.match(js, /\$\('collectionInvert'\)/);
  assert.match(js, /已反选当前筛选结果/);
});

test('V314-ZERO-NATIVE-1 options collection bar stays free of native browser dialogs', () => {
  const js = read('src/options/options.js');
  assert.equal(/window\.(prompt|confirm|alert)\s*\(/.test(js), false);
});
