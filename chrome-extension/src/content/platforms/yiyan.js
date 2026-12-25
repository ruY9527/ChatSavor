// ChatSavor — Yiyan / Wenxiaoyan (文心一言) platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [class*="user-message"], [class*="question"], [class*="chat-user"]';
  window.ChatSavorPlatform.create({
    id: 'yiyan',
    matchHost: function (host) { return host === 'yiyan.baidu.com' || host.slice(-16) === '.yiyan.baidu.com'; },
    responseSelectors: [
      '[class*="answer-item"] .custom-html',
      '[class*="dialogue-answer"] .markdown-body',
      '[class*="assistant"] .markdown-body',
      '.custom-html',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="answer-item"]', '[class*="dialogue-answer"]', '[data-role="assistant"]'],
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
