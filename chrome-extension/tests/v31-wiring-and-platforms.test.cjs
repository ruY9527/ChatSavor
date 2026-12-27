'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('V31-PLAT-1 manifest registers metaso, yiyan and zhida adapters and v3.0 libs', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const scripts = manifest.content_scripts[0].js;
  const matches = manifest.content_scripts[0].matches;

  for (const host of ['https://metaso.cn/*', 'https://yiyan.baidu.com/*', 'https://zhida.zhihu.com/*']) {
    assert.ok(manifest.host_permissions.includes(host), `host_permissions missing ${host}`);
    assert.ok(matches.includes(host), `matches missing ${host}`);
  }
  for (const file of [
    'src/lib/auto-rules.js',
    'src/content/platforms/metaso.js',
    'src/content/platforms/yiyan.js',
    'src/content/platforms/zhida.js'
  ]) {
    assert.ok(scripts.includes(file), `content_scripts missing ${file}`);
  }
  const lazySrc = read('src/lib/lazy-loader.js');
  for (const lazyFile of ['src/lib/scholar-tools.js', 'src/lib/knowledge-graph.js', 'src/lib/local-ai.js']) {
    assert.ok(lazySrc.includes(lazyFile), `lazy-loader missing ${lazyFile}`);
  }
});

test('V31-WIRE-1 core.js wires scholar preflight/RIS, auto-rules, local-ai and wikilinks', () => {
  const core = read('src/content/core.js');
  assert.match(core, /ChatSavorScholar/);
  assert.match(core, /公式预检/);
  assert.match(core, /ChatSavorAutoRules/);
  assert.match(core, /ChatSavorLocalAI/);
  assert.match(core, /ChatSavorKnowledgeGraph/);
  assert.match(core, /双链建议/);
});

test('V31-WIRE-2 sidepanel and options wire crossCheckCitations, judgeCompare and auto-rules UI', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const spJs = read('src/sidepanel/sidepanel.js');
  assert.match(spHtml, /id="sp-citation-crosscheck"/);
  assert.match(spHtml, /id="sp-ai-judge"/);
  assert.match(spJs, /crossCheckCitations/);
  assert.match(spJs, /judgeCompare/);

  const optHtml = read('src/options/options.html');
  const optJs = read('src/options/options.js');
  assert.match(optHtml, /id="loadExampleAutoRules"/);
  assert.match(optHtml, /id="simulateAutoRules"/);
  assert.match(optHtml, /id="knowledgeGraphPlatform"/);
  assert.match(optJs, /simulateRules/);
});
