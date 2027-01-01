const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');

const extRoot = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(extRoot, rel), 'utf8');

test('v6.4.0: local-ai supports Scheme A loopback AND Scheme B BYOK HTTPS with Bearer header', async () => {
  const ctx = { URL, AbortController, setTimeout, clearTimeout, console };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/local-ai.js'), ctx);
  const ai = ctx.ChatSavorLocalAI;

  // Scheme A: non-loopback rejected for ollama
  const localReject = await ai.chatCompletion('hi', { enabled: true, provider: 'ollama', baseUrl: 'https://api.openai.com' });
  assert.equal(localReject.ok, false);
  assert.equal(localReject.error, 'ENDPOINT_NOT_LOCAL');

  // Scheme B: HTTP non-loopback rejected for BYOK
  const httpReject = await ai.chatCompletion('hi', { enabled: true, provider: 'byok', baseUrl: 'http://api.openai.com', apiKey: 'sk-test' });
  assert.equal(httpReject.ok, false);
  assert.equal(httpReject.error, 'BYOK_ENDPOINT_REQUIRES_HTTPS');

  // Scheme B: missing API key rejected
  const keyReject = await ai.chatCompletion('hi', { enabled: true, provider: 'byok', baseUrl: 'https://api.openai.com', apiKey: '' });
  assert.equal(keyReject.ok, false);
  assert.equal(keyReject.error, 'API_KEY_REQUIRED');

  // Scheme B: HTTPS + Bearer token calls OpenAI-compatible endpoint
  let captured = null;
  const mockFetch = async (url, init) => {
    captured = { url, init };
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: '# 演示标题\n\n## 第一页\n- 要点 1' } }] })
    };
  };
  const okRes = await ai.chatCompletion('生成PPT', {
    enabled: true,
    provider: 'byok',
    baseUrl: 'https://api.example.com/v1',
    model: 'gpt-4o-mini',
    apiKey: 'sk-demo-key'
  }, { fetch: mockFetch });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.provider, 'byok');
  assert.equal(captured.url, 'https://api.example.com/v1/chat/completions');
  assert.equal(captured.init.headers.Authorization, 'Bearer sk-demo-key');
});

test('v6.4.0: ai-pptx builds outline (AI + offline fallback), strips fences, and exports real PPTX blob', async () => {
  const ctx = { URL, Blob, Uint8Array, DataView, TextEncoder, AbortController, setTimeout, clearTimeout, console };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  vm.runInNewContext(read('src/lib/zip.js'), ctx);
  vm.runInNewContext(read('src/lib/pptx-builder.js'), ctx);
  vm.runInNewContext(read('src/lib/local-ai.js'), ctx);
  vm.runInNewContext(read('src/lib/ai-pptx.js'), ctx);

  const api = ctx.ChatSavorAiPptx;
  assert.equal(api.sanitizeOutlineMarkdown('```markdown\n# 标题\n## 页1\n- A\n```'), '# 标题\n## 页1\n- A');
  assert.equal(api.countSlides('# 标题\n\n## 页1\n- A\n\n## 页2\n- B'), 3);

  // Offline fallback when AI disabled
  const fb = await api.generateOutline('# 核心议题\n\n## 背景\n说明背景内容。\n\n## 方案\n说明方案。', { enabled: false }, { slideCount: 6, title: '方案汇报' });
  assert.equal(fb.ok, true);
  assert.equal(fb.usedAi, false);
  assert.match(fb.outline, /^# 方案汇报/);

  // Export real editable .pptx
  const exported = api.exportPptx(fb.outline, { theme: 'academic', title: '方案汇报' });
  assert.ok(exported.blob && exported.blob.size > 500);
  assert.match(exported.filename, /\.pptx$/);
});

test('v6.4.0: modal-ai-pptx opens Shadow DOM editor, generates outline, and triggers download', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const downloaded = [];
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    Blob: dom.window.Blob,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
    Uint8Array, DataView, TextEncoder, AbortController, setTimeout, clearTimeout, console
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/zip.js'), ctx);
  vm.runInNewContext(read('src/lib/pptx-builder.js'), ctx);
  vm.runInNewContext(read('src/lib/local-ai.js'), ctx);
  vm.runInNewContext(read('src/lib/ai-pptx.js'), ctx);
  vm.runInNewContext(read('src/content/modal-ai-pptx.js'), ctx);

  const handle = ctx.ChatSavorAiPptxModal.open('# 测试主题\n\n第一段内容。\n\n第二段内容。', {
    title: '测试演示',
    aiConfig: { enabled: false },
    onDownload: (blob, fn) => downloaded.push({ size: blob.size, fn })
  });
  await new Promise((r) => setTimeout(r, 20));
  const editor = handle.shadow.querySelector('.ai-pptx-editor');
  assert.ok(editor && editor.value.includes('# 测试演示'));
  handle.shadow.querySelector('.ai-pptx-export-pptx').click();
  assert.equal(downloaded.length, 1);
  assert.match(downloaded[0].fn, /\.pptx$/);
  handle.close();
});

test('v6.4.0 audit contracts: background/popup parse JSON-string prefs, handle workflow menus & open options via message', () => {
  const bg = read('src/background.js');
  assert.match(bg, /function parsePrefsValue\(/);
  assert.match(bg, /parsePrefsValue\(res && res\.prefs\)/);
  assert.match(bg, /CHATSAVOR_OPEN_OPTIONS/);
  assert.match(bg, /indexOf\('chatsavor-wf-'\) === 0/);

  const popup = read('src/popup/controller.js');
  assert.match(popup, /JSON\.parse\(res\.prefs/);

  const modal = read('src/content/modal-ai-pptx.js');
  assert.match(modal, /type:\s*'CHATSAVOR_OPEN_OPTIONS'/);

  // Dead-UI audit guards
  assert.match(read('src/options/options.html'), /<button[^>]+id="kbStatPlatformsCard"/);
  assert.match(read('src/options/options.js'), /kbStatPlatformsCard/);
  assert.match(read('src/popup/popup.html'), /id="popup-quick-workflows"/);
});

test('v6.4.0: ✨ AI PPT entry points are visible in SidePanel primary bar, Preview Modal, and Context Menu', () => {
  const spHtml = read('src/sidepanel/sidepanel.html');
  const moreIdx = spHtml.indexOf('id="sp-more-exports"');
  const aiBtnIdx = spHtml.indexOf('id="sp-export-ai-pptx"');
  assert.ok(aiBtnIdx > 0 && aiBtnIdx < moreIdx, '✨ AI PPT button should be in the primary visible bar before #sp-more-exports');

  const coreJs = read('src/content/core.js');
  assert.match(coreJs, /makeBtn\('✨ AI PPT'/);
  assert.match(coreJs, /runWithModules\('ai-pptx'/);

  const bgJs = read('src/background.js');
  assert.match(bgJs, /chatsavor-ai-pptx-selection/);
  assert.match(bgJs, /使用 ChatSavor AI 生成 PPT/);
});

test('v6.4.0: Options separates Local AI and BYOK Cloud Key tabs independently', () => {
  const optsHtml = read('src/options/options.html');
  assert.match(optsHtml, /id="aiModeTabLocal"/);
  assert.match(optsHtml, /id="aiModeTabByok"/);
  assert.match(optsHtml, /id="aiPanelLocal"/);
  assert.match(optsHtml, /id="aiPanelByok"/);
  for (const preset of ['openai', 'deepseek', 'qwen', 'siliconflow', 'zhipu', 'moonshot', 'openrouter', 'gemini', 'custom']) {
    assert.match(optsHtml, new RegExp(`data-preset="${preset}"`), `missing BYOK preset: ${preset}`);
  }
  assert.match(optsHtml, /id="toggleByokKeyVis"/);
  assert.match(optsHtml, /id="clearByokKeyBtn"/);
  assert.match(optsHtml, /id="byokTimeoutSec"/);
  assert.match(optsHtml, /id="byokTemperature"/);
  assert.match(optsHtml, /id="aiDetectedModels"/);
});

test('v6.4.0: modal-ai-pptx supports blank free-input mode and topic-only AI prompt', async () => {
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const ctx = {
    window: dom.window,
    document: dom.window.document,
    Blob: dom.window.Blob,
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
    Uint8Array, DataView, TextEncoder, AbortController, setTimeout, clearTimeout, console
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(read('src/lib/zip.js'), ctx);
  vm.runInNewContext(read('src/lib/pptx-builder.js'), ctx);
  vm.runInNewContext(read('src/lib/local-ai.js'), ctx);
  vm.runInNewContext(read('src/lib/ai-pptx.js'), ctx);
  vm.runInNewContext(read('src/content/modal-ai-pptx.js'), ctx);

  const topicPrompt = ctx.ChatSavorAiPptx.buildOutlinePrompt('2027 年 AI Agent 趋势', { slideCount: 8 });
  assert.match(topicPrompt, /演示主题/);

  // Strips Obsidian callout markers from heuristic offline outline
  const cleanFb = ctx.ChatSavorAiPptx.buildHeuristicOutline('> [!question] 提问\n> 问题正文\n\n## 结论\n> 要点一', { title: '清理测试' });
  assert.doesNotMatch(cleanFb, /\[!question\]/);

  // Open with empty string -> lands directly on source input tab
  const handle = ctx.ChatSavorAiPptxModal.open('', {
    aiConfig: { enabled: true, activeMode: 'byok', provider: 'byok', model: 'deepseek-chat' }
  });
  assert.equal(handle.shadow.querySelector('.ai-pptx-panel-source').hidden, false);
  assert.match(handle.shadow.querySelector('.mode-pill').textContent, /云端 BYOK · deepseek-chat/);
  handle.shadow.querySelector('.ai-pptx-source-editor').value = '2027 年 AI Agent 趋势\n\n落地案例汇总。';
  await handle.regenerate();
  assert.equal(handle.shadow.querySelector('.ai-pptx-panel-outline').hidden, false);
  assert.ok(handle.shadow.querySelector('.ai-pptx-editor').value.length > 10);
  handle.close();
});

test('v6.4.0 audit contracts: background/popup parse JSON-string prefs, handle workflow menus & open options via message', () => {
  const bg = read('src/background.js');
  assert.match(bg, /function parsePrefsValue\(/);
  assert.match(bg, /parsePrefsValue\(res && res\.prefs\)/);
  assert.match(bg, /CHATSAVOR_OPEN_OPTIONS/);
  assert.match(bg, /indexOf\('chatsavor-wf-'\) === 0/);

  const popup = read('src/popup/controller.js');
  assert.match(popup, /JSON\.parse\(res\.prefs/);

  const modal = read('src/content/modal-ai-pptx.js');
  assert.match(modal, /type:\s*'CHATSAVOR_OPEN_OPTIONS'/);

  // Dead-UI audit guards
  assert.match(read('src/options/options.html'), /<button[^>]+id="kbStatPlatformsCard"/);
  assert.match(read('src/options/options.js'), /kbStatPlatformsCard/);
  assert.match(read('src/popup/popup.html'), /id="popup-quick-workflows"/);
});
