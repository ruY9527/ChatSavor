'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V311-BADGE-1 options renders clickable per-record readStatus badge and updates progress on load', () => {
  const js = read('src/options/options.js');
  assert.match(js, /history-status-badge/);
  assert.match(js, /var statusOrder = \['unread', 'learning', 'mastered'\]/);
  assert.match(js, /summarizeReadProgress\(rawRecords \|\| \[\]\)/);
});

test('V311-TAG-1 options collection bar wires batch add-tag using inline prompt (no native prompt)', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionAddTag"/);
  assert.match(js, /\$\('collectionAddTag'\)/);
  assert.match(js, /openInlinePrompt\('为勾选的 '/);
  assert.equal(/window\.prompt\s*\(/.test(js), false);
});

test('V311-PROG-1 local-rag summarizeReadProgress computes exact mastery percentage', () => {
  const sandbox = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/local-rag.js'), sandbox, { filename: 'src/lib/local-rag.js' });
  const prog = sandbox.ChatSavorLocalRag.summarizeReadProgress([
    { id: '1', readStatus: 'mastered' },
    { id: '2', readStatus: 'learning' },
    { id: '3', readStatus: 'unread' },
    { id: '4' }
  ]);
  assert.equal(prog.total, 4);
  assert.equal(prog.mastered, 1);
  assert.equal(prog.percent, 25);
});
