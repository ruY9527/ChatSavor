'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.9.1 contract: every file in lazy-loader whitelist is allowed by background CHATSAVOR_INJECT_MODULES', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/lazy-loader.js'));
  const lazyFiles = dom.window.ChatSavorLazyLoader.getAllowedFiles();
  const bg = read('src/background.js');
  const allowedMatch = /if\s*\(message\.type === 'CHATSAVOR_INJECT_MODULES'\)\s*\{[\s\S]*?var allowed = \{([\s\S]*?)\};/.exec(bg);
  assert.ok(allowedMatch, 'background.js must define CHATSAVOR_INJECT_MODULES allowed map');
  const allowedBlock = allowedMatch[1];
  for (const file of lazyFiles) {
    assert.ok(allowedBlock.includes(`'${file}': true`), `background.js allowed map missing lazy-loader file: ${file}`);
  }
  dom.window.close();
});

test('v4.9.1 contract: options.js never writes raw prefs object and uses JSON string for customRules', () => {
  const opts = read('src/options/options.js');
  assert.ok(!/chrome\.storage\.local\.set\(\{\s*prefs:\s*prefs\s*\}/.test(opts), 'options.js must serialize prefs via save("prefs", prefs)');
  assert.ok(!/chrome\.storage\.local\.set\(\{\s*customRules:\s*next\s*\}/.test(opts), 'options.js must serialize customRules with JSON.stringify');
  assert.match(opts, /JSON\.stringify\(next\)/);
  assert.match(read('src/content/content.js'), /Array\.isArray\(rawRules\)/);
});

test('v4.9.1 contract: prefs-store defaults include localAi, autoRules, and redactionPolicyRules', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://chatgpt.com/c/v491-prefs',
    runScripts: 'outside-only'
  });
  dom.window.eval(read('src/content/prefs-store.js'));
  const store = dom.window.ChatSavorPrefs;
  assert.ok('localAi' in store.DEFAULTS, 'DEFAULTS missing localAi');
  assert.ok('autoRules' in store.DEFAULTS, 'DEFAULTS missing autoRules');
  assert.ok('redactionPolicyRules' in store.DEFAULTS, 'DEFAULTS missing redactionPolicyRules');
  store.apply({
    localAi: { enabled: true, baseUrl: 'http://127.0.0.1:11434' },
    autoRules: [{ name: 'r1' }],
    redactionPolicyRules: [{ pattern: 'SECRET' }]
  });
  assert.equal(store.raw.localAi.enabled, true);
  assert.equal(store.raw.autoRules.length, 1);
  assert.equal(store.raw.redactionPolicyRules.length, 1);
  dom.window.close();
});

test('v4.9.1 contract: sidepanel.js calls ChatSavorHistoryDB.addRecord (never nonexistent .add)', () => {
  const sp = read('src/sidepanel/sidepanel.js');
  assert.ok(!/ChatSavorHistoryDB\.add\(/.test(sp), 'sidepanel.js must not call nonexistent ChatSavorHistoryDB.add()');
  assert.match(sp, /db\.addRecord\(/);
  assert.match(sp, /sp-kb-batch-handoff-row/);
});

test('v4.9.1 contract: pruneOldHistory reads via fetchRecords and deletes via IndexedDB when available', () => {
  const opts = read('src/options/options.js');
  const fnMatch = /function pruneOldHistory\(\)\s*\{[\s\S]*?\n  \}/.exec(opts);
  assert.ok(fnMatch, 'pruneOldHistory must exist');
  assert.match(fnMatch[0], /fetchRecords\(\{\}/, 'pruneOldHistory must read from fetchRecords (IndexedDB-first)');
  assert.match(fnMatch[0], /dbApi\.deleteRecord\(/, 'pruneOldHistory must delete records from IndexedDB');
  assert.match(fnMatch[0], /pruneStatusHint/, 'pruneOldHistory must update local inline status hint');
  assert.match(read('src/options/options.html'), /id="pruneStatusHint"/);
});

test('v4.9.1 contract: options.js handles blocked preview popup and sanitizes knowledge graph SVG', () => {
  const opts = read('src/options/options.js') + '\n' + read('src/options/options-graph.js');
  assert.match(opts, /浏览器拦截了二次预览窗口/);
  assert.match(opts, /replace\(\/<script\\b/);
});

test('v4.9.1: version aligned and docs changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:9|[1-9]\d)|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v4\.9\.1"/);
});
