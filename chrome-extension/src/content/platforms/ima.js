// ChatSavor — Tencent ima.copilot (ima.qq.com) platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [class*="user-message"], [class*="question"], [class*="chat-user"]';
  window.ChatSavorPlatform.create({
    id: 'ima',
    matchHost: function (host) { return host === 'ima.qq.com' || host.slice(-11) === '.ima.qq.com'; },
    responseSelectors: [
      '[class*="answer"] .markdown-body',
      '[class*="assistant"] .markdown-body',
      '[class*="copilot"] [class*="markdown"]',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="answer-item"]', '[class*="assistant"]', '[data-role="assistant"]'],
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
