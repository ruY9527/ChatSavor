// ChatSavor — Gemini platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'gemini',
    matchHost: function (host) { return host === 'gemini.google.com'; },
    responseSelectors: [
      'model-response',
      '.chat-history model-response',
      'infinite-scroller model-response',
      'model-response message-content',
      'model-response .response-container-content',
      'model-response .model-response-text',
    ],
    userSelector: 'user-query, .query-content',
    resolveWrapper: function (el) { return el.closest('model-response') || el; },
    extractReply: function (el, ctx) {
      var res = ctx.core.extractMarkdown(el);
      var isUserEl = (el.matches && el.matches('user-query, .query-content')) || (el.closest && el.closest('user-query, .query-content'));
      if (!isUserEl) {
        var canvas = document.querySelector('immersive-panel, [data-testid="canvas-panel"], [class*="canvas-panel"]');
        if (canvas && !el.contains(canvas) && ctx.isVisible(canvas)) {
          var responses = typeof ctx.getResponses === 'function' ? ctx.getResponses() : [];
          var lastResp = responses.length ? responses[responses.length - 1] : null;
          var isTargetReply = !lastResp || lastResp === el || (lastResp.contains && lastResp.contains(el)) || (el.contains && el.contains(lastResp));
          if (isTargetReply) {
            var side = ctx.core.extractMarkdown(canvas);
            if (side && side.markdown && res && res.markdown && res.markdown.indexOf(side.markdown.slice(0, 60)) === -1) {
              res = { markdown: res.markdown + '\n\n---\n\n### Canvas\n\n' + side.markdown };
            }
          }
        }
      }
      return res;
    },
    minTextLength: 2,
    stopTokens: ['stop response', 'stop generating', '停止生成', '停止输出', '停止回答', '停止回应'],
  });
})();
