// ChatSavor — Local Offline Search Engine, MOC Generator & Duplicate/Diff Analyzer (v2.2.0)
// Pure zero-dependency JS: CJK bigram + ASCII word tokenizer, inverted index, faceted filter,
// Obsidian [[wikilink]] MOC generator, and line-level snapshot diff.
// Exposed as window.ChatSavorLocalSearch.
(function() {
  'use strict';

  function extractRecordMeta(record) {
    var md = String(record && record.markdown || '');
    var langSet = {};
    var fenceRe = /^ {0,3}(?:`{3,}|~{3,})\s*([A-Za-z0-9_+#.-]+)/gm;
    var m;
    while ((m = fenceRe.exec(md))) {
      var lang = m[1].toLowerCase().replace(/^language-/, '');
      if (lang && lang !== 'text' && lang !== 'txt') langSet[lang] = true;
    }
    var hasCode = Object.keys(langSet).length > 0 || /^ {0,3}(?:`{3,}|~{3,})/m.test(md);
    var hasMath = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+\$/.test(md);
    var hasImage = /!\[[^\]]*\]\([^)]+\)|<img\b/i.test(md);
    return {
      codeLangs: Object.keys(langSet).sort(),
      hasCode: hasCode,
      hasMath: hasMath,
      hasImage: hasImage,
    };
  }

  // Hybrid tokenizer: ASCII word tokens (>=2 chars, simple suffix trim) + CJK unigrams & bigrams.
  function tokenize(text) {
    var raw = String(text || '').toLowerCase();
    var tokens = [];
    var seen = Object.create(null);
    function add(t) {
      if (!t || seen[t]) return;
      seen[t] = true;
      tokens.push(t);
    }
    var ascii = raw.match(/[a-z0-9_+#.-]{2,}/g) || [];
    ascii.forEach(function(w) {
      add(w);
      if (w.length > 4 && /(?:ing|ies|ied)$/.test(w)) add(w.slice(0, -3));
      else if (w.length > 3 && /(?:ed|es|ly)$/.test(w)) add(w.slice(0, -2));
      else if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) add(w.slice(0, -1));
    });
    var cjkRuns = raw.match(/[\u4e00-\u9fff]+/g) || [];
    cjkRuns.forEach(function(run) {
      for (var u = 0; u < run.length; u++) {
        add(run.charAt(u));
      }
      for (var i = 0; i < run.length - 1; i++) {
        add(run.slice(i, i + 2));
      }
    });
    return tokens;
  }

  function buildIndex(records) {
    var list = Array.isArray(records) ? records : [];
    var postings = Object.create(null); // token -> Array<{ idx, score }>
    var docs = list.map(function(rec, idx) {
      var meta = extractRecordMeta(rec);
      var titleTokens = tokenize(rec.title || '');
      var tagTokens = tokenize((rec.tags || []).join(' '));
      var bodyTokens = tokenize((rec.platform || '') + ' ' + (rec.markdown || '').slice(0, 12000));
      var weights = Object.create(null);
      titleTokens.forEach(function(t) { weights[t] = (weights[t] || 0) + 5; });
      tagTokens.forEach(function(t) { weights[t] = (weights[t] || 0) + 4; });
      bodyTokens.forEach(function(t) { weights[t] = (weights[t] || 0) + 1; });
      Object.keys(weights).forEach(function(t) {
        if (!postings[t]) postings[t] = [];
        postings[t].push({ idx: idx, score: weights[t] });
      });
      return { record: rec, meta: meta };
    });

    function search(query, facets) {
      facets = facets || {};
      var q = String(query || '').trim();
      var candidates;
      if (!q) {
        candidates = docs.map(function(d, idx) { return { idx: idx, score: 0 }; });
      } else {
        var qTokens = tokenize(q);
        if (!qTokens.length) {
          candidates = docs.map(function(d, idx) { return { idx: idx, score: 0 }; });
        } else {
          // Intersect postings for AND semantics across query tokens
          var scoreMap = null;
          for (var i = 0; i < qTokens.length; i++) {
            var listForTok = postings[qTokens[i]] || [];
            if (!listForTok.length) { scoreMap = {}; break; }
            if (scoreMap === null) {
              scoreMap = Object.create(null);
              listForTok.forEach(function(p) { scoreMap[p.idx] = p.score; });
            } else {
              var nextMap = Object.create(null);
              listForTok.forEach(function(p) {
                if (scoreMap[p.idx] !== undefined) nextMap[p.idx] = scoreMap[p.idx] + p.score;
              });
              scoreMap = nextMap;
            }
          }
          candidates = Object.keys(scoreMap || {}).map(function(k) {
            return { idx: Number(k), score: scoreMap[k] };
          });
          candidates.sort(function(a, b) { return b.score - a.score || a.idx - b.idx; });
        }
      }

      var codeLangFilter = String(facets.codeLang || '').trim().toLowerCase();
      var contentType = String(facets.contentType || '').trim();
      return candidates.map(function(c) {
        return { record: docs[c.idx].record, meta: docs[c.idx].meta, score: c.score };
      }).filter(function(item) {
        if (codeLangFilter && item.meta.codeLangs.indexOf(codeLangFilter) === -1) return false;
        if (contentType === 'code' && !item.meta.hasCode) return false;
        if (contentType === 'math' && !item.meta.hasMath) return false;
        if (contentType === 'image' && !item.meta.hasImage) return false;
        return true;
      });
    }

    function allCodeLangs() {
      var set = {};
      docs.forEach(function(d) {
        d.meta.codeLangs.forEach(function(l) { set[l] = (set[l] || 0) + 1; });
      });
      return Object.keys(set).sort(function(a, b) { return set[b] - set[a] || a.localeCompare(b); });
    }

    return { search: search, allCodeLangs: allCodeLangs, size: docs.length };
  }

  function safeWikiTitle(title) {
    return String(title || 'Untitled').replace(/[\[\]|#^\\/:*?"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Untitled';
  }

  // Generate an Obsidian Map of Content (MOC) Markdown note with [[wikilinks]] grouped by platform or tag.
  function generateObsidianMoc(records, options) {
    options = options || {};
    var list = Array.isArray(records) ? records : [];
    var title = String(options.title || 'AI 知识库主题索引 (MOC)');
    var groupBy = options.groupBy === 'tag' ? 'tag' : 'platform';
    var today = new Date().toISOString().slice(0, 10);

    var groups = Object.create(null);
    list.forEach(function(rec) {
      if (groupBy === 'tag') {
        var tags = Array.isArray(rec.tags) && rec.tags.length ? rec.tags : ['未分类'];
        tags.forEach(function(t) {
          if (!groups[t]) groups[t] = [];
          groups[t].push(rec);
        });
      } else {
        var key = rec.platform || 'AI';
        if (!groups[key]) groups[key] = [];
        groups[key].push(rec);
      }
    });

    var lines = [
      '---',
      'title: "' + title.replace(/"/g, '\\"') + '"',
      'type: moc',
      'created: ' + today,
      'count: ' + list.length,
      'tags:',
      '  - chatsavor',
      '  - moc',
      '---',
      '',
      '# ' + title,
      '',
      '> 共收录 **' + list.length + '** 篇 AI 对话笔记 · 生成日期：' + today,
      '',
    ];

    Object.keys(groups).sort().forEach(function(groupName) {
      lines.push('## ' + groupName + ' (' + groups[groupName].length + ')');
      lines.push('');
      groups[groupName].forEach(function(rec) {
        var link = '[[' + safeWikiTitle(rec.title) + ']]';
        var metaBits = [];
        if (rec.time) metaBits.push(String(rec.time).slice(0, 10));
        if (rec.tags && rec.tags.length) metaBits.push(rec.tags.map(function(t) { return '#' + t; }).join(' '));
        if (rec.sourceUrl) metaBits.push('[原文](' + rec.sourceUrl + ')');
        lines.push('- ' + link + (metaBits.length ? ' — ' + metaBits.join(' · ') : ''));
      });
      lines.push('');
    });

    return lines.join('\n').trimEnd() + '\n';
  }

  function normalizeUrl(url) {
    if (!url) return '';
    try {
      var u = new URL(String(url));
      return u.origin + u.pathname.replace(/\/+$/, '');
    } catch (ignored) {
      return String(url).split(/[?#]/)[0];
    }
  }

  function hashText(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
    return (h >>> 0).toString(16);
  }

  // Find exact content duplicates OR older snapshots from the same sourceUrl.
  // Keeps the newest (first in descending list) record and returns duplicate IDs to prune.
  function findDuplicates(records, mode) {
    var list = Array.isArray(records) ? records : [];
    var seen = Object.create(null);
    var duplicateIds = [];
    var groups = [];
    var byKey = Object.create(null);

    list.forEach(function(rec) {
      var key = mode === 'url'
        ? (normalizeUrl(rec.sourceUrl) || ('hash:' + hashText(rec.markdown)))
        : ('hash:' + hashText(rec.markdown));
      if (!byKey[key]) byKey[key] = [];
      byKey[key].push(rec);
      if (seen[key]) {
        if (rec.id) duplicateIds.push(rec.id);
      } else {
        seen[key] = rec.id || true;
      }
    });

    Object.keys(byKey).forEach(function(k) {
      if (byKey[k].length > 1) groups.push({ key: k, records: byKey[k] });
    });

    return { duplicateIds: duplicateIds, groups: groups, duplicateCount: duplicateIds.length };
  }

  // Lightweight line-level diff summary between two Markdown snapshots.
  function diffSnapshots(olderMd, newerMd) {
    var oldLines = String(olderMd || '').replace(/\r\n?/g, '\n').split('\n');
    var newLines = String(newerMd || '').replace(/\r\n?/g, '\n').split('\n');
    var oldSet = Object.create(null);
    var newSet = Object.create(null);
    oldLines.forEach(function(l) { oldSet[l] = (oldSet[l] || 0) + 1; });
    newLines.forEach(function(l) { newSet[l] = (newSet[l] || 0) + 1; });
    var added = [];
    var removed = [];
    newLines.forEach(function(l) {
      if (!l.trim()) return;
      if (oldSet[l] > 0) oldSet[l] -= 1;
      else added.push(l);
    });
    var newSetCopy = Object.create(null);
    newLines.forEach(function(l) { newSetCopy[l] = (newSetCopy[l] || 0) + 1; });
    oldLines.forEach(function(l) {
      if (!l.trim()) return;
      if (newSetCopy[l] > 0) newSetCopy[l] -= 1;
      else removed.push(l);
    });
    return { addedCount: added.length, removedCount: removed.length, added: added, removed: removed };
  }

  var api = {
    extractRecordMeta: extractRecordMeta,
    tokenize: tokenize,
    buildIndex: buildIndex,
    generateObsidianMoc: generateObsidianMoc,
    findDuplicates: findDuplicates,
    diffSnapshots: diffSnapshots,
  };

  if (typeof window !== 'undefined') window.ChatSavorLocalSearch = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorLocalSearch = api;
})();
