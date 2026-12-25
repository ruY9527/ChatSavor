'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V313-JSONL-1 options collection bar wires JSONL corpus export', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionJsonl"/);
  assert.match(js, /if \(kind === 'jsonl'\)/);
  assert.match(js, /application\/x-ndjson/);
  assert.match(js, /ChatSavor_语料_/);
});

test('V313-TAG-1 options collection bar wires batch remove-tag using inline prompt', () => {
  const html = read('src/options/options.html');
  const js = read('src/options/options.js');
  assert.match(html, /id="collectionRemoveTag"/);
  assert.match(js, /\$\('collectionRemoveTag'\)/);
  assert.match(js, /openInlinePrompt\('从勾选的 '/);
  assert.equal(/window\.prompt\s*\(/.test(js), false);
});

test('V313-ZERO-NATIVE-1 options page remains free of native prompt/confirm dialogs', () => {
  const js = read('src/options/options.js');
  assert.equal(/window\.prompt\s*\(/.test(js), false);
  assert.equal(/window\.confirm\s*\(/.test(js), false);
  assert.equal(/window\.alert\s*\(/.test(js), false);
});
