// ChatSavor — DeepSeek platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var THINKING_SEL = '.ds-thinking-content';
  window.ChatSavorPlatform.create({
    id: 'deepseek',
    matchHost: function (host) { return host === 'deepseek.com' || host.slice(-13) === '.deepseek.com'; },
    responseSelectors: ['.ds-markdown--block', '.ds-markdown', '.markdown-body'],
    userSelector: '[data-role="user"], [data-message-author-role="user"], [class*="user-message"]',
    minTextLength: 2,
    isLikelyResponse: function (el) { return !el.closest(THINKING_SEL); },
    extractThinking: function (el) {
      var parent = el.parentElement;
      var node = parent ? parent.querySelector(THINKING_SEL) : null;
      if (!node && parent && parent.parentElement) node = parent.parentElement.querySelector(THINKING_SEL);
      return node ? (node.textContent || '').trim() : '';
    },
    stopTokens: ['停止生成', '停止回答', '停止输出', 'stop generating', 'stop response'],
    stopSelectors: ['[data-testid="stop-button"]', '[aria-label*="停止生成"]', '[aria-label*="Stop generating"]', '[title*="停止生成"]'],
    findResponses: function (ctx) {
      var w = window;
      var base = ctx.dom || w.ChatSavorDOM;
      var userSel = '[data-role="user"], [data-message-author-role="user"], [class*="user-message"]';
      var exclSel = '.ai-saver-host, .ai-saver-modal-host, .ai-saver-launcher-host, .ai-saver-rulepicker-host, .ai-saver-minimap-host, .ai-saver-highlight-popover-host, form, footer, nav, aside, textarea, input, select, [contenteditable="true"], [role="textbox"], [class*="composer"], [class*="input"]';
      function allowed(el) {
        if (!el || !ctx.isVisible(el)) return false;
        if (el.closest && (el.closest(THINKING_SEL) || el.closest(userSel) || el.closest(exclSel))) return false;
        if (el.matches && (el.matches(userSel) || el.matches(exclSel))) return false;
        return ctx.getText(el).length >= 2;
      }
      var structural = [];
      var thinkingEls = (base ? base.queryAll(THINKING_SEL) : Array.from(document.querySelectorAll(THINKING_SEL)));
      var seen = new Set();
      thinkingEls.forEach(function (thinkingEl) {
        var parent = thinkingEl.parentElement;
        if (!parent) return;
        function collect(scope) {
          Array.from(scope.children).forEach(function (child) {
            if (child === thinkingEl || child === parent || seen.has(child)) return;
            if (!allowed(child)) return;
            seen.add(child);
            structural.push(child);
          });
        }
        collect(parent);
        if (parent.parentElement) collect(parent.parentElement);
      });
      var selectors = ['.ds-markdown--block', '.ds-markdown', '.markdown-body'];
      for (var i = 0; i < selectors.length; i++) {
        var nodes = base ? base.queryAll(selectors[i]) : Array.from(document.querySelectorAll(selectors[i]));
        var normalized = nodes.filter(allowed);
        if (normalized.length) return ctx.removeNested(ctx.deduplicate(normalized));
      }
      return ctx.removeNested(ctx.deduplicate(structural));
    },
  });
})();
