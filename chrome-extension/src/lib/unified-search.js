// ChatSavor v5.0.0 — Unified local knowledge search across History, Highlights, and Baskets.
// Exposed as globalThis.ChatSavorUnifiedSearch. Zero-dependency, 100% offline.
(function (root) {
  'use strict';

  function tokenize(query) {
    return String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  }

  function makeSnippet(text, terms, maxLen) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    var limit = maxLen || 140;
    if (!clean) return '';
    if (!terms.length || clean.length <= limit) return clean.slice(0, limit);
    var lower = clean.toLowerCase();
    var idx = -1;
    for (var i = 0; i < terms.length; i++) {
      var pos = lower.indexOf(terms[i]);
      if (pos !== -1 && (idx === -1 || pos < idx)) idx = pos;
    }
    if (idx === -1) return clean.slice(0, limit);
    var start = Math.max(0, idx - Math.floor(limit / 3));
    var out = clean.slice(start, start + limit);
    return (start > 0 ? '…' : '') + out + (start + limit < clean.length ? '…' : '');
  }

  function scoreFields(fields, terms) {
    if (!terms.length) return 1;
    var score = 0;
    for (var t = 0; t < terms.length; t++) {
      var term = terms[t];
      var hit = false;
      for (var f = 0; f < fields.length; f++) {
        var text = String(fields[f].text || '').toLowerCase();
        if (text && text.indexOf(term) !== -1) {
          score += fields[f].weight;
          hit = true;
        }
      }
      if (!hit) return 0; // AND semantics across query terms
    }
    return score;
  }

  function searchAll(query, assets, options) {
    var opts = options || {};
    var limit = typeof opts.limit === 'number' && opts.limit > 0 ? opts.limit : 60;
    var terms = tokenize(query);
    var data = assets || {};
    var results = [];
    var counts = { history: 0, highlight: 0, basket: 0 };

    (Array.isArray(data.history) ? data.history : []).forEach(function (rec) {
      if (!rec) return;
      var score = scoreFields([
        { text: rec.title, weight: 5 },
        { text: (rec.tags || []).join(' '), weight: 4 },
        { text: rec.platform, weight: 2 },
        { text: rec.markdown, weight: 1 }
      ], terms);
      if (score <= 0) return;
      counts.history += 1;
      results.push({
        type: 'history',
        id: rec.id || '',
        title: rec.title || '未命名对话',
        platform: rec.platform || '',
        sourceUrl: rec.url || rec.sourceUrl || '',
        snippet: makeSnippet(rec.markdown || rec.title, terms),
        score: score,
        timestamp: Number(rec.timestamp || rec.createdAt || 0),
        raw: rec
      });
    });

    (Array.isArray(data.highlights) ? data.highlights : []).forEach(function (hl) {
      if (!hl || !hl.quote) return;
      var score = scoreFields([
        { text: hl.note, weight: 5 },
        { text: hl.quote, weight: 4 },
        { text: hl.title, weight: 3 },
        { text: hl.platform, weight: 2 }
      ], terms);
      if (score <= 0) return;
      counts.highlight += 1;
      results.push({
        type: 'highlight',
        id: hl.id || '',
        title: hl.title || '划词高亮',
        platform: hl.platform || '',
        sourceUrl: hl.sourceUrl || '',
        snippet: makeSnippet(hl.note ? (hl.quote + ' — ' + hl.note) : hl.quote, terms),
        score: score,
        timestamp: Number(hl.updatedAt || hl.createdAt || 0),
        raw: hl
      });
    });

    (Array.isArray(data.basketItems) ? data.basketItems : []).forEach(function (item) {
      if (!item) return;
      var score = scoreFields([
        { text: item.title, weight: 5 },
        { text: item.question, weight: 3 },
        { text: item.platform, weight: 2 },
        { text: item.markdown, weight: 1 }
      ], terms);
      if (score <= 0) return;
      counts.basket += 1;
      results.push({
        type: 'basket',
        id: item.id || '',
        title: item.title || item.platform || '知识篮条目',
        platform: item.platform || '',
        sourceUrl: item.sourceUrl || '',
        snippet: makeSnippet(item.markdown || item.question || item.title, terms),
        score: score,
        timestamp: Number(item.addedAt || item.createdAt || 0),
        raw: item
      });
    });

    results.sort(function (a, b) {
      return (b.score - a.score) || (b.timestamp - a.timestamp);
    });

    return {
      query: String(query || '').trim(),
      total: results.length,
      counts: counts,
      items: results.slice(0, limit)
    };
  }

  function formatUnifiedMarkdown(result, activeType) {
    var data = result || { query: '', items: [] };
    var list = Array.isArray(data.items) ? data.items : [];
    if (activeType) list = list.filter(function (x) { return x.type === activeType; });
    var typeLabel = { history: '历史笔记', highlight: '划词高亮', basket: '知识篮' };
    var lines = [
      '# ChatSavor 全库检索专题' + (data.query ? ('：' + data.query) : ''),
      '',
      '> 共 ' + list.length + ' 条结果 · 导出日期：' + new Date().toISOString().slice(0, 10),
      ''
    ];
    list.forEach(function (hit, idx) {
      lines.push('## ' + (idx + 1) + '. [' + (typeLabel[hit.type] || hit.type) + '] ' + (hit.title || '未命名'));
      if (hit.platform) lines.push('- **平台**：' + hit.platform);
      if (hit.sourceUrl) lines.push('- **来源**：' + hit.sourceUrl);
      if (hit.snippet) lines.push('', '> ' + String(hit.snippet).split(/\r?\n/).join('\n> '));
      lines.push('');
    });
    return lines.join('\n');
  }

  root.ChatSavorUnifiedSearch = {
    tokenize: tokenize,
    makeSnippet: makeSnippet,
    searchAll: searchAll,
    formatUnifiedMarkdown: formatUnifiedMarkdown
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
