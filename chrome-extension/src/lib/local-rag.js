// ChatSavor v3.3.0 — Offline BM25 natural-language retrieval & read-status helpers.
// 100% local, zero external requests by default.
(function (root) {
  'use strict';

  var READ_STATUSES = ['unread', 'learning', 'mastered'];

  function tokenize(text) {
    var localSearch = root && root.ChatSavorLocalSearch;
    if (localSearch && typeof localSearch.tokenize === 'function') {
      return localSearch.tokenize(String(text || ''));
    }
    var s = String(text || '').toLowerCase();
    var out = [];
    (s.match(/[a-z][a-z0-9_+-]{1,}/g) || []).forEach(function (t) { out.push(t); });
    var cjkRuns = s.match(/[\u4e00-\u9fff]+/g) || [];
    cjkRuns.forEach(function (run) {
      if (run.length === 1) { out.push(run); return; }
      for (var i = 0; i < run.length - 1; i++) out.push(run.slice(i, i + 2));
    });
    return out;
  }

  function extractBestSnippet(text, queryTerms, maxLen) {
    var content = String(text || '').replace(/\s+/g, ' ').trim();
    var limit = maxLen || 140;
    if (content.length <= limit) return content;
    var lower = content.toLowerCase();
    var bestPos = -1;
    for (var i = 0; i < queryTerms.length; i++) {
      var pos = lower.indexOf(queryTerms[i]);
      if (pos !== -1) { bestPos = pos; break; }
    }
    if (bestPos === -1) return content.slice(0, limit) + '…';
    var start = Math.max(0, bestPos - Math.floor(limit * 0.3));
    var end = Math.min(content.length, start + limit);
    return (start > 0 ? '…' : '') + content.slice(start, end) + (end < content.length ? '…' : '');
  }

  function searchBm25(query, records, options) {
    var opts = options || {};
    var limit = Math.max(1, Number(opts.limit) || 5);
    var filterStatus = opts.readStatus ? String(opts.readStatus) : '';
    var qTerms = Array.from(new Set(tokenize(query)));
    if (!qTerms.length) return [];

    var docs = (Array.isArray(records) ? records : []).filter(function (rec) {
      if (!rec) return false;
      if (!filterStatus) return true;
      var st = READ_STATUSES.indexOf(rec.readStatus) !== -1 ? rec.readStatus : 'unread';
      return st === filterStatus;
    }).map(function (rec, idx) {
      var body = [rec.title, (rec.tags || []).join(' '), rec.markdown || rec.content || ''].filter(Boolean).join(' ');
      var tokens = tokenize(body);
      var tf = Object.create(null);
      tokens.forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
      return { rec: rec, idx: idx, body: body, len: tokens.length || 1, tf: tf };
    });

    if (!docs.length) return [];
    var avgdl = docs.reduce(function (s, d) { return s + d.len; }, 0) / docs.length;
    var df = Object.create(null);
    qTerms.forEach(function (term) {
      df[term] = docs.reduce(function (c, d) { return c + (d.tf[term] ? 1 : 0); }, 0);
    });

    var k1 = 1.5;
    var b = 0.75;
    var N = docs.length;

    return docs.map(function (d) {
      var score = 0;
      qTerms.forEach(function (term) {
        var freq = d.tf[term] || 0;
        if (!freq) return;
        var docFreq = df[term] || 1;
        var idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
        var denom = freq + k1 * (1 - b + b * (d.len / avgdl));
        score += idf * ((freq * (k1 + 1)) / denom);
      });
      return {
        id: d.rec.id || String(d.idx),
        title: d.rec.title || '未命名对话',
        platform: d.rec.platform || d.rec.platformId || 'Unknown',
        readStatus: READ_STATUSES.indexOf(d.rec.readStatus) !== -1 ? d.rec.readStatus : 'unread',
        score: Number(score.toFixed(4)),
        snippet: extractBestSnippet(d.rec.markdown || d.rec.content || d.rec.title || '', qTerms, 140)
      };
    }).filter(function (item) { return item.score > 0; })
      .sort(function (a, b2) { return b2.score - a.score || a.title.localeCompare(b2.title); })
      .slice(0, limit);
  }

  function summarizeReadProgress(records) {
    var counts = { unread: 0, learning: 0, mastered: 0, total: 0 };
    (Array.isArray(records) ? records : []).forEach(function (rec) {
      if (!rec) return;
      counts.total += 1;
      var st = READ_STATUSES.indexOf(rec.readStatus) !== -1 ? rec.readStatus : 'unread';
      counts[st] += 1;
    });
    counts.percent = counts.total ? Math.round((counts.mastered / counts.total) * 100) : 0;
    return counts;
  }

  function setReadStatus(record, status) {
    var next = READ_STATUSES.indexOf(status) !== -1 ? status : 'unread';
    return Object.assign({}, record || {}, {
      readStatus: next,
      lastReviewedAt: new Date().toISOString()
    });
  }

  root.ChatSavorLocalRag = {
    READ_STATUSES: READ_STATUSES,
    tokenize: tokenize,
    searchBm25: searchBm25,
    summarizeReadProgress: summarizeReadProgress,
    setReadStatus: setReadStatus
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
