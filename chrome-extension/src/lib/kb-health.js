// ChatSavor v6.3.0 — Offline Knowledge Base Health & Governance helper.
// Covers health metrics, broken [[wikilink]] detection, tag rename/merge, and auto-tag suggestions.
// 100% local, pure functions, zero silent deletion.
(function (root) {
  'use strict';

  function findBrokenWikilinks(records) {
    var list = Array.isArray(records) ? records : [];
    var titleSet = Object.create(null);
    list.forEach(function (rec) {
      if (!rec) return;
      var t = String(rec.title || '').trim().toLowerCase();
      if (t) titleSet[t] = true;
    });
    var broken = [];
    var re = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
    list.forEach(function (rec, idx) {
      if (!rec) return;
      var md = String(rec.markdown || rec.content || '')
        .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, ' ')
        .replace(/`[^`\n]+`/g, ' ');
      var seen = Object.create(null);
      var m;
      while ((m = re.exec(md)) !== null) {
        var target = m[1].trim();
        var key = target.toLowerCase();
        if (!target || titleSet[key] || seen[key]) continue;
        seen[key] = true;
        broken.push({
          sourceId: String(rec.id || idx),
          sourceTitle: String(rec.title || '未命名笔记'),
          targetTitle: target
        });
      }
    });
    return broken;
  }

  function collectTagStats(records) {
    var map = Object.create(null);
    (Array.isArray(records) ? records : []).forEach(function (rec) {
      if (!rec || !Array.isArray(rec.tags)) return;
      rec.tags.forEach(function (t) {
        var name = String(t || '').trim();
        if (!name) return;
        map[name] = (map[name] || 0) + 1;
      });
    });
    return Object.keys(map).map(function (name) {
      return { tag: name, count: map[name] };
    }).sort(function (a, b) {
      return b.count - a.count || a.tag.localeCompare(b.tag);
    });
  }

  function planTagRename(records, oldTag, newTag) {
    var from = String(oldTag || '').trim();
    var to = String(newTag || '').trim();
    if (!from) return [];
    var patches = [];
    (Array.isArray(records) ? records : []).forEach(function (rec) {
      if (!rec || !Array.isArray(rec.tags) || rec.tags.indexOf(from) === -1) return;
      var seen = Object.create(null);
      var nextTags = [];
      rec.tags.forEach(function (t) {
        var mapped = t === from ? to : String(t || '').trim();
        if (!mapped || seen[mapped]) return;
        seen[mapped] = true;
        nextTags.push(mapped);
      });
      patches.push({ id: rec.id, tags: nextTags });
    });
    return patches;
  }

  function recommendTagsForRecord(rec) {
    if (!rec || typeof rec !== 'object') return [];
    var md = String(rec.markdown || rec.content || '');
    var lower = (String(rec.title || '') + ' ' + md).toLowerCase();
    var out = [];
    function push(t) { if (t && out.indexOf(t) === -1) out.push(t); }
    if (/```[\s\S]*?```/.test(md)) push('code');
    if (/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(md)) push('math');
    if (/\b(sql|select|postgres|mysql|redis)\b/.test(lower)) push('database');
    if (/\b(python|pytorch|numpy|pandas)\b/.test(lower)) push('python');
    if (/\b(javascript|typescript|node|react|vue)\b/.test(lower)) push('frontend');
    if (/\b(rust|cargo|borrow)\b/.test(lower)) push('rust');
    if (/\b(paper|arxiv|bibtex|theorem)\b/.test(lower)) push('research');
    if (rec.platform) push(String(rec.platform).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, ''));
    return out.slice(0, 4);
  }

  function buildHealthReport(records, srsMap) {
    var list = Array.isArray(records) ? records : [];
    var total = list.length;
    var mastered = 0;
    var untagged = 0;
    list.forEach(function (r) {
      if (!r) return;
      if (r.readStatus === 'mastered') mastered += 1;
      if (!Array.isArray(r.tags) || !r.tags.length) untagged += 1;
    });
    var kg = root.ChatSavorKnowledgeGraph;
    var orphans = kg && typeof kg.findOrphanNodes === 'function' ? kg.findOrphanNodes(list) : [];
    var brokenLinks = findBrokenWikilinks(list);
    var srsApi = root.ChatSavorSrsReview;
    var dueSrs = 0;
    if (srsApi && srsMap && typeof srsMap === 'object') {
      var cards = Object.keys(srsMap).map(function (k) { return { srs: srsMap[k] }; });
      dueSrs = srsApi.getStats(cards).due;
    }
    return {
      totalNotes: total,
      masteryPercent: total ? Math.round((mastered / total) * 100) : 0,
      orphanCount: orphans.length,
      brokenLinkCount: brokenLinks.length,
      untaggedCount: untagged,
      dueSrsCount: dueSrs,
      orphans: orphans,
      brokenLinks: brokenLinks,
      tags: collectTagStats(list)
    };
  }

  root.ChatSavorKbHealth = {
    findBrokenWikilinks: findBrokenWikilinks,
    collectTagStats: collectTagStats,
    planTagRename: planTagRename,
    recommendTagsForRecord: recommendTagsForRecord,
    buildHealthReport: buildHealthReport
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
