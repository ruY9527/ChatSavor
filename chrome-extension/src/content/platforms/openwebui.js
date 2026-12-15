// ChatSavor — Built-in zero-config adapter for self-hosted Open WebUI & LobeChat instances
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'openwebui',
    matchHost: function () {
      try {
        return !!(document.querySelector('#response-content-container, .chat-assistant, [data-testid="lobe-chat-message-assistant"], #chat-input-container, [class*="open-webui"], script[src*="open-webui"]') ||
          document.querySelector('meta[name="application-name"][content*="Open WebUI" i], meta[name="application-name"][content*="LobeChat" i]') ||
          /\b(?:open\s*webui|lobechat)\b/i.test(document.title || ''));
      } catch (ignored) { return false; }
    },
    responseSelectors: [
      '#response-content-container',
      '.chat-assistant .markdown-prose',
      '.chat-assistant',
      '[data-testid="lobe-chat-message-assistant"]',
    ],
    userSelector: '.chat-user, [data-testid="lobe-chat-message-user"]',
    minTextLength: 2,
    stopTokens: ['stop generating', 'stop response', '停止生成', '停止回答'],
  });
})();
