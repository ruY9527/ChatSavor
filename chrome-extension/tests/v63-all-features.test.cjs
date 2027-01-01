const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v6.3.0: Prompt Library renders {{topic}}, searches, and exports/imports safely', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/prompt-library.js'), ctx);
  const pl = ctx.ChatSavorPromptLibrary;
  assert.ok(pl.BUILTIN_PROMPTS.length >= 3);
  assert.equal(pl.renderPrompt('分析 {{topic}} 的风险', { topic: 'RAG' }), '分析 RAG 的风险');
  const json = pl.exportPromptsJson([{ title: '自定义追问', category: '技术', body: '解释 {{topic}}' }]);
  const imp = pl.importPromptsJson(json, []);
  assert.equal(imp.ok, true);
  assert.equal(imp.added, 1);
  assert.equal(pl.searchPrompts(imp.prompts, '技术').length, 1);
});

test('v6.3.0: KB Health detects broken wikilinks, plans tag rename/merge, and recommends tags', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/knowledge-graph.js'), ctx);
  vm.runInNewContext(read('src/lib/srs-review.js'), ctx);
  vm.runInNewContext(read('src/lib/kb-health.js'), ctx);
  const kh = ctx.ChatSavorKbHealth;
  const records = [
    { id: '1', title: '笔记A', platform: 'ChatGPT', tags: ['JS'], readStatus: 'mastered', markdown: '参见 [[不存在的目标]] 与 ```js\n1\n```' },
    { id: '2', title: '笔记B', platform: 'Claude', tags: [], readStatus: 'unread', markdown: 'SQL SELECT * FROM users; $$x^2$$' }
  ];
  const report = kh.buildHealthReport(records, { h1: { reps: 0, intervalDays: 1, dueAt: Date.now() - 1000 } });
  assert.equal(report.totalNotes, 2);
  assert.equal(report.masteryPercent, 50);
  assert.equal(report.brokenLinkCount, 1);
  assert.equal(report.untaggedCount, 1);
  assert.equal(report.dueSrsCount, 1);

  const patches = kh.planTagRename(records, 'JS', 'JavaScript');
  assert.equal(patches.length, 1);
  assert.deepEqual(Array.from(patches[0].tags), ['JavaScript']);

  const recTags = kh.recommendTagsForRecord(records[1]);
  assert.ok(recTags.includes('math'));
  assert.ok(recTags.includes('database'));
});

test('v6.3.0: Options KB Health Dashboard & Prompt Library UI mount and run actions', () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <div id="kbHealthDashboard">
      <button id="kbHealthRefreshBtn"></button>
      <div id="kbHealthMetrics"></div>
      <div id="kbHealthBrokenLinks"></div>
      <input id="kbTagRenameFrom"><input id="kbTagRenameTo">
      <button id="kbTagRenameBtn"></button>
      <button id="kbAutoTagUntaggedBtn"></button>
      <div id="kbHealthTagsSummary"></div>
    </div>
    <input id="promptTitleInput"><input id="promptCategoryInput"><input id="promptBodyInput"><input id="promptSearchInput">
    <button id="addPromptBtn"></button>
    <div id="promptLibraryList"></div>
  </body></html>`);
  const store = {};
  const ctx = { window: dom.window, document: dom.window.document, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/knowledge-graph.js'), ctx);
  vm.runInNewContext(read('src/lib/srs-review.js'), ctx);
  vm.runInNewContext(read('src/lib/kb-health.js'), ctx);
  vm.runInNewContext(read('src/lib/prompt-library.js'), ctx);
  vm.runInNewContext(read('src/options/options-kb-health.js'), ctx);
  vm.runInNewContext(read('src/options/options-prompts.js'), ctx);

  let createdPlaceholder = '';
  ctx.ChatSavorOptionsKbHealth.mount({
    $: (id) => dom.window.document.getElementById(id),
    load: (_k, def, cb) => cb(def),
    fetchRecords: (_f, cb) => cb([{ id: '1', title: 'A', tags: [], markdown: '[[Missing]]' }]),
    confirm: () => true,
    onCreatePlaceholder: (title) => { createdPlaceholder = title; },
    message: () => {}
  });
  assert.equal(dom.window.document.querySelectorAll('.kb-health-metric').length, 6);
  dom.window.document.querySelector('.kb-create-placeholder-btn').click();
  assert.equal(createdPlaceholder, 'Missing');

  ctx.ChatSavorOptionsPrompts.mount({
    $: (id) => dom.window.document.getElementById(id),
    load: (k, def, cb) => cb(store[k] || def),
    save: (k, v, cb) => { store[k] = v; if (cb) cb(); },
    message: () => {}
  });
  assert.ok(dom.window.document.querySelectorAll('.prompt-lib-card').length >= 3);
  dom.window.document.getElementById('promptTitleInput').value = '边界检查';
  dom.window.document.getElementById('promptBodyInput').value = '检查 {{topic}} 边界';
  dom.window.document.getElementById('addPromptBtn').click();
  assert.equal(store.chatsavor_prompt_library_v1.length, 1);
});

test('v6.3.0: Compare saved note payload, sepia reading theme, print themes & plan present', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/compare-report-builder.js'), ctx);
  vm.runInNewContext(read('src/lib/smart-collections.js'), ctx);

  const note = ctx.ChatSavorCompareReport.buildSavedNotePayload({
    name: '模型评测',
    items: [{ platform: 'ChatGPT', title: 'GPT回答', markdown: '内容 A' }, { platform: 'Claude', title: 'Claude回答', markdown: '内容 B' }]
  });
  assert.ok(note.tags.includes('compare'));
  assert.match(note.markdown, /\[\[GPT回答\]\]/);
  assert.match(note.markdown, /\[\[Claude回答\]\]/);

  const html = ctx.ChatSavorSmartCollections.buildCollectionHtml('护眼册', [{ title: 'T', markdown: 'body' }], null, { theme: 'sepia' });
  assert.match(html, /class="sepia"/);
  assert.match(read('src/export/print.html'), /cs-theme-sepia/);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2027-01-01_v6.3.0_规划.md')));
});
