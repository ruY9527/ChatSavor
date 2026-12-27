// ChatSavor — Grok platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  window.ChatSavorPlatform.create({
    id: 'grok',
    matchHost: function (host) {
      // Match on domain only. Route activation is handled by isActiveRoute so the
      // adapter is always mounted and can observe history.pushState changes.
      return host === 'grok.com' || host.slice(-9) === '.grok.com' ||
        host === 'x.com' || host.slice(-6) === '.x.com';
    },
    watchRoute: true,
    isActiveRoute: function (loc) {
      var host = window.ChatSavorDOM ? window.ChatSavorDOM.host() : loc.hostname;
      if (host === 'grok.com' || host.slice(-9) === '.grok.com') return true;
      if (host === 'x.com' || host.slice(-6) === '.x.com') return loc.pathname.indexOf('/i/grok') === 0 || loc.pathname.indexOf('/grok') !== -1;
      return false;
    },
    responseSelectors: [
      '[data-testid="assistant-message"]',
      '.response-content-markdown',
      '.message-bubble .response-content-markdown',
      '.message-bubble.max-w-none',
      '.message-bubble [class*="max-w-none"]',
      'div[class*="max-w-none"]:not([class*="bg-surface-l1"])',
    ],
    turnSelectors: [
      '[data-testid="assistant-message"]',
      '.message-bubble',
      'article .message-bubble',
      '[class*="response-content-markdown"]',
    ],
    resolveWrapper: function (el) {
      return el.closest('[data-testid="assistant-message"]') || el.closest('.message-bubble') || el.closest('article') || el;
    },
    userSelector: '[data-testid="user-message"], [data-role="user"], [data-message-author-role="user"], .bg-surface-l1',
    isLikelyResponse: function (el) {
      var testId = (el.getAttribute && el.getAttribute('data-testid')) || '';
      if (testId === 'assistant-message') return !el.closest('form, footer, [class*="composer"], [class*="input"]');
      var signal = [el.className || '', testId, (el.getAttribute && el.getAttribute('aria-label')) || ''].join(' ').toLowerCase();
      return signal.indexOf('bg-surface-l1') === -1 && !el.closest('form, footer, [class*="composer"], [class*="input"]');
    },
    extractThinking: function (el) {
      if (!el || !el.querySelector) return '';
      var node = el.querySelector('[data-testid="conversation-thought"], [data-testid="conversation-trace"]');
      if (!node) return '';
      var clone = node.cloneNode(true);
      clone.querySelectorAll('[data-testid="conversation-thought-toggle"], [data-testid="conversation-trace-divider"], button, [role="button"]').forEach(function (n) { n.remove(); });
      return (clone.textContent || '').trim();
    },
    extractReply: function (el, ctx) {
      if (!el || !ctx || !ctx.core) return null;
      var clone = ctx.dom ? ctx.dom.clone(el) : el.cloneNode(true);
      if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.freezeSvgStyles === 'function') {
        window.ChatSavorMarkdown.freezeSvgStyles(el, clone);
      }
      clone.querySelectorAll('[data-testid="conversation-trace-slot"], [data-testid="conversation-trace"], [data-testid="conversation-thought"], [data-testid="conversation-trace-divider"], [data-testid="response-footer-actions"], [data-testid="conversation-response-sources"], [data-testid="user-message-actions"]').forEach(function (n) { n.remove(); });
      if (el.matches && el.matches('[data-testid="assistant-message"], [data-testid="user-message"]')) {
        var srHeading = clone.querySelector(':scope > h2');
        if (srHeading && (srHeading.textContent || '').trim().length <= 20) srHeading.remove();
      }
      return ctx.core.extractMarkdown(clone);
    },
    extractQuestion: function (userEl, ctx) {
      if (!userEl) return '';
      var clone = ctx && ctx.dom ? ctx.dom.clone(userEl) : userEl.cloneNode(true);
      clone.querySelectorAll('.ai-saver-host, .ai-saver-modal-host, .ai-saver-select-host, .ai-saver-select-mark, [data-testid="user-message-actions"], button, [role="button"], .sr-only, [aria-hidden="true"]').forEach(function (n) { n.remove(); });
      if (userEl.matches && userEl.matches('[data-testid="user-message"]')) {
        var srHeading = clone.querySelector(':scope > h2');
        if (srHeading && (srHeading.textContent || '').trim().length <= 20) srHeading.remove();
      }
      var result = ctx && ctx.core && ctx.core.extractMarkdown(clone);
      return String(result && result.markdown || clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    },
    minTextLength: 2,
    stopTokens: ['stop generating', 'stop response', '停止生成', '停止输出', '停止回答'],
  });
})();
