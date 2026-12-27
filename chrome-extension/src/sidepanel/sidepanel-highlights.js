// ChatSavor Side Panel — highlight filtering, safe search highlighting, and batch export helpers.
// Zero-build standalone module loaded before sidepanel.js.
(function (root) {
  'use strict';

  function appendHighlightedText(container, text, query) {
    if (!container) return;
    var raw = String(text == null ? '' : text);
    var q = String(query || '').trim();
    if (!q) {
      container.textContent = raw;
      return;
    }
    var lowerRaw = raw.toLowerCase();
    var lowerQ = q.toLowerCase();
    var cursor = 0;
    var idx = lowerRaw.indexOf(lowerQ, cursor);
    container.textContent = '';
    while (idx !== -1) {
      if (idx > cursor) container.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      var mark = document.createElement('mark');
      mark.className = 'sp-search-hit';
      mark.textContent = raw.slice(idx, idx + q.length);
      container.appendChild(mark);
      cursor = idx + q.length;
      idx = lowerRaw.indexOf(lowerQ, cursor);
    }
    if (cursor < raw.length) container.appendChild(document.createTextNode(raw.slice(cursor)));
  }

  function buildHighlightsDigestMarkdown(items) {
    return (Array.isArray(items) ? items : []).map(function (h, i) {
      var head = '### ' + (i + 1) + '. ' + (h.title || h.platform || '划词高亮');
      var quote = '> ' + String(h.quote || '').split(/\r?\n/).join('\n> ');
      var note = String(h.note || '').trim();
      return head + '\n\n' + quote + (note ? ('\n\n**批注**：' + note) : '');
    }).join('\n\n---\n\n');
  }

  function buildDeepDivePrompt(items) {
    var list = Array.isArray(items) ? items : [];
    return '请基于以下 ' + list.length + ' 条我标记的高亮与批注，提炼核心共识、潜在冲突点，并给出 3 个值得继续验证的追问：\n\n' + buildHighlightsDigestMarkdown(list);
  }

  function computePlatformCounts(items) {
    var counts = {};
    var order = [];
    (Array.isArray(items) ? items : []).forEach(function (h) {
      var p = String((h && h.platform) || '其他').trim() || '其他';
      if (!counts[p]) { counts[p] = 0; order.push(p); }
      counts[p] += 1;
    });
    order.sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
    return { counts: counts, order: order };
  }

  function filterHighlights(items, opts) {
    var o = opts || {};
    var platform = String(o.platform || '');
    var color = String(o.color || '');
    var onlyNotes = !!o.onlyNotes;
    var q = String(o.query || '').trim().toLowerCase();
    return (Array.isArray(items) ? items : []).filter(function (h) {
      if (!h || !h.quote) return false;
      if (platform) {
        var hp = String(h.platform || '其他').trim() || '其他';
        if (hp !== platform) return false;
      }
      if (color && h.color !== color) return false;
      if (onlyNotes && !String(h.note || '').trim()) return false;
      if (q) {
        var hay = [h.quote, h.note, h.title, h.platform].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function downloadHighlightMarkdown(items) {
    var md = buildHighlightsDigestMarkdown(items);
    var filename = 'chatsavor-highlights-' + new Date().toISOString().slice(0, 10) + '.md';
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 500);
    return filename;
  }

  function formatHighlightCallout(item) {
    var h = item || {};
    var title = String(h.title || h.platform || '划词高亮').trim();
    var platform = String(h.platform || '').trim();
    var src = String(h.sourceUrl || '').trim();
    var quoteLines = String(h.quote || '').split(/\r?\n/).map(function (line) { return '> ' + line; });
    var note = String(h.note || '').trim();
    var header = '> [!quote] ' + title + (platform && platform !== title ? (' · ' + platform) : '');
    var parts = [header].concat(quoteLines);
    if (note) parts.push('> ', '> **批注**：' + note);
    if (src) parts.push('> ', '> 来源：' + src);
    return parts.join('\n');
  }

  root.ChatSavorSidePanelHighlights = {
    appendHighlightedText: appendHighlightedText,
    buildHighlightsDigestMarkdown: buildHighlightsDigestMarkdown,
    buildDeepDivePrompt: buildDeepDivePrompt,
    formatHighlightCallout: formatHighlightCallout,
    computePlatformCounts: computePlatformCounts,
    filterHighlights: filterHighlights,
    downloadHighlightMarkdown: downloadHighlightMarkdown
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
