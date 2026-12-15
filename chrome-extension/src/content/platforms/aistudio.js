// ChatSavor — Google AI Studio platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'aistudio',
    matchHost: function (host) { return host === 'aistudio.google.com' || host.slice(-20) === '.aistudio.google.com'; },
    responseSelectors: [
      '[data-role="assistant"] .markdown',
      '[class*="response"] [class*="markdown"]',
      'ms-chat-turn [class*="content"]',
      '[class*="model-response"]',
      '.markdown-body',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['ms-chat-turn', '[class*="model-response"]', '[data-role="assistant"]'],
    userSelector: '[data-role="user"], [class*="user-message"], [class*="human"]',
    minTextLength: 2,
    extractThinking: function (el) {
      var scope = (el.closest && el.closest('ms-chat-turn, [class*="model-response"], [data-role="assistant"]')) || el;
      var node = scope && scope.querySelector ? scope.querySelector('[class*="thought"], [class*="thinking"], [class*="reasoning"]') : null;
      return node ? (node.textContent || '').trim() : '';
    },
    extractReply: function (el, ctx) {
      var clone = ctx.dom && typeof ctx.dom.clone === 'function' ? ctx.dom.clone(el) : el.cloneNode(true);
      var thinkingNodes = clone.querySelectorAll ? Array.from(clone.querySelectorAll('[class*="thought"], [class*="thinking"], [class*="reasoning"]')) : [];
      var topThinking = ctx.removeNested ? ctx.removeNested(thinkingNodes) : thinkingNodes;
      var thinking = topThinking.map(function (n) { return (n.textContent || '').trim(); }).filter(Boolean).join('\n\n');
      thinkingNodes.forEach(function (n) { n.remove(); });
      var res = ctx.core.extractMarkdown(clone);
      if (res && thinking) res.thinking = thinking;
      return res;
    },
    isLikelyResponse: function (el) {
      if (el.querySelector('[data-role="user"], [class*="user-message"]')) return false;
      return el.querySelectorAll('.markdown-body, [class*="model-response"]').length <= 1;
    },
  });
})();
