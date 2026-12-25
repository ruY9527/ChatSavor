// ChatSavor — Tongyi platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [data-message-author-role="user"], [class*="user-message"], [class*="question-item"], [class*="human"]';
  window.ChatSavorPlatform.create({
    id: 'tongyi',
    matchHost: function (host) {
      return host === 'tongyi.aliyun.com' || host.slice(-18) === '.tongyi.aliyun.com' ||
        host === 'qianwen.com' || host.slice(-12) === '.qianwen.com';
    },
    responseSelectors: [
      '.answer-common-card .qk-markdown',
      '.markdown-pc-special-class .qk-markdown',
      '.qk-markdown',
      '.markdown-pc-special-class',
      '[class*="answerItem"] [class*="markdown"]',
      '[class*="assistant"] .markdown-body',
      '.tongyi-markdown',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['.answer-common-card', '[class*="message-card"]', '[data-role="assistant"]', '[class*="answerItem"]', '[class*="assistant"]'],
    userSelector: USER_SELECTOR,
    stopSelectors: ['[data-testid="stop-button"]', '[class*="stopBtn"]', 'button[aria-label*="停止"]'],
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (el.querySelector(USER_SELECTOR)) return false;
      var nested = el.querySelectorAll('.qk-markdown, .markdown-body, [class*="answerItem"], .answer-common-card').length;
      return nested <= 1;
    },
  });
})();
