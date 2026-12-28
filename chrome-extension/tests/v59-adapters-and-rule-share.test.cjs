'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v5.9.0: version aligned and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:5\.(?:9|\d{2,})|[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.match(fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8'), /"version":\s*"v5\.9\.0"/);
});

test('v5.9.0: rule-share validates hosts/selectors and supports safe export/import JSON', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/rule-share.js'));
  const rs = dom.window.ChatSavorRuleShare;

  assert.equal(rs.isSafeSelector('.assistant-msg'), true);
  assert.equal(rs.isSafeSelector('<script>alert(1)</script>'), false);
  assert.equal(rs.isSafeSelector('div[onclick="javascript:x"]'), false);

  const json = rs.exportRulesJson([
    { hostPattern: 'chat.example.com', responseSelector: '.answer', userSelector: '.user' },
    { hostPattern: 'bad host', responseSelector: '.answer' }
  ]);
  const parsed = JSON.parse(json);
  assert.equal(parsed.schema, 'chatsavor-rule/v1');
  assert.equal(parsed.count, 1);

  const imp = rs.importRulesJson(json, []);
  assert.equal(imp.ok, true);
  assert.equal(imp.added, 1);
  assert.equal(imp.rejected, 0);
  dom.window.close();
});

test('v5.9.0: sidepanel-unified and modal-workflow modules load cleanly in order', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  assert.ok(spHtml.indexOf('sidepanel-unified.js') > -1 && spHtml.indexOf('sidepanel-unified.js') < spHtml.indexOf('sidepanel.js'));

  const manifest = JSON.parse(read('manifest.json'));
  const js = manifest.content_scripts[0].js;
  assert.ok(js.indexOf('src/content/modal-workflow.js') > -1 && js.indexOf('src/content/modal-workflow.js') < js.indexOf('src/content/core.js'));

  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/sidepanel/sidepanel-unified.js'));
  dom.window.eval(read('src/content/modal-workflow.js'));

  const chips = dom.window.ChatSavorSidePanelUnified.buildChipSpecs({ total: 5, counts: { history: 2, highlight: 2, basket: 1 } });
  assert.equal(chips.length, 4);
  assert.equal(chips[0].label, '全部 (5)');

  const opts = dom.window.ChatSavorModalWorkflow.buildWorkflowOptions([{ id: 'w1', name: '论文', format: 'tex' }]);
  assert.equal(opts.length, 5);
  assert.match(opts[4].label, /\.tex/);
  dom.window.close();
});

test('v5.9.0: top 10 platform adapters remain present and parseable with valid structure', () => {
  const corePlatforms = ['chatgpt.js', 'claude.js', 'deepseek.js', 'gemini.js', 'kimi.js', 'doubao.js', 'grok.js', 'tongyi.js', 'yuanbao.js', 'chatglm.js'];
  for (const file of corePlatforms) {
    const src = read('src/content/platforms/' + file);
    assert.ok(src.length > 500, `${file} should have substantial adapter implementation`);
    assert.match(src, /register|ChatSavor|createAdapter|selectors|response/i, `${file} should define adapter contract`);
  }
});

test('v5.9.0: Options wires scanDuplicatesBtn and background allows rule-share.js', () => {
  assert.match(read('src/options/options.html'), /id="scanDuplicatesBtn"/);
  assert.match(read('src/options/options.js'), /findDuplicateRecords\(/);
  assert.match(read('src/background.js'), /'src\/lib\/rule-share\.js': true/);
});
