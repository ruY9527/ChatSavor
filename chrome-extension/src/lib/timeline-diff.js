// ChatSavor v3.5.0 — Offline topic evolution timeline & lightweight line diff.
// Zero-dependency, 100% local.
(function (root) {
  'use strict';

  function parseTs(rec) {
    if (!rec) return 0;
    var raw = rec.timestamp || rec.createdAt || rec.exportedAt || rec.date;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    var parsed = Date.parse(String(raw || ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function diffLinesSimple(prevText, nextText) {
    var localSearch = root && root.ChatSavorLocalSearch;
    if (localSearch && typeof localSearch.diffSnapshots === 'function') {
      return localSearch.diffSnapshots(String(prevText || ''), String(nextText || ''));
    }
    var prevLines = String(prevText || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var nextLines = String(nextText || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var prevSet = Object.create(null);
    var nextSet = Object.create(null);
    prevLines.forEach(function (l) { prevSet[l] = (prevSet[l] || 0) + 1; });
    nextLines.forEach(function (l) { nextSet[l] = (nextSet[l] || 0) + 1; });
    var added = [];
    var removed = [];
    nextLines.forEach(function (l) {
      if (prevSet[l] > 0) prevSet[l] -= 1;
      else added.push(l);
    });
    prevLines.forEach(function (l) {
      if (nextSet[l] > 0) nextSet[l] -= 1;
      else removed.push(l);
    });
    return { addedCount: added.length, removedCount: removed.length, added: added, removed: removed };
  }

  function buildEvolutionTimeline(topic, records, options) {
    var opts = options || {};
    var query = String(topic || '').trim().toLowerCase();
    var limit = Math.max(2, Number(opts.limit) || 12);

    var matched = (Array.isArray(records) ? records : []).filter(function (rec) {
      if (!rec) return false;
      if (!query) return true;
      var hay = [rec.title, (rec.tags || []).join(' '), rec.markdown || rec.content || ''].join(' ').toLowerCase();
      return hay.indexOf(query) !== -1;
    }).sort(function (a, b) {
      return parseTs(a) - parseTs(b);
    }).slice(-limit);

    var entries = matched.map(function (rec, idx) {
      var prev = idx > 0 ? matched[idx - 1] : null;
      var diff = prev ? diffLinesSimple(prev.markdown || prev.content || '', rec.markdown || rec.content || '') : null;
      var ts = parseTs(rec);
      return {
        index: idx + 1,
        id: rec.id || String(idx),
        title: rec.title || '未命名对话',
        platform: rec.platform || rec.platformId || 'Unknown',
        date: ts ? new Date(ts).toISOString().slice(0, 10) : '未知日期',
        chars: String(rec.markdown || rec.content || '').length,
        addedCount: diff ? diff.addedCount : 0,
        removedCount: diff ? diff.removedCount : 0,
        sampleAdded: diff && Array.isArray(diff.added) ? diff.added.slice(0, 3) : []
      };
    });

    return {
      topic: topic || '全部主题',
      count: entries.length,
      entries: entries
    };
  }

  function formatTimelineMarkdown(timeline) {
    var tl = timeline || buildEvolutionTimeline('', []);
    var lines = [
      '# 对话演进时间线：' + tl.topic,
      '',
      '> 共串联 ' + tl.count + ' 篇历史对话',
      ''
    ];
    if (!tl.entries.length) {
      lines.push('_未找到匹配的历史对话_');
      return lines.join('\n');
    }
    tl.entries.forEach(function (e) {
      var delta = e.index === 1 ? '起始节点' : ('相比上一篇 +' + e.addedCount + ' / -' + e.removedCount + ' 行');
      lines.push('## ' + e.index + '. ' + e.date + ' · ' + e.title + '（' + e.platform + '）');
      lines.push('- 规模：' + e.chars + ' 字符 · ' + delta);
      if (e.sampleAdded && e.sampleAdded.length) {
        lines.push('- 新增要点：');
        e.sampleAdded.forEach(function (s) { lines.push('  - ' + s.slice(0, 100)); });
      }
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function buildLineDiffPairs(prevText, nextText) {
    var aLines = String(prevText || '').replace(/\r\n?/g, '\n').split('\n');
    var bLines = String(nextText || '').replace(/\r\n?/g, '\n').split('\n');
    var rows = [];
    var i = 0;
    var j = 0;
    var maxLook = 8;
    while (i < aLines.length || j < bLines.length) {
      if (i < aLines.length && j < bLines.length && aLines[i] === bLines[j]) {
        rows.push({ type: 'same', left: aLines[i], right: bLines[j] });
        i += 1; j += 1;
        continue;
      }
      var matchInB = -1;
      for (var k = 1; k <= maxLook && j + k < bLines.length; k++) {
        if (i < aLines.length && aLines[i] === bLines[j + k]) { matchInB = k; break; }
      }
      var matchInA = -1;
      for (var m = 1; m <= maxLook && i + m < aLines.length; m++) {
        if (j < bLines.length && aLines[i + m] === bLines[j]) { matchInA = m; break; }
      }
      if (matchInB !== -1 && (matchInA === -1 || matchInB <= matchInA)) {
        for (var x = 0; x < matchInB; x++) rows.push({ type: 'add', left: '', right: bLines[j + x] });
        j += matchInB;
      } else if (matchInA !== -1) {
        for (var y = 0; y < matchInA; y++) rows.push({ type: 'del', left: aLines[i + y], right: '' });
        i += matchInA;
      } else {
        if (i < aLines.length) { rows.push({ type: 'del', left: aLines[i], right: '' }); i += 1; }
        if (j < bLines.length) { rows.push({ type: 'add', left: '', right: bLines[j] }); j += 1; }
      }
    }
    var added = rows.filter(function (r) { return r.type === 'add'; }).length;
    var removed = rows.filter(function (r) { return r.type === 'del'; }).length;
    return { rows: rows, added: added, removed: removed };
  }

  root.ChatSavorTimeline = {
    diffLinesSimple: diffLinesSimple,
    buildLineDiffPairs: buildLineDiffPairs,
    buildEvolutionTimeline: buildEvolutionTimeline,
    formatTimelineMarkdown: formatTimelineMarkdown
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
