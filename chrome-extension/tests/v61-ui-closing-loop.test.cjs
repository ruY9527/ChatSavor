const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v6.1.0: SmartCollections rich HTML rendering, XSS safety, and ZIP entries', () => {
  const ctx = {
    ChatSavorMarkdown: {
      renderPreview: (md) => `<h3>${md.replace(/^#+\s*/, '')}</h3><script>alert(1)</script><p onclick="evil()">ok</p>`
    }
  };
  vm.runInNewContext(read('src/lib/smart-collections.js'), ctx);
  const sc = ctx.ChatSavorSmartCollections;
  const recs = [
    { id: '1', title: '矩阵分解', platform: 'ChatGPT', tags: ['math'], markdown: '## SVD\n$$A = U\\Sigma V^T$$', timestamp: Date.now() },
    { id: '2', title: 'Rust 并发', platform: 'Claude', tags: ['rust'], markdown: '```rust\nfn main(){}\n```', timestamp: Date.now() }
  ];
  const html = sc.buildCollectionHtml('测试知识册', recs);
  assert.match(html, /class="note-body"/);
  assert.match(html, /id="cs-filter"/);
  assert.match(html, /id="cs-theme"/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/i);
  assert.doesNotMatch(html, /onclick=/i);

  const entries = sc.buildCollectionZipEntries('测试知识册', recs);
  assert.equal(entries.length, 3);
  assert.equal(entries[0].name, '00_合集索引.md');
  assert.match(entries[0].data, /矩阵分解/);
  assert.match(entries[1].name, /^01_/);
});

test('v6.1.0: Options Smart Collections UI mounts, creates custom collection, and previews', () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <details id="kbSmartCollectionsPanel" open>
      <span id="smartCollectionsCountBadge"></span>
      <input id="scName"><input id="scDays"><input id="scPlatform"><input id="scTag"><input id="scKeyword">
      <select id="scReadStatus"><option value=""></option><option value="unread">unread</option></select>
      <input type="checkbox" id="scStarredOnly"><input type="checkbox" id="scHasFormula"><input type="checkbox" id="scHasCode"><input type="checkbox" id="scHasImages">
      <button id="cancelSmartCollectionBtn" hidden></button>
      <button id="saveSmartCollectionBtn"></button>
      <button id="refreshSmartCollectionsBtn"></button>
      <div id="smartCollectionsList"></div>
      <div id="smartCollectionPreview" hidden></div>
    </details>
  </body></html>`);
  const store = {};
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    Blob: dom.window.Blob,
    console
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/smart-collections.js'), ctx);
  vm.runInNewContext(read('src/options/options-collections.js'), ctx);

  const records = [
    { id: 'r1', title: '公式推导', platform: 'ChatGPT', markdown: '$$E=mc^2$$', starred: true, timestamp: Date.now() },
    { id: 'r2', title: '代码笔记', platform: 'Claude', markdown: '```js\n1+1\n```', starred: false, timestamp: Date.now() }
  ];
  const downloaded = [];
  ctx.ChatSavorOptionsCollections.mount({
    $: (id) => dom.window.document.getElementById(id),
    load: (k, def, cb) => cb(store[k] !== undefined ? store[k] : def),
    save: (k, v, cb) => { store[k] = v; if (cb) cb(); },
    fetchRecords: (_f, cb) => cb(records),
    downloadBlob: (_blob, fn) => downloaded.push(fn),
    message: () => {}
  });

  const builtinCount = ctx.ChatSavorSmartCollections.BUILTIN_COLLECTIONS.length;
  assert.equal(dom.window.document.querySelectorAll('.sc-card').length, builtinCount);
  dom.window.document.getElementById('scName').value = '我的星标专题';
  dom.window.document.getElementById('scStarredOnly').checked = true;
  dom.window.document.getElementById('saveSmartCollectionBtn').click();

  assert.equal(dom.window.document.querySelectorAll('.sc-card').length, builtinCount + 1);
  assert.equal(store.customSmartCollections.length, 1);
  dom.window.document.querySelector('.sc-card[data-collection-id^="custom-"] .sc-btn-md').click();
  assert.equal(downloaded.length, 1);
  assert.match(downloaded[0], /\.md$/);
});

test('v6.1.0: Sidepanel SRS 2.0 review rates cards, persists state, and updates stats', async () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <span id="sp-review-count"></span>
    <span id="sp-review-srs-stats"></span>
    <button id="sp-review-refresh"></button>
    <button id="sp-review-export-anki"></button>
    <div id="sp-review-list"></div>
  </body></html>`);
  const chromeStore = {};
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    Blob: dom.window.Blob,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
    chrome: {
      storage: {
        local: {
          get: (keys, cb) => {
            const out = {};
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (chromeStore[k] !== undefined) out[k] = chromeStore[k]; });
            cb(out);
          },
          set: (obj, cb) => { Object.assign(chromeStore, obj); if (cb) cb(); }
        }
      }
    },
    ChatSavorHighlightStore: {
      listAll: () => Promise.resolve([{ id: 'h1', quote: 'Attention is all you need', note: 'Transformer 核心', title: '论文笔记', platform: 'ChatGPT' }])
    },
    ChatSavorHistoryDB: { listAll: () => Promise.resolve([]) },
    console,
    setTimeout
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/srs-review.js'), ctx);
  vm.runInNewContext(read('src/sidepanel/sidepanel-review.js'), ctx);

  const ctrl = ctx.ChatSavorSidepanelReview.createController({
    $: (id) => dom.window.document.getElementById(id),
    copyLocalText: () => Promise.resolve(),
    addToBasket: () => {},
    showToast: () => {}
  });
  await ctrl.refreshDailyReview();
  assert.match(dom.window.document.getElementById('sp-review-srs-stats').textContent, /待复习 1/);
  const easyBtn = dom.window.document.querySelector('.sp-review-rate-easy');
  assert.ok(easyBtn, 'SRS easy rating button should render');
  easyBtn.click();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(chromeStore.chatsavor_srs_state_v1 && chromeStore.chatsavor_srs_state_v1.highlight_h1);
  assert.equal(chromeStore.chatsavor_srs_state_v1.highlight_h1.lastRating, 'easy');
  assert.match(dom.window.document.getElementById('sp-review-srs-stats').textContent, /已掌握 1/);
});

test('v6.1.0: Knowledge Graph 2.0 supports cluster coloring, node drilldown, and orphan panel', () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <button id="renderKnowledgeGraph"></button>
    <input id="knowledgeGraphPlatform">
    <select id="knowledgeGraphColorMode"><option value="type">type</option><option value="cluster">cluster</option></select>
    <button id="knowledgeGraphOrphansBtn"></button>
    <span id="knowledgeGraphMeta"></span>
    <div id="knowledgeGraphView"></div>
    <div id="knowledgeGraphDetail" hidden></div>
    <div id="knowledgeGraphOrphans" hidden></div>
  </body></html>`);
  const ctx = { window: dom.window, document: dom.window.document, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/knowledge-graph.js'), ctx);
  vm.runInNewContext(read('src/options/options-graph.js'), ctx);

  const records = [
    { id: 'n1', title: '图谱核心', platform: 'ChatGPT', tags: ['AI'], markdown: '正文' },
    { id: 'n2', title: '孤立笔记', platform: 'Claude', tags: [], markdown: '无标签无链接' }
  ];
  const addedTags = [];
  ctx.ChatSavorOptionsGraph.mount({
    $: (id) => dom.window.document.getElementById(id),
    fetchRecords: (_f, cb) => cb(records),
    message: () => {},
    onAddTag: (rec, tag) => { addedTags.push([rec.id, tag]); rec.tags = (rec.tags || []).concat(tag); }
  });

  dom.window.document.getElementById('knowledgeGraphColorMode').value = 'cluster';
  dom.window.document.getElementById('renderKnowledgeGraph').click();
  assert.match(dom.window.document.getElementById('knowledgeGraphMeta').textContent, /孤立 1/);
  assert.match(dom.window.document.getElementById('knowledgeGraphOrphansBtn').textContent, /孤立笔记 \(1\)/);

  const noteNode = dom.window.document.querySelector('.cs-kg-node[data-type="note"]');
  assert.ok(noteNode, 'note node should exist in SVG');
  noteNode.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  assert.equal(dom.window.document.getElementById('knowledgeGraphDetail').hidden, false);

  dom.window.document.getElementById('knowledgeGraphOrphansBtn').click();
  assert.equal(dom.window.document.getElementById('knowledgeGraphOrphans').hidden, false);
  const orphanTagBtn = dom.window.document.querySelector('.kg-orphan-tag-btn');
  assert.ok(orphanTagBtn);
  orphanTagBtn.click();
  assert.deepEqual(addedTags, [['n2', '待整理']]);
});

test('v6.1.0: Onboarding & Duplicate Safe Merge UI work with explicit user confirmation', () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <button id="reopenOnboardingBtn"></button>
    <div id="onboardingCard" hidden>
      <button id="dismissOnboardingBtn"></button>
      <button data-onboard-preset="obsidian"></button>
    </div>
    <div id="duplicateGroupsView" hidden></div>
  </body></html>`);
  const store = {};
  const ctx = { window: dom.window, document: dom.window.document, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/options/options-backup.js'), ctx);

  let appliedPreset = '';
  ctx.ChatSavorOptionsBackup.mountOnboarding({
    $: (id) => dom.window.document.getElementById(id),
    load: (k, def, cb) => cb(store[k] !== undefined ? store[k] : def),
    save: (k, v, cb) => { store[k] = v; if (cb) cb(); },
    applyPresetById: (id) => { appliedPreset = id; },
    message: () => {}
  });
  assert.equal(dom.window.document.getElementById('onboardingCard').hidden, false);
  dom.window.document.querySelector('[data-onboard-preset="obsidian"]').click();
  assert.equal(appliedPreset, 'obsidian');
  dom.window.document.getElementById('dismissOnboardingBtn').click();
  assert.equal(dom.window.document.getElementById('onboardingCard').hidden, true);
  assert.equal(store.onboardingDismissed, true);

  let mergedPlan = null;
  ctx.ChatSavorOptionsBackup.renderDuplicateGroups(
    dom.window.document.getElementById('duplicateGroupsView'),
    [[
      { id: 'old', title: '重复对话', timestamp: 1000, tags: ['t1'], starred: true, markdown: 'abc' },
      { id: 'new', title: '重复对话', timestamp: 2000, tags: ['t2'], starred: false, markdown: 'abcdef' }
    ]],
    {
      confirm: () => true,
      onMergeGroup: (plan) => { mergedPlan = plan; }
    }
  );
  dom.window.document.querySelector('.dup-merge-btn').click();
  assert.ok(mergedPlan);
  assert.equal(mergedPlan.keeper.id, 'new');
  assert.deepEqual(Array.from(mergedPlan.removeIds), ['old']);
  assert.equal(mergedPlan.starred, true);
  assert.deepEqual(Array.from(mergedPlan.mergedTags).sort(), ['t1', 't2']);
});

test('v6.1.0: assets-packager reports failedUrls, modal-export-bar formats status, and store listing aligns with manifest', async () => {
  const ctx = {
    window: {},
    document: { createElement: () => ({ innerHTML: '', querySelectorAll: () => [] }) },
    chrome: { runtime: { sendMessage: (_m, cb) => cb({ ok: false }) } },
    console
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/content/assets-packager.js'), ctx);
  vm.runInNewContext(read('src/content/modal-export-bar.js'), ctx);
  const res = await ctx.ChatSavorAssets.collectAndFetchAssets('![x](https://blocked.example/a.png)');
  assert.equal(res.stats.failed, 1);
  assert.deepEqual(Array.from(res.stats.failedUrls), ['https://blocked.example/a.png']);
  assert.match(ctx.ChatSavorModalExportBar.formatZipStatus(res.stats), /blocked\.example\/a\.png/);

  const manifest = JSON.parse(read('manifest.json'));
  const storeDoc = fs.readFileSync(path.join(repoRoot, 'plan/2026-12-27_v6.0.0_上架与发布说明.md'), 'utf8');
  assert.doesNotMatch(storeDoc, /unlimitedStorage/);
  assert.doesNotMatch(storeDoc, /`downloads`/);
  assert.ok(manifest.permissions.includes('sidePanel'));
});
