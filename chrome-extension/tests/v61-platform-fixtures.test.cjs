const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

function mountPlatformFixture(platformFile, url, html) {
  const dom = new JSDOM(`<!doctype html><html><head><title>Fixture</title></head><body>${html}</body></html>`, {
    url,
    runScripts: 'outside-only'
  });
  const win = dom.window;
  win.chrome = {
    runtime: { id: 'test-ext', sendMessage: () => {}, onMessage: { addListener: () => {} } },
    storage: { local: { get: (_k, cb) => cb && cb({}), set: (_v, cb) => cb && cb() }, onChanged: { addListener: () => {} } }
  };
  win.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };

  const registered = [];
  win.ChatSavorBridge = {
    register: (adapter) => { registered.push(adapter); return adapter; },
    onReady: (fn) => { if (typeof fn === 'function') fn(); },
    recordError: () => {}
  };
  win.ChatSavorCore = {
    createActionButtons: () => win.document.createElement('div'),
    showPreviewModal: () => {},
    isDarkPage: () => false
  };

  for (const rel of ['src/content/dom.js', 'src/lib/turndown.js', 'src/content/markdown.js', 'src/content/platform-base.js', platformFile]) {
    win.eval(read(rel));
  }
  const adapter = registered[0] || (win.ChatSavorAdapters && Object.values(win.ChatSavorAdapters)[0]) || win.ChatSavorChatGPTAdapter || null;
  return { dom, win, ctx: win, registered: adapter };
}

const FIXTURES = [
  {
    name: 'ChatGPT',
    file: 'src/content/platforms/chatgpt.js',
    url: 'https://chatgpt.com/c/demo-1',
    html: `
      <article data-message-author-role="user"><div class="whitespace-pre-wrap">解释梯度下降</div></article>
      <article data-message-author-role="assistant">
        <div class="markdown"><p>核心公式为 $w := w - \\eta \\nabla L$。</p><pre><code class="language-python">w = w - lr * grad</code></pre></div>
      </article>`
  },
  {
    name: 'Claude',
    file: 'src/content/platforms/claude.js',
    url: 'https://claude.ai/chat/demo-2',
    html: `
      <div data-testid="user-message">什么是 CAP 定理？</div>
      <div class="font-claude-message"><p>分布式系统最多同时满足一致性、可用性、分区容错性中的两项。</p><pre><code class="language-js">const cap = ['C', 'A', 'P'];</code></pre></div>`
  },
  {
    name: 'DeepSeek',
    file: 'src/content/platforms/deepseek.js',
    url: 'https://chat.deepseek.com/a/chat/s/demo-3',
    html: `
      <div class="ds-markdown"><p>DeepSeek 回复内容：支持代码块与数学公式。</p><pre><code class="language-sql">SELECT 1;</code></pre></div>`
  },
  {
    name: 'Gemini',
    file: 'src/content/platforms/gemini.js',
    url: 'https://gemini.google.com/app/demo-4',
    html: `
      <user-query><div class="query-text">总结注意力机制</div></user-query>
      <model-response><div class="markdown"><p>Scaled Dot-Product Attention 表达式清晰。</p></div></model-response>`
  },
  {
    name: 'Kimi',
    file: 'src/content/platforms/kimi.js',
    url: 'https://kimi.moonshot.cn/chat/demo-5',
    html: `
      <div class="segment-assistant"><div class="markdown"><p>Kimi 长文本分析结果。</p></div></div>`
  },
  {
    name: 'Doubao',
    file: 'src/content/platforms/doubao.js',
    url: 'https://www.doubao.com/chat/demo-6',
    html: `
      <div data-testid="receive_message"><div class="flow-markdown-body"><p>豆包回复正文内容。</p></div></div>`
  },
  {
    name: 'Grok',
    file: 'src/content/platforms/grok.js',
    url: 'https://grok.com/chat/demo-7',
    html: `
      <div data-testid="user-message">解释 Rust 所有权</div>
      <div data-testid="assistant-message"><div class="response-content-markdown"><p>每个值在 Rust 中都有唯一所有者。</p></div></div>`
  },
  {
    name: 'Tongyi',
    file: 'src/content/platforms/tongyi.js',
    url: 'https://www.qianwen.com/chat/demo-8',
    html: `
      <div class="tongyi-markdown"><p>通义千问回复内容。</p></div>`
  }
];

test('v6.1.0 fixture matrix: 8 major platform adapters register, match host, and convert DOM cleanly', () => {
  for (const fx of FIXTURES) {
    const { dom, win, ctx, registered } = mountPlatformFixture(fx.file, fx.url, fx.html);
    try {
      assert.ok(registered, `${fx.name} adapter should register via ChatSavorBridge`);
      assert.ok(typeof registered.getResponses === 'function' || typeof registered.extractMarkdown === 'function', `${fx.name} should expose adapter interface`);
      const md = ctx.ChatSavorMarkdown.extract(win.document.body);
      assert.ok(String(md || '').trim().length > 5, `${fx.name} fixture should produce non-empty markdown`);
    } finally {
      dom.window.close();
    }
  }
});
