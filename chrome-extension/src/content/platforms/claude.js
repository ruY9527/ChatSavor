// ChatSavor — Claude platform module (base adapter)
(function () {
  'use strict';
  if (!window.ChatSavorPlatform) return;
  var USER_SELECTOR = '[data-role="user"], [data-message-author-role="user"], [class*="user-message"], [class*="human"]';
  window.ChatSavorPlatform.create({
    id: 'claude',
    matchHost: function (host) { return host === 'claude.ai' || host.slice(-10) === '.claude.ai'; },
    responseSelectors: [
      '.font-claude-message',
      '[data-is-streaming] .font-claude-message',
      '[class*="assistant"] .font-claude-message',
      '[class*="message-content"]',
      '[data-role="assistant"]',
    ],
    turnSelectors: ['.font-claude-message', '[data-role="assistant"]', '[class*="assistant"]'],
    userSelector: USER_SELECTOR,
    stopSelectors: ['[data-testid="stop-button"]', 'button[aria-label*="Stop" i]'],
    streamingSelector: '[data-is-streaming="true"]',
    minTextLength: 2,
    extractReply: function (el, ctx) {
      // Always keep Claude's main prose answer. An Artifact card is supplementary:
      // only fall back to it when the message element itself has no readable body.
      var ownText = ctx.getText(el);
      var mainResult = null;
      if (!ownText || ownText.length < 2) {
        var artifactBody = el.querySelector('[class*="artifact"] [class*="content"]');
        if (artifactBody && ctx.getText(artifactBody).length >= 2) {
          mainResult = ctx.core.extractMarkdown(artifactBody);
        }
      }
      if (!mainResult) mainResult = ctx.core.extractMarkdown(el);
      // Detect an open side-panel Artifact outside the message element and append it only
      // for the latest assistant reply (never user turns or every historical turn).
      var isUserEl = (el.matches && el.matches(USER_SELECTOR)) || (el.closest && el.closest(USER_SELECTOR));
      if (!isUserEl) {
        var sidePanel = document.querySelector('[data-testid="artifact-panel"], [class*="artifact-panel"], aside[aria-label*="Artifact" i]');
        if (sidePanel && !el.contains(sidePanel) && ctx.isVisible(sidePanel)) {
          var responses = typeof ctx.getResponses === 'function' ? ctx.getResponses() : [];
          var lastResp = responses.length ? responses[responses.length - 1] : null;
          var isTargetReply = !lastResp || lastResp === el || (lastResp.contains && lastResp.contains(el)) || (el.contains && el.contains(lastResp));
          if (isTargetReply) {
            var sideExtracted = ctx.core.extractMarkdown(sidePanel);
            if (sideExtracted && sideExtracted.markdown && mainResult && mainResult.markdown &&
                mainResult.markdown.indexOf(sideExtracted.markdown.slice(0, 60)) === -1) {
              mainResult = { markdown: mainResult.markdown + '\n\n---\n\n### Artifact\n\n' + sideExtracted.markdown };
            }
          }
        }
      }
      return mainResult;
    },
    isLikelyResponse: function (el) {
      if (el.querySelector(USER_SELECTOR)) return false;
      return el.querySelectorAll('.font-claude-message').length <= 1;
    },
  });
})();
