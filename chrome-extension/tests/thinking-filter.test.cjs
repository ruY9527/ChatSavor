// Regression: never inject action buttons onto standalone thinking/reasoning status blocks.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function setupAdapter(t, url, html, adapterFile) {
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url, runScripts: 'outside-only' });
  const w = dom.window;
  const ctx = dom.getInternalVMContext();
  w.HTMLElement.prototype.getClientRects = function () { return [{ width: 100, height: 24 }]; };
  w.ChatSavorCore = {
    extractMarkdown: el => ({ markdown: (el.textContent || '').trim() }),
    injectButtonAfter: () => true,
    showPreviewModal: () => {},
  };
  vm.runInContext(read('src/content/dom.js'), ctx);
  vm.runInContext(read('src/content/platform-base.js'), ctx);
  if (adapterFile) vm.runInContext(read(adapterFile), ctx);
  t.after(() => {
    Object.values(w.ChatSavorAdapters || {}).forEach(a => a && a.dispose && a.dispose());
    dom.window.close();
  });
  return { w, ctx };
}

test('platform-base skips standalone thinking status text and thinking containers', t => {
  const html = [
    '<div class="assistant-msg" data-role="assistant">正在思考中</div>',
    '<div class="assistant-msg" data-role="assistant">思考已完成</div>',
    '<div class="thinking-process"><div class="assistant-msg" data-role="assistant">已完成尝试访问领域列表页</div></div>',
    '<div class="reasoning-content"><div class="assistant-msg" data-role="assistant">读取README</div></div>',
    '<div class="assistant-msg" data-role="assistant">这是最终的完整回答内容，应该正常显示按钮。</div>',
  ].join('');
  const { w } = setupAdapter(t, 'https://example.com/chat', html);
  const adapter = w.ChatSavorPlatform.create({
    id: 'test-thinking',
    responseSelectors: ['.assistant-msg'],
    minTextLength: 2,
  });
  const responses = adapter.getResponses();
  assert.equal(responses.length, 1);
  assert.match(responses[0].textContent, /这是最终的完整回答内容/);
});

test('kimi adapter filters out thinking/tool-call blocks while keeping real assistant reply', t => {
  const html = [
    '<div id="chat-container">',
    '  <div class="chat-content-item-assistant thinking-block">已完成在 GitHub 搜索站点开源仓库</div>',
    '  <div class="chat-content-item-assistant"><div class="tool-call">尝试获取 papernotes 仓库信息</div></div>',
    '  <div class="chat-content-item-assistant"><div class="segment-content">根据搜索结果，这里为您整理了详细说明。</div></div>',
    '</div>',
  ].join('');
  const { w } = setupAdapter(t, 'https://kimi.com/chat/123', html, 'src/content/platforms/kimi.js');
  const responses = w.ChatSavorAdapters.kimi.getResponses();
  assert.equal(responses.length, 1);
  assert.match(responses[0].textContent, /根据搜索结果/);
});

test('platform-base rejects noise-only wrappers but preserves real replies containing collapsed thinking', t => {
  const html = [
    '<div class="assistant-msg"><model-thoughts>Analyzing query...</model-thoughts></div>',
    '<div class="assistant-msg"><div class="agent-step">已完成在 GitHub 搜索</div></div>',
    '<div class="assistant-msg"><div class="thinking-process">内部思考过程</div><p>这是包含思考块的完整回答正文。</p></div>',
  ].join('');
  const { w } = setupAdapter(t, 'https://example.com/chat', html);
  const adapter = w.ChatSavorPlatform.create({
    id: 'test-noise-wrapper',
    responseSelectors: ['.assistant-msg'],
    minTextLength: 2,
  });
  const responses = adapter.getResponses();
  assert.equal(responses.length, 1);
  assert.match(responses[0].textContent, /完整回答正文/);
});

test('perplexity adapter keeps already-injected answer visible in getResponses', t => {
  const html = '<div class="answer"><div class="markdown-body">Perplexity answer<div class="ai-saver-host"></div></div></div>';
  const { w } = setupAdapter(t, 'https://www.perplexity.ai/search/1', html, 'src/content/platforms/perplexity.js');
  const responses = w.ChatSavorAdapters.perplexity.getResponses();
  assert.equal(responses.length, 1);
  assert.match(responses[0].textContent, /Perplexity answer/);
});

test('deepseek adapter skips .ds-think-content and DeepSearch paragraphs under 已思考/搜索到 header', t => {
  const html = [
    '<div class="ds-message">',
    '  <div class="ds-think-content">',
    '    <div class="ds-markdown">有监督HSI-MSI融合的最新论文，我需要并行搜索。</div>',
    '  </div>',
    '  <div class="_hashed_think_wrap">',
    '    <div class="_hashed_header">已思考（用时 9 秒）</div>',
    '    <div class="_hashed_body">',
    '      <div class="ds-markdown">搜索结果回来了，但很多不是直接相关的。</div>',
    '    </div>',
    '  </div>',
    '  <div class="_hashed_search_wrap">',
    '    <div class="_hashed_header">搜索到 62 个网页</div>',
    '    <div class="ds-markdown">我决定打开几个关键链接。</div>',
    '  </div>',
    '  <div class="ds-markdown">这是 DeepSeek 的最终正式回答内容。</div>',
    '</div>',
  ].join('');
  const { w } = setupAdapter(t, 'https://chat.deepseek.com/a/chat/s/1', html, 'src/content/platforms/deepseek.js');
  const responses = w.ChatSavorAdapters.deepseek.getResponses();
  assert.equal(responses.length, 1);
  assert.match(responses[0].textContent, /最终正式回答内容/);
});
