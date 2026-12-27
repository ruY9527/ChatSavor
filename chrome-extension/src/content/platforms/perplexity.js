// ChatSavor — Perplexity platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'perplexity',
    matchHost: function (host) { return host === 'perplexity.ai' || host.slice(-14) === '.perplexity.ai'; },
    responseSelectors: [
      '[class*="answer"] [class*="markdown"]',
      '[class*="answer"] .prose',
      '[class*="answer"] [class*="response"]',
      '[class*="Answer"]',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['[class*="answer"]', '[class*="Answer"]', '[data-role="assistant"]'],
    userSelector: '[data-role="user"], [data-message-author-role="user"], [class*="user-message"], [class*="question"]',
    stopSelectors: ['[data-testid="stop-button"]', 'button[aria-label*="Stop"]', 'button[aria-label*="stop"]'],
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (!el || !el.querySelector) return true;
      return !el.querySelector('[data-role="user"], [data-message-author-role="user"], [class*="user-message"]');
    },
  });
})();
