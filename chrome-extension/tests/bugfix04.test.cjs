const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));

function grokPage(t) {
  const dom = new JSDOM('<!doctype html><html><head><title>X</title></head><body><main><div class="message-bubble"><div class="response-content-markdown">Grok answer</div></div></main></body></html>', {
    url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 200, height: 20 }] : []; };
  let now = 1000, id = 0;
  const timers = new Map();
  window.Date.now = () => now;
  window.setTimeout = (cb, d) => { const i = ++id; timers.set(i, { cb, at: now + d }); return i; };
  window.setInterval = (cb, d) => { const i = ++id; timers.set(i, { cb, at: now + d, repeat: d }); return i; };
  window.clearTimeout = window.clearInterval = i => timers.delete(i);
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js') continue;
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  function advance(ms) {
    const target = now + ms;
    while (true) {
      const next = [...timers.entries()].filter(([, x]) => x.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [key, timer] = next;
      now = timer.at;
      timers.delete(key);
      if (timer.repeat) timers.set(key, { ...timer, at: now + timer.repeat });
      timer.cb();
    }
    now = target;
  }
  return { window, document: window.document, advance };
}

test('BUG-04 grok mounts on x.com/home but exposes no replies and injects no buttons', t => {
  const p = grokPage(t);
  p.window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/grok.js'), 'utf8'));
  const adapter = p.window.ChatSavorAdapters.grok;
  assert.ok(adapter, 'grok must mount on x.com so it can observe SPA route changes');
  assert.equal(adapter.getResponses().length, 0, 'no replies on the inactive /home route');
  assert.equal(p.document.querySelectorAll('.ai-saver-host').length, 0);
});

test('BUG-04 SPA transition from home to grok route activates without popstate', async t => {
  const p = grokPage(t);
  // Mount the adapter while on /home (isActiveRoute=false).
  p.window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/grok.js'), 'utf8'));
  const adapter = p.window.ChatSavorAdapters.grok;
  assert.ok(adapter, 'grok adapter mounted even on inactive route');
  assert.equal(adapter.getResponses().length, 0, 'no replies on x.com/home');
  assert.equal(p.document.querySelectorAll('.ai-saver-host').length, 0);
  // history.pushState fires NO popstate/hashchange — only periodic scan can detect it.
  p.window.history.pushState({}, '', '/i/grok');
  p.advance(5200);
  assert.equal(adapter.getResponses().length, 1, 'route now active, reply recognized');
  assert.ok(p.document.querySelectorAll('.ai-saver-host').length >= 1, 'button injected after SPA nav');
});

test('Grok 2026 DOM (data-testid assistant-message / user-message) injects button and strips trace/footer/sr-heading', t => {
  const html = `<!doctype html><html><head><title>Grok</title></head><body>
    <div data-testid="chat-transcript-scroller" role="log">
      <div class="grok-turn">
        <div data-testid="user-message" role="article" class="grok-user">
          <h2>你</h2>
          <span>Explain HSI-MSI fusion</span>
          <div data-testid="user-message-actions"><button data-testid="user-message-action-copy">复制消息</button></div>
        </div>
      </div>
      <div class="grok-turn">
        <div data-testid="assistant-message" role="article" class="grok-assistant">
          <h2>Grok</h2>
          <div data-testid="conversation-trace-slot">
            <div data-testid="conversation-trace">
              <div data-testid="conversation-thought">
                <button data-testid="conversation-thought-toggle">已思考 5 秒</button>
                <p>Internal reasoning step</p>
              </div>
              <div data-testid="conversation-trace-divider" role="separator"></div>
            </div>
          </div>
          <div class="sd:space-y-4">
            <h3>有监督 HSI-MSI 融合建议</h3>
            <p>使用多模态残差扩散模型。</p>
          </div>
          <div data-testid="response-footer-actions">
            <button data-testid="conversation-response-sources">20 个来源</button>
            <button aria-label="复制响应">复制</button>
          </div>
        </div>
      </div>
    </div>
  </body></html>`;
  const dom = new JSDOM(html, {
    url: 'https://grok.com/c/test-chat', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.HTMLElement.prototype.getClientRects = function () { return this.isConnected ? [{ width: 400, height: 40 }] : []; };
  for (const script of require('./helpers/content-scripts.cjs')(manifest)) {
    if (script === 'src/content/content.js') continue;
    window.eval(fs.readFileSync(path.join(root, script), 'utf8'));
  }
  window.eval(fs.readFileSync(path.join(root, 'src/content/platforms/grok.js'), 'utf8'));
  const adapter = window.ChatSavorAdapters.grok;
  assert.ok(adapter, 'grok adapter mounted on grok.com');
  const responses = adapter.getResponses();
  assert.equal(responses.length, 1, 'should detect data-testid="assistant-message"');
  adapter.scan(true);
  assert.equal(window.document.querySelectorAll('.ai-saver-host').length, 1, 'should inject save button after assistant-message');

  const extracted = adapter.extractMarkdown(responses[0]);
  assert.ok(extracted && extracted.markdown.includes('有监督 HSI-MSI 融合建议'), 'should keep main answer heading');
  assert.ok(extracted.markdown.includes('多模态残差扩散模型'), 'should keep main answer body');
  assert.ok(!extracted.markdown.includes('## Grok'), 'should strip visually-hidden speaker heading');
  assert.ok(!extracted.markdown.includes('Internal reasoning step'), 'should exclude trace/thought from main markdown');
  assert.ok(!extracted.markdown.includes('20 个来源'), 'should exclude footer actions');
  assert.equal(extracted.thinking, 'Internal reasoning step', 'should extract thinking separately');

  const question = adapter.getQuestionForReply(responses[0]);
  assert.equal(question, 'Explain HSI-MSI fusion', 'should extract clean user question without sr heading or actions');
});
