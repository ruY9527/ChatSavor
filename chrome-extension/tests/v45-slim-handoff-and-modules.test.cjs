'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v4.5.0: version aligned at >= 4.5.0 and plan indexed', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:4\.(?:[5-9]|\d{2,})|[5-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  const planReadme = fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8') + fs.readFileSync(path.join(repoRoot, 'plan/archive/README.md'), 'utf8');
  assert.match(planReadme, /v4\.5\.0/);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v4.5.0_规划.md')) || fs.existsSync(path.join(repoRoot, 'plan/archive/2026-12-27_v4.5.0_规划.md')));
});

test('v4.5.0: manifest slims 9 low-frequency modules into lazy-loader whitelist', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const injected = manifest.content_scripts[0].js;
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/lib/lazy-loader.js'));
  const allowed = dom.window.ChatSavorLazyLoader.getAllowedFiles();
  const moved = [
    'src/lib/eco-pack.js',
    'src/lib/local-rag.js',
    'src/lib/platform-health.js',
    'src/lib/knowledge-graph.js',
    'src/lib/local-ai.js',
    'src/lib/scholar-tools.js',
    'src/lib/dev-hub.js',
    'src/lib/logseq-builder.js',
    'src/lib/research-enhancer.js'
  ];
  for (const file of moved) {
    assert.ok(!injected.includes(file), `${file} should not be permanently injected`);
    assert.ok(allowed.includes(file), `${file} should be registered in lazy-loader`);
  }
  dom.window.close();
});

test('v4.5.0: handoff-builder promotes 4 major targets to verified and receiver skips image-only file inputs', () => {
  const dom = new JSDOM(
    '<!doctype html><html><body>' +
    '<input id="img-only" type="file" accept="image/png,image/jpeg">' +
    '<input id="doc-upload" type="file" data-testid="file-upload" accept="*/*">' +
    '</body></html>',
    { runScripts: 'outside-only' }
  );
  dom.window.eval(read('src/lib/handoff-builder.js'));
  dom.window.eval(read('src/content/handoff-receiver.js'));
  const hb = dom.window.ChatSavorHandoff;
  const verified = ['gemini', 'doubao', 'tongyi', 'qwen', 'chatgpt', 'claude', 'deepseek', 'kimi'];
  for (const id of verified) {
    assert.equal(hb.getFileUploadSupport(id).level, 'verified', `${id} should be verified`);
  }
  const picked = dom.window.ChatSavorHandoffReceiver.findDocumentFileInputEl();
  assert.ok(picked, 'should find a document file input');
  assert.equal(picked.id, 'doc-upload', 'should skip image-only input and prefer labeled doc upload input');
  dom.window.close();
});

test('v4.5.0: options-storage and options-highlights split modules work independently', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="t"></div><div id="b"></div></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/options/options-storage.js'));
  dom.window.eval(read('src/options/options-highlights.js'));
  const st = dom.window.ChatSavorOptionsStorage;
  const hl = dom.window.ChatSavorOptionsHighlights;
  const now = Date.UTC(2026, 11, 27);
  const items = [
    { id: 'old-plain', timestamp: now - 120 * 86400000, starred: false, title: 'Old' },
    { id: 'old-star', timestamp: now - 120 * 86400000, starred: true, title: 'Starred' },
    { id: 'fresh', timestamp: now - 5 * 86400000, starred: false, title: 'Fresh' }
  ];
  const plan = st.selectPruneTargets(items, { days: 90, keepStarred: true, now });
  assert.deepEqual(Array.from(plan.toRemove, x => x.id), ['old-plain']);
  assert.equal(plan.preservedStarred, 1);
  assert.ok(plan.freedBytes > 0);

  const stats = hl.summarizeHighlightStats([
    { quote: 'A', note: 'n1', platform: 'ChatGPT' },
    { quote: 'B', note: '', platform: 'Claude' }
  ]);
  assert.equal(stats.total, 2);
  assert.equal(stats.withNotes, 1);

  const optsHtml = read('src/options/options.html');
  assert.match(optsHtml, /id="pruneBackupFirst"[^>]*checked/);
  assert.match(optsHtml, /<script src="options-storage\.js"><\/script>/);
  assert.match(optsHtml, /<script src="options-highlights\.js"><\/script>/);
  dom.window.close();
});

test('v4.5.0: sidepanel-highlights module supports safe highlight marking, selection batching, and handoff capability badge', () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="box"></div></body></html>', { runScripts: 'outside-only' });
  dom.window.eval(read('src/sidepanel/sidepanel-highlights.js'));
  const spHl = dom.window.ChatSavorSidePanelHighlights;
  const box = dom.window.document.getElementById('box');
  spHl.appendHighlightedText(box, 'Safe <script>alert(1)</script> hit text', '<script>');
  assert.equal(box.querySelectorAll('script').length, 0, 'must not inject script element');
  assert.equal(box.querySelectorAll('mark.sp-search-hit').length, 1);
  assert.equal(box.querySelector('mark.sp-search-hit').textContent, '<script>');

  const prompt = spHl.buildDeepDivePrompt([{ title: 'T1', quote: 'Q1', note: 'N1' }]);
  assert.match(prompt, /请基于以下 1 条/);
  assert.match(prompt, /N1/);

  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /<script src="sidepanel-highlights\.js"><\/script>/);
  assert.match(spJs, /sp-kb-hl-check/);
  assert.match(spJs, /sp-kb-hl-handoff-badge/);
  dom.window.close();
});

test('v4.5.0: CI workflow includes release packaging dry-run', () => {
  const ci = fs.readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
  assert.match(ci, /pack:release -- --target=all/);
});
