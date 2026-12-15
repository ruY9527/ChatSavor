// ChatSavor — Google NotebookLM platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'notebooklm',
    matchHost: function (host) { return host === 'notebooklm.google.com'; },
    responseSelectors: [
      'chat-message[role="assistant"] .message-text-content',
      '.to-user-container .message-text-content',
      '[data-message-author="model"]',
      '.chat-panel .response-container',
    ],
    userSelector: '.from-user-container, [data-message-author="user"], chat-message[role="user"]',
    minTextLength: 2,
    stopTokens: ['stop generating', 'stop response', '停止生成', '停止回答'],
  });
})();
