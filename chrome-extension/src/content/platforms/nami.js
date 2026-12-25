// ChatSavor — Nami AI Search (纳米 AI 搜索 n.cn) platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [class*="user-message"], [class*="question"], [class*="query-text"]';
  window.ChatSavorPlatform.create({
    id: 'nami',
    matchHost: function (host) { return host === 'n.cn' || host.slice(-5) === '.n.cn'; },
    responseSelectors: [
      '[class*="answer-content"] .markdown-body',
      '[class*="answer-item"] .markdown-body',
      '[class*="assistant"] .markdown-body',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="answer-item"]', '[class*="answer-content"]', '[data-role="assistant"]'],
    userSelector: USER_SELECTOR,
    stopSelectors: ['[data-testid="stop-button"]', '[class*="stop-btn"]', 'button[aria-label*="停止"]'],
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (el.querySelector(USER_SELECTOR)) return false;
      var nested = el.querySelectorAll('.markdown-body, [class*="answer-item"]').length;
      return nested <= 1;
    },
  });
})();
