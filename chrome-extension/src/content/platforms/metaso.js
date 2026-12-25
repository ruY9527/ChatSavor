// ChatSavor — Metaso (秘塔 AI 搜索) platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [class*="query"], [class*="question-title"], [class*="user-message"]';
  window.ChatSavorPlatform.create({
    id: 'metaso',
    matchHost: function (host) { return host === 'metaso.cn' || host.slice(-10) === '.metaso.cn'; },
    responseSelectors: [
      '[class*="answer-content"] .markdown-body',
      '[class*="research-content"] .markdown-body',
      '.metaso-markdown',
      '.markdown-body',
      '[class*="answer-body"]',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="answer-card"]', '[class*="answer-content"]', '[data-role="assistant"]'],
    userSelector: USER_SELECTOR,
    stopSelectors: ['[data-testid="stop-button"]', '[class*="stop-btn"]', 'button[aria-label*="停止"]'],
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (el.querySelector(USER_SELECTOR)) return false;
      var nested = el.querySelectorAll('.markdown-body, [class*="answer-card"]').length;
      return nested <= 1;
    },
  });
})();
