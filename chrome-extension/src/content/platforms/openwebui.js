// ChatSavor — Built-in zero-config adapter for self-hosted Open WebUI & LobeChat instances
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'openwebui',
    matchHost: function () {
      try {
        return !!(document.querySelector('#response-content-container, .chat-assistant, [data-testid="lobe-chat-message-assistant"]') ||
          document.querySelector('meta[name="application-name"][content*="Open WebUI" i], meta[name="application-name"][content*="LobeChat" i]'));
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
    stopTokens: ['stop', '停止生成'],
  });
})();
