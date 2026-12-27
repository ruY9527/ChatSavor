// ChatSavor — DeepSeek platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var THINKING_SEL = '.ds-think-content, .ds-thinking-content, [class*="ds-think"], [class*="think-content"], [class*="thinking"]';
  var THINK_HEADER_RE = /^(?:已思考|已深度思考|正在思考|思考中|思考已完成|搜索到\s*\d+\s*个网页|浏览\s*\d+\s*个页面|Thought for\s+\d+|Thinking\.{0,3}$)/i;
  function isInsideThinkSection(el) {
    if (!el) return false;
    if (el.closest && el.closest(THINKING_SEL)) return true;
    // DeepSeek's hashed CSS classes sometimes omit "think" on the inner wrapper.
    // 1) Reject wrapper containers whose own first child is a think/search header.
    var isMd = el.matches && el.matches('.ds-markdown, .ds-markdown--block');
    if (!isMd && el.firstElementChild) {
      var headText = (el.firstElementChild.textContent || '').trim();
      if (headText && headText.length <= 48 && THINK_HEADER_RE.test(headText)) return true;
    }
    // 2) Walk up a few levels and check if the immediately preceding sibling is a think/search header
    //    (skip full THINKING_SEL blocks, since the final real answer sits right after them).
    var cur = el;
    for (var depth = 0; depth < 4 && cur && cur.parentElement; depth++) {
      var prev = cur.previousElementSibling;
      if (prev && !(prev.matches && prev.matches(THINKING_SEL)) && !(prev.querySelector && prev.querySelector('.ds-markdown, .ds-markdown--block'))) {
        var pText = (prev.textContent || '').trim();
        if (pText && pText.length <= 48 && THINK_HEADER_RE.test(pText)) return true;
      }
      cur = cur.parentElement;
    }
    return false;
  }
  window.ChatSavorPlatform.create({
    id: 'deepseek',
    matchHost: function (host) { return host === 'deepseek.com' || host.slice(-13) === '.deepseek.com'; },
    responseSelectors: ['.ds-markdown--block', '.ds-markdown', '.markdown-body'],
    userSelector: '[data-role="user"], [data-message-author-role="user"], [class*="user-message"]',
    minTextLength: 2,
    isLikelyResponse: function (el) { return !isInsideThinkSection(el); },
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
        if (isInsideThinkSection(el)) return false;
        if (el.closest && (el.closest(userSel) || el.closest(exclSel))) return false;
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
