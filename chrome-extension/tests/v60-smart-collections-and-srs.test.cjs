const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v6.0.0: version aligned, store listing present, and changelog updated', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('manifest.json'));
  assert.match(pkg.version, /^(?:[6-9]\.\d+)\.\d+$/);
  assert.equal(manifest.version, pkg.version);
  assert.ok(fs.existsSync(path.join(repoRoot, 'plan/2026-12-27_v6.0.0_上架与发布说明.md')));
  assert.match(fs.readFileSync(path.join(repoRoot, 'plan/README.md'), 'utf8'), /v6\.0\.0/);
  const changelog = fs.readFileSync(path.join(repoRoot, 'docs/data/changelog.json'), 'utf8');
  assert.match(changelog, /"major":\s*"v6\.x"/);
  assert.match(changelog, /"version":\s*"v6\.0\.0"/);
});

test('v6.0.0: smart-collections filters rules and escapes HTML safely', () => {
  const ctx = {};
  vm.runInNewContext(read('src/lib/smart-collections.js'), ctx);
  const sc = ctx.ChatSavorSmartCollections;
  assert.ok(Array.isArray(sc.BUILTIN_COLLECTIONS) && sc.BUILTIN_COLLECTIONS.length >= 4);

  const now = Date.now();
  const records = [
    { id: '1', title: 'Attention <script>alert(1)</script>', platform: 'DeepSeek', timestamp: now - 86400000, markdown: '$$E=mc^2$$', tags: ['ai'], starred: true, readStatus: 'unread' },
    { id: '2', title: 'Old Note', platform: 'ChatGPT', timestamp: now - 90 * 86400000, markdown: '```js\nconsole.log(1);\n```', tags: ['code'], readStatus: 'read' }
  ];
  const formulaRecent = sc.filterRecords(records, { days: 30, hasFormula: true }, { now });
  assert.equal(formulaRecent.length, 1);
  assert.equal(formulaRecent[0].id, '1');

  const md = sc.buildCollectionMarkdown('公式精选', formulaRecent);
  assert.match(md, /# 公式精选/);
  assert.match(md, /Attention/);

  const html = sc.buildCollectionHtml('公式精选', formulaRecent);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('v6.0.0: srs-review schedules hard/good/easy ratings and reports stats', () => {
  const ctx = {};
  vm.runInNewContext(read('src/lib/srs-review.js'), ctx);
  const srs = ctx.ChatSavorSrsReview;
  const now = 1700000000000;

  const firstGood = srs.rateCard(null, 'good', now);
  assert.equal(firstGood.reps, 1);
  assert.equal(firstGood.intervalDays, 1);
  assert.equal(srs.isDue({ srs: firstGood }, now), false);
  assert.equal(srs.isDue({ srs: firstGood }, now + 2 * 86400000), true);

  const secondEasy = srs.rateCard(firstGood, 'easy', now + 86400000);
  assert.ok(secondEasy.intervalDays >= 4);
  assert.equal(secondEasy.lastRating, 'easy');

  const resetHard = srs.rateCard(secondEasy, 'hard', now + 2 * 86400000);
  assert.equal(resetHard.reps, 0);
  assert.equal(resetHard.intervalDays, 1);

  const stats = srs.getStats([{ id: 'a', srs: secondEasy }, { id: 'b' }], now + 86400000);
  assert.equal(stats.total, 2);
  assert.equal(stats.mastered, 1);
  assert.equal(stats.due, 1);
});

test('v6.0.0: knowledge-graph detects orphan notes and clusters by topic', () => {
  const ctx = {};
  vm.runInNewContext(read('src/lib/knowledge-graph.js'), ctx);
  const kg = ctx.ChatSavorKnowledgeGraph;
  const records = [
    { id: '1', title: 'Alpha', platform: 'ChatGPT', markdown: 'See [[Beta]]', tags: ['math'] },
    { id: '2', title: 'Beta', platform: 'Claude', markdown: 'Body', tags: ['math'] },
    { id: '3', title: 'Lonely', platform: 'DeepSeek', markdown: 'Isolated note', tags: [] }
  ];
  const orphans = kg.findOrphanNodes(records);
  assert.equal(orphans.length, 1);
  assert.equal(orphans[0].id, '3');

  const clusters = kg.clusterByTopic(records);
  assert.equal(clusters.math.length, 2);
  assert.equal(clusters['未分类'].length, 1);
});
