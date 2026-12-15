// ChatSavor — Virtualized Long-Conversation Scroll Collector (v2.2.0)
// Incrementally scrolls a virtualized chat container to capture unmounted turns without duplicates.
// Exposed as window.ChatSavorScrollCollector.
(function() {
  'use strict';

  function turnFingerprint(role, text) {
    var clean = String(role || 'assistant') + '|' + String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    var h = 5381;
    for (var i = 0; i < clean.length; i++) h = ((h << 5) + h) ^ clean.charCodeAt(i);
    return (h >>> 0).toString(16) + ':' + String(text || '').length;
  }

  function findScrollContainer(adapter) {
    var turns = adapter && typeof adapter.getTurns === 'function' ? adapter.getTurns() : [];
    var el = turns.length && turns[0] && turns[0].element ? turns[0].element : document.querySelector('main, [role="main"]');
    while (el && el !== document.body && el !== document.documentElement) {
      var scrollable = true;
      try {
        if (typeof window.getComputedStyle === 'function') {
          var oy = window.getComputedStyle(el).overflowY;
          if (oy && oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') scrollable = false;
        }
      } catch (ignored) {}
      if (scrollable && el.scrollHeight > el.clientHeight + 40) return el;
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement || document.body;
  }

  function collectVirtualizedTurns(adapter, options) {
    options = options || {};
    var maxSteps = Math.max(1, Math.min(40, Number(options.maxSteps) || 12));
    var stepDelayMs = Math.max(0, Number(options.stepDelayMs != null ? options.stepDelayMs : 80));
    var container = options.container || findScrollContainer(adapter);
    var originalTop = container ? container.scrollTop : 0;

    var seen = Object.create(null);
    var collected = [];

    function snapshotCurrent() {
      var turns = adapter && typeof adapter.getTurns === 'function' ? adapter.getTurns() : [];
      turns.forEach(function(turn) {
        if (!turn || !turn.element) return;
        var extracted = adapter.extractMarkdown ? adapter.extractMarkdown(turn.element) : { markdown: (turn.element.textContent || '').trim() };
        var md = extracted && extracted.markdown ? extracted.markdown.trim() : '';
        if (!md) return;
        var fp = turnFingerprint(turn.role, md);
        if (seen[fp]) return;
        seen[fp] = true;
        collected.push({ role: turn.role || 'assistant', markdown: md, fingerprint: fp });
      });
    }

    return new Promise(function(resolve) {
      var step = 0;
      if (container) container.scrollTop = 0;

      function tick() {
        if (options.signal && options.signal.aborted) {
          if (container) container.scrollTop = originalTop;
          resolve({ turns: collected, steps: step, aborted: true });
          return;
        }
        snapshotCurrent();
        step += 1;
        if (!container || step >= maxSteps) {
          if (container) container.scrollTop = originalTop;
          resolve({ turns: collected, steps: step, aborted: false });
          return;
        }
        var maxScroll = Math.max(0, (container.scrollHeight || 0) - (container.clientHeight || 0));
        if (maxScroll <= 0 || container.scrollTop >= maxScroll - 2) {
          container.scrollTop = originalTop;
          resolve({ turns: collected, steps: step, aborted: false });
          return;
        }
        var delta = Math.max(200, Math.floor((container.clientHeight || 600) * 0.8));
        var nextTop = Math.min(maxScroll, container.scrollTop + delta);
        if (nextTop === container.scrollTop) {
          container.scrollTop = originalTop;
          resolve({ turns: collected, steps: step, aborted: false });
          return;
        }
        container.scrollTop = nextTop;
        if (stepDelayMs === 0) tick();
        else setTimeout(tick, stepDelayMs);
      }

      if (stepDelayMs === 0) tick();
      else setTimeout(tick, stepDelayMs);
    });
  }

  var api = {
    turnFingerprint: turnFingerprint,
    collectVirtualizedTurns: collectVirtualizedTurns,
  };

  if (typeof window !== 'undefined') window.ChatSavorScrollCollector = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorScrollCollector = api;
})();
