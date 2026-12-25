// ChatSavor — Zhihu Zhida (知乎直答) platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [class*="QuestionHeader"], [class*="user-message"], [class*="UserMessage"]';
  window.ChatSavorPlatform.create({
    id: 'zhida',
    matchHost: function (host) { return host === 'zhida.zhihu.com' || host.slice(-16) === '.zhida.zhihu.com'; },
    responseSelectors: [
      '[class*="AnswerContent"] .markdown-body',
      '[class*="RichContent"] .RichText',
      '.markdown-body',
      '[class*="assistant-message"]',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="AnswerItem"]', '[class*="AnswerContent"]', '[data-role="assistant"]'],
    userSelector: USER_SELECTOR,
    stopSelectors: ['[data-testid="stop-button"]', '[class*="stop-btn"]', 'button[aria-label*="停止"]'],
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (el.querySelector(USER_SELECTOR)) return false;
      var nested = el.querySelectorAll('.markdown-body, [class*="AnswerItem"]').length;
      return nested <= 1;
    },
  });
})();
