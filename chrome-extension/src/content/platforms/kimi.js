// ChatSavor — Kimi platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'kimi',
    matchHost: function (host) {
      return host === 'kimi.com' || host.slice(-9) === '.kimi.com' ||
        host === 'kimi.moonshot.cn' || host.slice(-17) === '.kimi.moonshot.cn';
    },
    getChatRoot: function () { return document.querySelector('#chat-container') || document.querySelector('.chat-page') || document; },
    responseSelectors: [
      '#chat-container .chat-content-item-assistant',
      '#chat-container .chat-content-item:not(.is-self) .segment-content',
      '#chat-container .chat-content-item:not(.is-self) .text-content',
      '#chat-container .claw-segment:not(.is-self) .segment-content',
      '#chat-container .markdown-body',
      '#chat-container [class*="markdown"]',
      '#chat-container [class*="assistant"] [class*="content"]',
      '#chat-container [class*="assistant"] [class*="message"]',
      '#chat-container [class*="answer"] [class*="content"]',
      '#chat-container [class*="bot"] [class*="content"]',
      '.chat-page .chat-content-item-assistant',
      '.chat-page .markdown-body',
    ],
    turnSelectors: [
      '#chat-container .chat-content-item-assistant',
      '#chat-container .chat-content-item:not(.is-self)',
      '#chat-container .claw-segment:not(.is-self):not(.segment-user)',
      '#chat-container [data-role="assistant"]',
      '.chat-page .chat-content-item-assistant',
      '.chat-page [data-role="assistant"]',
    ],
    userSelector: '.is-self, .segment-user, .chat-content-item-user, [data-role="user"], [data-testid*="user"]',
    stopSelectors: ['[data-testid="stop-button"]', '[class*="stop-btn"]', 'button[aria-label*="停止"]'],
    extractThinking: function (el) {
      var scope = el.closest('.chat-content-item-assistant') || el;
      var node = scope.querySelector ? scope.querySelector('[class*="thinking"], [class*="reasoning"], .ds-thinking-content') : null;
      return node ? (node.textContent || '').trim() : '';
    },
    extractReply: function (el, ctx) {
      var clone = ctx.dom && typeof ctx.dom.clone === 'function' ? ctx.dom.clone(el) : el.cloneNode(true);
      var thinkingNodes = clone.querySelectorAll ? Array.from(clone.querySelectorAll('[class*="thinking"], [class*="reasoning"], .ds-thinking-content')) : [];
      var topThinking = ctx.removeNested ? ctx.removeNested(thinkingNodes) : thinkingNodes;
      var thinking = topThinking.map(function (n) { return (n.textContent || '').trim(); }).filter(Boolean).join('\n\n');
      thinkingNodes.forEach(function (n) { n.remove(); });
      var res = ctx.core.extractMarkdown(clone);
      if (res && thinking) res.thinking = thinking;
      return res;
    },
    minTextLength: 2,
    isLikelyResponse: function (el) {
      if (!el || !el.closest) return true;
      var noiseSel = '[class*="thinking"], [class*="reasoning"], .ds-thinking-content, [class*="tool-call"], [class*="tool-use"], [class*="tool-status"], [class*="search-step"]';
      if (el.closest(noiseSel)) return false;
      if (el.querySelector && el.querySelector(noiseSel)) {
        var clone = el.cloneNode(true);
        clone.querySelectorAll(noiseSel).forEach(function (n) { n.remove(); });
        if ((clone.textContent || '').trim().length < 2) return false;
      }
      return true;
    },
    excludedSelector: '.ai-saver-host, .ai-saver-modal-host, .ai-saver-launcher-host, .ai-saver-minimap-host, .ai-saver-highlight-popover-host, form, footer, nav, aside, textarea, [contenteditable="true"], [role="textbox"], [class*="composer"], [class*="input"]',
  });
})();
