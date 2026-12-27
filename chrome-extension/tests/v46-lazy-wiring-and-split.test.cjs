'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.6.0: version aligned >= 4.6.0, plan indexed, and E2E workflow present', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:[6-9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v4.6.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.6.0_规划.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan/archive/README.md'), 'utf8'), /v4\.6\.0/);
  assert.ok(fs.existsSync(path.join(repoRoot, '.github/workflows/e2e.yml')));
  const syncScript = read('scripts/sync-version.cjs');
  assert.match(syncScript, /plan\/README\.md/);
});

test('v4.6.0: core.js and multi-qa-picker.js wire lazy-loading closures for moved modules', () => {
  const core = read('src/content/core.js');
  assert.match(core, /ensureLazyGlobal\('scholar',\s*'ChatSavorScholar'/);
  assert.match(core, /ensureLazyGlobal\('local-ai',\s*'ChatSavorLocalAI'/);
  assert.match(core, /ensureLazyGlobal\('knowledge-graph',\s*'ChatSavorKnowledgeGraph'/);
  const picker = read('src/content/multi-qa-picker.js');
  assert.match(picker, /ensureLoaded\('dev-hub'\)/);
});

test('v4.6.0: handoff-builder promotes grok, yuanbao, and chatglm to verified (11 total)', () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/handoff-builder.js'));
  const hb = dom.window.ChatSavorHandoff;
  const verified = ['gemini', 'doubao', 'tongyi', 'qwen', 'chatgpt', 'claude', 'deepseek', 'kimi', 'grok', 'yuanbao', 'chatglm'];
  for (const id of verified) {
    assert.equal(hb.getFileUploadSupport(id).level, 'verified', `${id} should be verified`);
  }
  assert.equal(hb.getFileUploadSupport('perplexity').level, 'fallback');
  dom.window.close();
});

test('v4.6.0: modal-tabs and modal-thread split modules load before core.js and work independently', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const js = manifest.content_scripts[0].js;
  const tabsIdx = js.indexOf('src/content/modal-tabs.js');
  const threadIdx = js.indexOf('src/content/modal-thread.js');
  const coreIdx = js.indexOf('src/content/core.js');
  assert.ok(tabsIdx > -1 && tabsIdx < coreIdx, 'modal-tabs.js must load before core.js');
  assert.ok(threadIdx > -1 && threadIdx < coreIdx, 'modal-thread.js must load before core.js');

  const dom = new JSDOM('<!doctype html><html><body><section id="tp" hidden></section></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/content/modal-tabs.js'));
  dom.window.eval(read('src/content/modal-thread.js'));
  assert.equal(dom.window.ChatSavorModalTabs.formatFormulaLatex({ display: false, latex: 'x^2' }), '$x^2$');
  assert.equal(dom.window.ChatSavorModalTabs.buildFormulaSummaryLabel(5, 2), '共 5 条（块级 2 · 行内 3）');

  const tp = dom.window.document.getElementById('tp');
  dom.window.ChatSavorModalThread.renderThreadPreview(tp, [
    { text: 'First tweet', weight: 12 },
    { text: 'Second tweet', weight: 295 }
  ], {
    makeBtn: (label, cls, cb) => {
      const b = dom.window.document.createElement('button');
      b.className = cls; b.textContent = label;
      b.addEventListener('click', cb);
      return b;
    },
    copyPlainText: () => Promise.resolve()
  });
  assert.equal(tp.hidden, false);
  assert.equal(tp.querySelectorAll('.cs-thread-item').length, 2);
  assert.equal(tp.querySelectorAll('.cs-thread-item.is-overweight').length, 1);
  dom.window.close();
});

test('v4.6.0: options-history-ui and options-eco-ai split modules load before options.js and work independently', () => {
  const optsHtml = read('src/options/options.html');
  const histIdx = optsHtml.indexOf('options-history-ui.js');
  const ecoIdx = optsHtml.indexOf('options-eco-ai.js');
  const mainIdx = optsHtml.indexOf('options.js');
  assert.ok(histIdx > -1 && histIdx < mainIdx, 'options-history-ui.js must load before options.js');
  assert.ok(ecoIdx > -1 && ecoIdx < mainIdx, 'options-eco-ai.js must load before options.js');

  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-history-ui.js'));
  dom.window.eval(read('src/options/options-eco-ai.js'));
  const hui = dom.window.ChatSavorOptionsHistoryUI;
  const eai = dom.window.ChatSavorOptionsEcoAI;

  const sorted = hui.sortHistoryItems([
    { id: 'a', timestamp: 100, markdown: 'short' },
    { id: 'b', timestamp: 200, markdown: 'much longer content' }
  ], 'chars-desc');
  assert.equal(sorted[0].id, 'b');

  const stats = hui.summarizeSelectedStats(sorted, { b: true });
  assert.equal(stats.count, 1);
  assert.equal(stats.readMinutes, 1);

  assert.equal(eai.isSafeLoopbackUrl('http://127.0.0.1:11434'), true);
  assert.equal(eai.isSafeLoopbackUrl('http://localhost:1234/v1'), true);
  assert.equal(eai.isSafeLoopbackUrl('https://evil.example.com/api'), false);

  const ruleSum = eai.summarizeEcoPackRules({ autoRules: [{}], customPresets: [{}, {}] });
  assert.equal(ruleSum.total, 3);
  dom.window.close();
});
