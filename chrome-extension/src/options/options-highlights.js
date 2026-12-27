// ChatSavor Options — highlights filtering and markdown export helpers.
// Zero-build standalone module loaded before options.js.
(function (root) {
  'use strict';

  function filterHighlights(items, filters) {
    var opts = filters || {};
    var q = String(opts.query || '').trim().toLowerCase();
    var color = String(opts.color || '');
    var platform = String(opts.platform || '');
    var onlyNotes = !!opts.onlyNotes;
    return (Array.isArray(items) ? items : []).filter(function (h) {
      if (!h || !h.quote) return false;
      if (color && h.color !== color) return false;
      if (platform) {
        var hp = String(h.platform || '其他').trim() || '其他';
        if (hp !== platform) return false;
      }
      if (onlyNotes && !String(h.note || '').trim()) return false;
      if (q) {
        var hay = [h.quote, h.note, h.title, h.platform].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function formatHighlightMarkdown(items) {
    return (Array.isArray(items) ? items : []).map(function (h, idx) {
      var head = '### ' + (idx + 1) + '. ' + (h.title || h.platform || '划词高亮');
      var quote = '> ' + String(h.quote || '').split(/\r?\n/).join('\n> ');
      var note = String(h.note || '').trim();
      return head + '\n\n' + quote + (note ? ('\n\n**批注**：' + note) : '');
    }).join('\n\n---\n\n');
  }

  function summarizeHighlightStats(items) {
    var list = Array.isArray(items) ? items.filter(function (h) { return h && h.quote; }) : [];
    var withNotes = 0;
    var platforms = {};
    list.forEach(function (h) {
      if (String(h.note || '').trim()) withNotes += 1;
      var p = String(h.platform || '其他').trim() || '其他';
      platforms[p] = (platforms[p] || 0) + 1;
    });
    return { total: list.length, withNotes: withNotes, platforms: platforms };
  }

  root.ChatSavorOptionsHighlights = {
    filterHighlights: filterHighlights,
    formatHighlightMarkdown: formatHighlightMarkdown,
    summarizeHighlightStats: summarizeHighlightStats
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
