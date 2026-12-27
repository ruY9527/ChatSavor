'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function loadRag() {
  const sandbox = { console, Set };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(read('src/lib/local-rag.js'), sandbox, { filename: 'src/lib/local-rag.js' });
  return sandbox.ChatSavorLocalRag;
}

test('V33-RAG-1 BM25 ranks relevant records and returns contextual snippet', () => {
  const rag = loadRag();
  const records = [
    { id: '1', title: 'Redis 分布式锁续期', platform: 'Claude', readStatus: 'unread', markdown: '使用看门狗机制自动续期 Redis 分布式锁，防止业务超时导致锁提前释放。' },
    { id: '2', title: 'CSS Flex 布局', platform: 'ChatGPT', readStatus: 'mastered', markdown: 'justify-content 和 align-items 常见排版技巧。' },
    { id: '3', title: 'Redis 缓存策略', platform: 'DeepSeek', readStatus: 'learning', markdown: 'Redis 缓存击穿与雪崩的基础应对方法。' }
  ];

  const hits = rag.searchBm25('Redis 锁续期', records, { limit: 3 });
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].id, '1');
  assert.match(hits[0].snippet, /续期/);

  const masteredOnly = rag.searchBm25('Flex', records, { readStatus: 'mastered' });
  assert.equal(masteredOnly.length, 1);
  assert.equal(masteredOnly[0].id, '2');

  const prog = rag.summarizeReadProgress(records);
  assert.deepEqual(JSON.parse(JSON.stringify(prog)), { unread: 1, learning: 1, mastered: 1, total: 3, percent: 33 });
});

test('V33-WIRE-1 hotkey action, Minimap export-starred and options BM25 UI are wired', () => {
  assert.match(read('src/background.js'), /quickHotkeyAction/);
  assert.match(read('src/background.js'), /LATEST_CLEAN_COPY/);
  assert.match(read('src/content/bridge.js'), /LATEST_CLEAN_COPY/);
  assert.match(read('src/content/chat-minimap.js'), /mm-export-starred/);
  assert.match(read('src/content/chat-minimap.js'), /EXPORT_STARRED/);
  assert.match(read('src/options/options.html'), /id="quickHotkeyAction"/);
  assert.match(read('src/options/options.html'), /id="ragSearchInput"/);
  assert.match(read('src/options/options.js'), /searchBm25/);
});

test('V33-IMA-1 manifest registers Tencent ima.qq.com adapter and lazy-loader registers local-rag.js', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.host_permissions.includes('https://ima.qq.com/*'));
  assert.ok(manifest.content_scripts[0].matches.includes('https://ima.qq.com/*'));
  assert.ok(manifest.content_scripts[0].js.includes('src/content/platforms/ima.js'));
  assert.ok(read('src/lib/lazy-loader.js').includes('src/lib/local-rag.js'));
});
