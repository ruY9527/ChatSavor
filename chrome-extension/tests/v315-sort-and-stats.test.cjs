'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V315-SORT-1 options renders historySort control with newest/oldest/longest/title modes', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="historySort"/);
  ['newest', 'oldest', 'longest', 'title'].forEach((mode) => {
    assert.match(html, new RegExp(`value="${mode}"`));
  });
  assert.match(js, /var sortMode = \$\('historySort'\)/);
  assert.match(js, /\$\('historySort'\)\.addEventListener\('change'/);
});

test('V315-STATS-1 updateCollectionBar computes selected character count and reading time', () => {
  const js = read('src/options/options.js');
  assert.match(js, /var totalChars = pickedNow\.reduce/);
  assert.match(js, /Math\.round\(totalChars \/ 400\)/);
  assert.match(js, /分钟/);
});

test('V315-CLEAN-1 options page keeps zero native dialogs after sort and stats changes', () => {
  const js = read('src/options/options.js');
  assert.equal(/window\.(prompt|confirm|alert)\s*\(/.test(js), false);
});
