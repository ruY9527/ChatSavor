// ChatSavor v6.0.0 — Declarative Local Smart Collections.
// Filters local history records by declarative rules and builds Markdown / single-file HTML booklets.
// 100% local offline, zero external dependencies, strict HTML escaping.
(function (root) {
  'use strict';

  var BUILTIN_COLLECTIONS = [
    {
      id: 'recent-30d-formula',
      name: '近 30 天含公式笔记',
      rule: { days: 30, hasFormula: true }
    },
    {
      id: 'unread-deep-dives',
      name: '待阅读深度对话',
      rule: { readStatus: 'unread' }
    },
    {
      id: 'starred-vault',
      name: '星标精选合集',
      rule: { starredOnly: true }
    },
    {
      id: 'code-cookbook',
      name: '代码实战手册',
      rule: { hasCode: true }
    }
  ];

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function hasFormulaContent(rec) {
    if (rec && rec.hasFormula === true) return true;
    var md = String((rec && (rec.markdown || rec.content)) || '');
    return /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/.test(md);
  }

  function hasCodeContent(rec) {
    if (rec && rec.hasCode === true) return true;
    var md = String((rec && (rec.markdown || rec.content)) || '');
    return /```[\s\S]*?```/.test(md);
  }

  function hasImageContent(rec) {
    if (rec && rec.hasImages === true) return true;
    var md = String((rec && (rec.markdown || rec.content)) || '');
    return /!\[[^\]]*\]\([^)]+\)/.test(md);
  }

  function normalizeRule(rule) {
    var r = rule && typeof rule === 'object' ? rule : {};
    return {
      days: r.days > 0 ? Math.min(3650, Math.floor(Number(r.days))) : 0,
      platform: String(r.platform || '').trim().toLowerCase(),
      tag: String(r.tag || '').trim().toLowerCase(),
      keyword: String(r.keyword || '').trim().toLowerCase(),
      readStatus: String(r.readStatus || '').trim().toLowerCase(),
      hasFormula: r.hasFormula === true,
      hasCode: r.hasCode === true,
      hasImages: r.hasImages === true,
      starredOnly: r.starredOnly === true
    };
  }

  function filterRecords(records, rule, options) {
    var list = Array.isArray(records) ? records : [];
    var r = normalizeRule(rule);
    var now = (options && Number(options.now)) || Date.now();
    var cutoff = r.days > 0 ? now - r.days * 86400000 : 0;

    return list.filter(function (rec) {
      if (!rec || typeof rec !== 'object') return false;
      if (cutoff > 0) {
        var ts = Number(rec.timestamp || rec.createdAt || rec.updatedAt || 0);
        if (ts && ts < cutoff) return false;
      }
      if (r.platform) {
        var plat = String(rec.platform || rec.platformId || '').toLowerCase();
        if (plat.indexOf(r.platform) === -1) return false;
      }
      if (r.tag) {
        var tags = Array.isArray(rec.tags) ? rec.tags : [];
        var hasTag = tags.some(function (t) { return String(t || '').toLowerCase() === r.tag; });
        if (!hasTag) return false;
      }
      if (r.readStatus) {
        var status = String(rec.readStatus || 'unread').toLowerCase();
        if (status !== r.readStatus) return false;
      }
      if (r.starredOnly && !rec.starred) return false;
      if (r.hasFormula && !hasFormulaContent(rec)) return false;
      if (r.hasCode && !hasCodeContent(rec)) return false;
      if (r.hasImages && !hasImageContent(rec)) return false;
      if (r.keyword) {
        var hay = [rec.title, rec.platform, (rec.tags || []).join(' '), rec.markdown || rec.content || '']
          .join(' ').toLowerCase();
        if (hay.indexOf(r.keyword) === -1) return false;
      }
      return true;
    });
  }

  function buildCollectionMarkdown(name, records, rule) {
    var title = String(name || '智能专题合集').trim();
    var items = rule ? filterRecords(records, rule) : (Array.isArray(records) ? records : []);
    var lines = [
      '# ' + title,
      '',
      '> 共收录 ' + items.length + ' 篇本地笔记 · 由 ChatSavor v6.0.0 智能专题合集生成',
      ''
    ];
    if (items.length) {
      lines.push('## 目录', '');
      items.forEach(function (rec, idx) {
        var label = String(rec.title || ('笔记 ' + (idx + 1)));
        lines.push((idx + 1) + '. ' + label + (rec.platform ? '（' + rec.platform + '）' : ''));
      });
      lines.push('', '---', '');
      items.forEach(function (rec, idx) {
        var heading = String(rec.title || ('笔记 ' + (idx + 1)));
        lines.push('## ' + (idx + 1) + '. ' + heading, '');
        if (rec.platform) lines.push('- 平台：' + rec.platform);
        if (rec.url) lines.push('- 来源：' + rec.url);
        lines.push('', String(rec.markdown || rec.content || '').trim(), '', '---', '');
      });
    } else {
      lines.push('_当前条件下暂无匹配的本地笔记。_');
    }
    return lines.join('\n').trim() + '\n';
  }

  function buildCollectionHtml(name, records, rule) {
    var title = String(name || '智能专题合集').trim();
    var items = rule ? filterRecords(records, rule) : (Array.isArray(records) ? records : []);
    var toc = items.map(function (rec, idx) {
      return '<li><a href="#note-' + idx + '">' + escapeHtml(rec.title || ('笔记 ' + (idx + 1))) + '</a></li>';
    }).join('');
    var body = items.map(function (rec, idx) {
      var meta = [rec.platform, rec.url].filter(Boolean).map(escapeHtml).join(' · ');
      return '<article id="note-' + idx + '"><h2>' + (idx + 1) + '. ' +
        escapeHtml(rec.title || ('笔记 ' + (idx + 1))) + '</h2>' +
        (meta ? '<p class="meta">' + meta + '</p>' : '') +
        '<pre>' + escapeHtml(String(rec.markdown || rec.content || '').trim()) + '</pre></article>';
    }).join('');
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<title>' + escapeHtml(title) + '</title>' +
      '<style>body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:32px auto;padding:0 20px;line-height:1.65;color:#1e293b;background:#f8fafc}' +
      'h1{margin-bottom:8px}nav{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:12px 20px;margin:20px 0}' +
      'article{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:18px 20px;margin:16px 0}' +
      '.meta{font-size:12px;color:#64748b;margin:0 0 10px}pre{white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,monospace;font-size:13px;background:#f1f5f9;padding:12px;border-radius:8px;margin:0}</style>' +
      '</head><body><h1>' + escapeHtml(title) + '</h1>' +
      '<p class="meta">共收录 ' + items.length + ' 篇本地笔记 · ChatSavor v6.0.0 离线知识册</p>' +
      '<nav><strong>目录</strong><ol>' + toc + '</ol></nav>' +
      (body || '<p>当前条件下暂无匹配的本地笔记。</p>') +
      '</body></html>';
  }

  root.ChatSavorSmartCollections = {
    BUILTIN_COLLECTIONS: BUILTIN_COLLECTIONS,
    normalizeRule: normalizeRule,
    filterRecords: filterRecords,
    buildCollectionMarkdown: buildCollectionMarkdown,
    buildCollectionHtml: buildCollectionHtml
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
