const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v6.2.0 Loop A: Local RAG QA works offline and builds [[wikilink]] evidence markdown', async () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/local-search.js'), ctx);
  vm.runInNewContext(read('src/lib/local-rag.js'), ctx);
  vm.runInNewContext(read('src/options/options-rag.js'), ctx);

  const res = await ctx.ChatSavorOptionsRag.runRagQuery(
    'Redis 锁',
    [
      { id: '1', title: 'Redis 分布式锁实践', platform: 'ChatGPT', markdown: '使用 Redlock 与看门狗续期防止 Redis 锁过期。' },
      { id: '2', title: 'CSS 居中', platform: 'Claude', markdown: 'flex 与 grid 布局技巧。' }
    ],
    [{ id: 'h1', quote: 'Redis 锁释放必须校验随机 token', title: '高并发避坑', platform: 'DeepSeek' }],
    { enabled: false }
  );
  assert.equal(res.ok, true);
  assert.equal(res.usedAi, false);
  assert.ok(res.hits.length >= 1);
  const md = ctx.ChatSavorOptionsRag.buildEvidenceMarkdown('Redis 锁', res.hits, '');
  assert.match(md, /\[\[Redis 分布式锁实践\]\]/);
});

test('v6.2.0 Loop A: Visual line Diff viewer renders additions/deletions and exports report', () => {
  const dom = new JSDOM('<div id="diff" hidden></div>');
  const ctx = { window: dom.window, document: dom.window.document, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/timeline-diff.js'), ctx);
  vm.runInNewContext(read('src/options/options-timeline.js'), ctx);

  let exported = '';
  const diff = ctx.ChatSavorOptionsTimeline.renderDiffViewer(
    dom.window.document.getElementById('diff'),
    { title: 'v1', markdown: 'line A\nline B' },
    { title: 'v2', markdown: 'line A\nline C' },
    { onExportReport: (md) => { exported = md; } }
  );
  assert.equal(diff.added, 1);
  assert.equal(diff.removed, 1);
  assert.equal(dom.window.document.querySelectorAll('.cs-diff-add').length, 1);
  assert.equal(dom.window.document.querySelectorAll('.cs-diff-del').length, 1);
  dom.window.document.querySelector('.diff-export-btn').click();
  assert.match(exported, /```diff/);
});

test('v6.2.0 Loop B: SRS forecast, streak, digest integration, and srsHardOnly smart collection', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/srs-review.js'), ctx);
  vm.runInNewContext(read('src/lib/digest-report.js'), ctx);
  vm.runInNewContext(read('src/lib/smart-collections.js'), ctx);

  const now = Date.now();
  const srsMap = {
    history_r1: { reps: 0, intervalDays: 1, ease: 2.3, dueAt: now - 1000, lastRating: 'hard', lastReviewedAt: now },
    history_r2: { reps: 2, intervalDays: 4, ease: 2.5, dueAt: now + 2 * 86400000, lastRating: 'good', lastReviewedAt: now - 86400000 }
  };
  const cards = Object.values(srsMap).map((s) => ({ srs: s }));
  const forecast = ctx.ChatSavorSrsReview.getForecast(cards, 7, now);
  assert.equal(forecast.length, 7);
  assert.equal(forecast[0].count, 1);
  assert.ok(ctx.ChatSavorSrsReview.computeStreak(srsMap, now) >= 1);

  const digest = ctx.ChatSavorDigest.buildDigest([], {
    days: 7,
    now,
    srsStats: { due: 1, learning: 1, mastered: 0, streak: 2 }
  });
  const digestMd = ctx.ChatSavorDigest.formatDigestMarkdown(digest);
  assert.match(digestMd, /## SRS 间隔复习/);
  assert.match(digestMd, /连续复习：\*\*2\*\* 天/);

  const hardHits = ctx.ChatSavorSmartCollections.filterRecords(
    [
      { id: 'r1', title: '易错公式', markdown: '$$a^2+b^2=c^2$$' },
      { id: 'r2', title: '已熟悉笔记', markdown: '普通笔记' }
    ],
    { srsHardOnly: true },
    { srsMap }
  );
  assert.equal(hardHits.length, 1);
  assert.equal(hardHits[0].id, 'r1');
});

test('v6.2.0 Loop B: SRS rating syncs readStatus back to history-db', async () => {
  const dom = new JSDOM(`<!doctype html><html><body>
    <span id="sp-review-count"></span>
    <span id="sp-review-srs-stats"></span>
    <button id="sp-review-refresh"></button>
    <div id="sp-review-list"></div>
  </body></html>`);
  const updated = [];
  const store = {};
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    chrome: {
      storage: {
        local: {
          get: (_k, cb) => cb(store),
          set: (o, cb) => { Object.assign(store, o); if (cb) cb(); }
        }
      }
    },
    ChatSavorHighlightStore: { listAll: () => Promise.resolve([]) },
    ChatSavorHistoryDB: {
      listAll: () => Promise.resolve([{ id: 'note42', title: '算法笔记', platform: 'ChatGPT', starred: true, markdown: '> 核心结论' }]),
      updateRecord: (id, patch) => { updated.push({ id, patch }); return Promise.resolve(); }
    },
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
  dom.window.document.querySelector('.sp-review-rate-easy').click();
  await new Promise((r) => setTimeout(r, 25));
  assert.equal(updated.length, 1);
  assert.equal(updated[0].id, 'note42');
  assert.equal(updated[0].patch.readStatus, 'mastered');
});

test('v6.2.0 Loop C: auto-rules presets & eco-pack covers customSmartCollections/customWorkflows', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/auto-rules.js'), ctx);
  vm.runInNewContext(read('src/lib/eco-pack.js'), ctx);

  const tpls = ctx.ChatSavorAutoRules.listPresetTemplates();
  assert.ok(tpls.length >= 6);
  const check = ctx.ChatSavorAutoRules.validateRules(tpls);
  assert.equal(check.ok, true);

  const exported = ctx.ChatSavorEcoPack.exportPack({
    name: 'v6.2 团队包',
    customSmartCollections: [{ id: 'c1', name: '周度代码', rule: { hasCode: true } }],
    customWorkflows: [{ id: 'w1', name: '学术一键导出', target: 'academic', format: 'tex', steps: ['redact', 'preflight'] }]
  });
  assert.equal(exported.ok, true);
  const parsed = ctx.ChatSavorEcoPack.validatePack(exported.json);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.pack.customSmartCollections.length, 1);
  assert.equal(parsed.pack.customWorkflows.length, 1);
  assert.equal(parsed.pack.customWorkflows[0].format, 'tex');
});

test('v6.2.0 Loop E: research-enhancer runAcademicPipeline builds TOC + references', () => {
  const ctx = { console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/research-enhancer.js'), ctx);

  const res = ctx.ChatSavorResearch.runAcademicPipeline(
    '# 论文综述\n\n## 背景\n参考 [Attention Paper](https://arxiv.org/abs/1706.03762)。',
    { refFormat: 'bibtex' }
  );
  assert.equal(res.refCount, 1);
  assert.match(res.markdown, /## 目录/);
  assert.match(res.markdown, /## 参考文献（BIBTEX）/);
  assert.match(res.markdown, /@misc\{/);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2027-01-01_v6.2.0_规划.md')));
});
