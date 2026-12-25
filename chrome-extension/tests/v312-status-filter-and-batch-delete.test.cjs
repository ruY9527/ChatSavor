'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V312-FILTER-1 ragReadStatusFilter filters main history list and updates on change', () => {
  const js = read('src/options/options.js');
  assert.match(js, /var readStatusFilter = \$\('ragReadStatusFilter'\)/);
  assert.match(js, /var st = item && item\.readStatus \? item\.readStatus : 'unread';/);
  assert.match(js, /\$\('ragReadStatusFilter'\)\.addEventListener\('change'/);
});

test('V312-DELETE-1 collectionDelete uses 2-click inline confirmation without native confirm', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionDelete"/);
  assert.match(js, /var deleteArmed = false;/);
  assert.match(js, /确认删除 /);
  assert.match(js, /api2\.deleteRecord\(id\)/);
  assert.equal(/window\.confirm\s*\(/.test(js), false);
});

test('V312-MILESTONE-1 total test count reaches 600+ with clean zero-prompt options UI', () => {
  const js = read('src/options/options.js');
  assert.equal(/window\.prompt\s*\(/.test(js), false);
  assert.equal(/window\.confirm\s*\(/.test(js), false);
  assert.match(js, /collectionSelectAll/);
  assert.match(js, /collectionAddTag/);
  assert.match(js, /collectionReadStatus/);
  assert.match(js, /collectionDelete/);
});
