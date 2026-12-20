'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const extRoot = path.resolve(__dirname, '..');

function loadIntoSandbox(relPath) {
  const code = fs.readFileSync(path.join(extRoot, relPath), 'utf8');
  const sandbox = { console, Date, Set };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox, { filename: relPath });
  return sandbox;
}

test('V26-SOCIAL-1 formats markdown for Zhihu, Juejin and CSDN', () => {
  const ctx = loadIntoSandbox('src/lib/social-formatter.js');
  const social = ctx.ChatSavorSocial;

  const sample = '---\ntitle: 测试\n---\n\n# 主标题\n\n请查看 [官方文档](https://example.com/docs)。';
  const zhihu = social.formatForPlatform(sample, 'zhihu');
  assert.equal(zhihu.platform, 'zhihu');
  assert.match(zhihu.markdown, /^## 主标题/m);
  assert.match(zhihu.markdown, /官方文档\[1\]/);
  assert.match(zhihu.markdown, /### 参考链接/);

  const juejin = social.formatForPlatform(sample, 'juejin', { theme: 'cyanosis' });
  assert.match(juejin.markdown, /^---\ntheme: cyanosis\n---/);

  const csdn = social.formatForPlatform(sample, 'csdn');
  assert.match(csdn.markdown, /^## 主标题/m);
  assert.match(csdn.markdown, /https:\/\/example\.com\/docs/);
});

test('V26-SOCIAL-2 splits long text into weighted 280-char X Thread with numbering', () => {
  const ctx = loadIntoSandbox('src/lib/social-formatter.js');
  const social = ctx.ChatSavorSocial;

  assert.equal(social.weightedLength('https://example.com/a/very/long/url/here'), 23);
  assert.equal(social.weightedLength('中文'), 4);

  const long = Array.from({ length: 10 }, (_, i) => `这是第 ${i + 1} 段用于测试超长回答自动拆条逻辑的中文内容，保证句子边界清晰。`).join('\n\n');
  const thread = social.splitThread(long, { maxWeight: 280, numbering: true });
  assert.ok(thread.length >= 2);
  assert.match(thread[0].text, new RegExp(`1/${thread.length}$`));
  assert.match(thread[thread.length - 1].text, new RegExp(`${thread.length}/${thread.length}$`));
  for (const item of thread) {
    assert.ok(item.weight <= 280, `tweet ${item.index} exceeded weight: ${item.weight}`);
  }
});

test('V26-ANKI-1 converts math delimiters outside code and exports Basic/Cloze TSV', () => {
  const ctx = loadIntoSandbox('src/lib/anki-builder.js');
  const anki = ctx.ChatSavorAnki;

  const converted = anki.convertMathForAnki('公式 $E=mc^2$ 与\n```sh\necho $HOME\n```');
  assert.match(converted, /\\\(E=mc\^2\\\)/);
  assert.match(converted, /echo \$HOME/);

  const basic = anki.buildFromQaPairs([
    { question: '什么是牛顿第二定律？', answer: '$F=ma$\n第一行\t制表符', platform: 'ChatGPT' }
  ], { mode: 'basic' });
  assert.equal(basic.count, 1);
  assert.match(basic.tsv, /#separator:tab/);
  assert.match(basic.tsv, /\\\(F=ma\\\)/);
  assert.match(basic.tsv, /<br>/);
  assert.match(basic.tsv, /ChatGPT/);

  const cloze = anki.buildFromHighlights([
    { text: '零构建纯离线架构', note: '核心设计', sourceTitle: 'ChatSavor', platform: 'Claude' }
  ], { mode: 'cloze' });
  assert.equal(cloze.count, 1);
  assert.match(cloze.tsv, /\{\{c1::零构建纯离线架构\}\}/);
  assert.match(cloze.tsv, /highlight/);
});

test('V26-DIGEST-1 aggregates offline weekly digest stats and formats markdown', () => {
  const ctx = loadIntoSandbox('src/lib/digest-report.js');
  const digest = ctx.ChatSavorDigest;

  const now = Date.parse('2026-12-20T12:00:00Z');
  const records = [
    {
      title: 'TypeScript 泛型实践',
      platform: 'Claude',
      timestamp: '2026-12-19T08:00:00Z',
      starred: true,
      markdown: 'TypeScript 类型推导\n```ts\nconst x: number = 1;\n```'
    },
    {
      title: 'Python 异步爬虫笔记',
      platform: 'DeepSeek',
      timestamp: '2026-12-18T08:00:00Z',
      starred: false,
      markdown: 'Python asyncio 并发\n```python\nimport asyncio\n```'
    },
    {
      title: '旧记录',
      platform: 'ChatGPT',
      timestamp: '2026-10-01T00:00:00Z',
      starred: true,
      markdown: '不应出现在周报里'
    }
  ];

  const stats = digest.buildDigest(records, { days: 7, now });
  assert.equal(stats.recordCount, 2);
  assert.equal(stats.starredCount, 1);
  assert.equal(stats.periodLabel, '周报');
  assert.ok(stats.topLanguages.some((l) => l.key === 'ts'));
  assert.ok(stats.topLanguages.some((l) => l.key === 'python'));

  const md = digest.formatDigestMarkdown(stats);
  assert.match(md, /个人 AI 学习周报/);
  assert.match(md, /TypeScript 泛型实践/);
  assert.equal(md.includes('不应出现在周报里'), false);
});
