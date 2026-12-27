// ChatSavor Options — history sorting & selection stats helpers.
// Zero-build standalone module loaded before options.js.
(function (root) {
  'use strict';

  function sortHistoryItems(items, mode) {
    var list = Array.isArray(items) ? items.slice() : [];
    var sortMode = String(mode || 'newest');
    list.sort(function (a, b) {
      if (sortMode === 'oldest') {
        if (a && b && (a.time || b.time)) return String(a.time || '').localeCompare(String(b.time || ''));
        return (a.timestamp || 0) - (b.timestamp || 0);
      }
      if (sortMode === 'chars-desc' || sortMode === 'longest') {
        return String(b.markdown || '').length - String(a.markdown || '').length;
      }
      if (sortMode === 'title-asc' || sortMode === 'title') {
        return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
      }
      if (a && b && (a.time || b.time)) return String(b.time || '').localeCompare(String(a.time || ''));
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
    return list;
  }

  function summarizeSelectedStats(items, selectedMap) {
    var map = selectedMap || {};
    var count = 0;
    var chars = 0;
    (Array.isArray(items) ? items : []).forEach(function (item) {
      if (!item || !map[item.id]) return;
      count += 1;
      chars += String(item.markdown || '').length;
    });
    var minutes = chars ? Math.max(1, Math.ceil(chars / 400)) : 0;
    return {
      count: count,
      chars: chars,
      readMinutes: minutes,
      label: count ? ('已选 ' + count + ' 条 · ' + chars + ' 字 · 约 ' + minutes + ' 分钟阅读') : ''
    };
  }

  function findDuplicateRecords(items) {
    var list = Array.isArray(items) ? items : [];
    var buckets = Object.create(null);
    list.forEach(function (item) {
      if (!item) return;
      var rawUrl = String(item.url || item.sourceUrl || '').trim().split('#')[0].toLowerCase();
      var titleKey = String(item.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
      var bodyHead = String(item.markdown || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 200);
      var key = rawUrl ? ('url:' + rawUrl) : ('fp:' + titleKey + '|' + bodyHead);
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(item);
    });
    var groups = [];
    Object.keys(buckets).forEach(function (key) {
      if (buckets[key].length > 1) {
        groups.push({ key: key, count: buckets[key].length, items: buckets[key] });
      }
    });
    return {
      groupCount: groups.length,
      duplicateCount: groups.reduce(function (sum, g) { return sum + (g.count - 1); }, 0),
      groups: groups
    };
  }

  root.ChatSavorOptionsHistoryUI = {
    sortHistoryItems: sortHistoryItems,
    summarizeSelectedStats: summarizeSelectedStats,
    findDuplicateRecords: findDuplicateRecords
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
