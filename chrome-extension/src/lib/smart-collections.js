// ChatSavor — Declarative Local Smart Collections.
// Filters local history records by declarative rules and builds Markdown / rich single-file HTML booklets / ZIP entries.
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
    },
    {
      id: 'srs-hard-review',
      name: '近期生疏待巩固',
      rule: { srsHardOnly: true }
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
      starredOnly: r.starredOnly === true,
      srsHardOnly: r.srsHardOnly === true
    };
  }

  function isRecordSrsHard(rec, srsMap) {
    if (!rec) return false;
    if (rec.srs && rec.srs.lastRating === 'hard') return true;
    var map = srsMap && typeof srsMap === 'object' ? srsMap : null;
    if (!map) return false;
    var entry = map['history_' + rec.id] || map['highlight_' + rec.id] || map[rec.id];
    return !!(entry && entry.lastRating === 'hard');
  }

  function filterRecords(records, rule, options) {
    var list = Array.isArray(records) ? records : [];
    var r = normalizeRule(rule);
    var now = (options && Number(options.now)) || Date.now();
    var srsMap = (options && options.srsMap) || null;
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
      if (r.srsHardOnly && !isRecordSrsHard(rec, srsMap)) return false;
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
      '> 共收录 ' + items.length + ' 篇本地笔记 · 由 ChatSavor 智能专题合集生成',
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

  function renderNoteBodyHtml(mdText, options) {
    var raw = String(mdText || '').trim();
    if (!raw) return '<p class="empty">（无正文）</p>';
    var renderFn = options && typeof options.renderMarkdown === 'function' ? options.renderMarkdown : null;
    if (!renderFn && root.ChatSavorMarkdown && typeof root.ChatSavorMarkdown.renderPreview === 'function') {
      renderFn = function (src) { return root.ChatSavorMarkdown.renderPreview(src); };
    }
    if (renderFn) {
      try {
        var html = String(renderFn(raw) || '');
        if (root.ChatSavorDom && typeof root.ChatSavorDom.sanitizeHtml === 'function') {
          html = root.ChatSavorDom.sanitizeHtml(html);
        } else {
          html = html
            .replace(/<script\b[\s\S]*?<\/script>/gi, '')
            .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
            .replace(/\b(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
        }
        return '<div class="note-body">' + html + '</div>';
      } catch (ignored) {}
    }
    return '<pre>' + escapeHtml(raw) + '</pre>';
  }

  function buildCollectionHtml(name, records, rule, options) {
    var title = String(name || '智能专题合集').trim();
    var items = rule ? filterRecords(records, rule) : (Array.isArray(records) ? records : []);
    var toc = items.map(function (rec, idx) {
      return '<li><a href="#note-' + idx + '">' + escapeHtml(rec.title || ('笔记 ' + (idx + 1))) + '</a></li>';
    }).join('');
    var body = items.map(function (rec, idx) {
      var meta = [rec.platform, rec.url].filter(Boolean).map(escapeHtml).join(' · ');
      var tags = Array.isArray(rec.tags) && rec.tags.length
        ? '<div class="tags">' + rec.tags.map(function (t) { return '<span class="tag">#' + escapeHtml(t) + '</span>'; }).join('') + '</div>'
        : '';
      return '<article id="note-' + idx + '" data-search="' + escapeHtml([rec.title, rec.platform, (rec.tags || []).join(' ')].join(' ').toLowerCase()) + '"><h2>' + (idx + 1) + '. ' +
        escapeHtml(rec.title || ('笔记 ' + (idx + 1))) + '</h2>' +
        (meta ? '<p class="meta">' + meta + '</p>' : '') +
        tags +
        renderNoteBodyHtml(rec.markdown || rec.content || '', options) + '</article>';
    }).join('');
    var readingTheme = (options && (options.theme === 'sepia' || options.theme === 'dark')) ? options.theme : 'light';
    var htmlClass = readingTheme === 'light' ? '' : (' class="' + readingTheme + '"');
    return '<!DOCTYPE html><html lang="zh-CN"' + htmlClass + '><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + '</title>' +
      '<style>:root{--bg:#f8fafc;--card:#fff;--text:#1e293b;--muted:#64748b;--border:#e2e8f0;--accent:#4f46e5;--code:#f1f5f9}' +
      'html.sepia{--bg:#f6f1e7;--card:#fcf9f2;--text:#3b2f24;--muted:#7a6856;--border:#e3d8c6;--accent:#9a5b13;--code:#efe6d5}' +
      'html.dark{--bg:#0f172a;--card:#1e293b;--text:#e2e8f0;--muted:#94a3b8;--border:#334155;--accent:#818cf8;--code:#0b1220}' +
      'body{font-family:system-ui,-apple-system,sans-serif;margin:0;line-height:1.7;color:var(--text);background:var(--bg)}' +
      '.wrap{display:grid;grid-template-columns:250px 1fr;max-width:1180px;margin:0 auto;gap:20px;padding:20px}' +
      '@media(max-width:860px){.wrap{grid-template-columns:1fr}}' +
      'aside{position:sticky;top:16px;align-self:start;max-height:calc(100vh - 32px);overflow:auto;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px}' +
      '.toolbar{display:flex;gap:8px;margin-bottom:10px}.toolbar input{flex:1;padding:6px 8px;border:1px solid var(--border);border-radius:6px;background:var(--bg);color:var(--text);font-size:12px}' +
      '.toolbar button{padding:6px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg);color:var(--text);cursor:pointer;font-size:12px}' +
      'nav ol{padding-left:18px;margin:8px 0 0;font-size:13px}nav li{margin:4px 0}nav a{color:var(--accent);text-decoration:none}nav a:hover{text-decoration:underline}' +
      'main{min-width:0}h1{margin:0 0 6px}article{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:20px 22px;margin:16px 0}' +
      '.meta{font-size:12px;color:var(--muted);margin:0 0 10px;word-break:break-all}.tags{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}' +
      '.tag{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--code);color:var(--accent)}' +
      'pre{white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;font-family:ui-monospace,monospace;font-size:13px;background:var(--code);padding:12px;border-radius:8px;margin:10px 0}' +
      '.note-body table{border-collapse:collapse;width:100%;margin:10px 0}.note-body th,.note-body td{border:1px solid var(--border);padding:6px 10px;text-align:left}' +
      '.note-body blockquote{border-left:3px solid var(--accent);margin:10px 0;padding:4px 12px;color:var(--muted)}' +
      '.note-body img{max-width:100%;height:auto;border-radius:6px}</style>' +
      '</head><body><div class="wrap"><aside><div class="toolbar"><input id="cs-filter" type="search" placeholder="筛选章节…"><button id="cs-theme" type="button">明/暗</button></div>' +
      '<nav><strong>目录 (' + items.length + ')</strong><ol>' + toc + '</ol></nav></aside><main><h1>' + escapeHtml(title) + '</h1>' +
      '<p class="meta">共收录 ' + items.length + ' 篇本地笔记 · ChatSavor 离线知识册</p>' +
      (body || '<p>当前条件下暂无匹配的本地笔记。</p>') +
      '</main></div><script>(function(){var i=document.getElementById("cs-filter");if(i){i.addEventListener("input",function(){var q=i.value.trim().toLowerCase();document.querySelectorAll("article").forEach(function(a){a.style.display=!q||a.textContent.toLowerCase().indexOf(q)!==-1?"":"none";});});}' +
      'var b=document.getElementById("cs-theme");if(b){b.addEventListener("click",function(){document.documentElement.classList.toggle("dark");});}})();</script></body></html>';
  }

  function sanitizeFilenameSegment(raw, fallback) {
    var clean = String(raw || '').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
    return clean || (fallback || 'note');
  }

  function buildCollectionZipEntries(name, records, rule) {
    var title = String(name || '智能专题合集').trim();
    var items = rule ? filterRecords(records, rule) : (Array.isArray(records) ? records : []);
    var indexLines = ['# ' + title, '', '> 共收录 ' + items.length + ' 篇本地笔记 · ChatSavor 智能专题合集', '', '## 目录', ''];
    var entries = [];
    items.forEach(function (rec, idx) {
      var seq = String(idx + 1).padStart(2, '0');
      var base = seq + '_' + sanitizeFilenameSegment(rec.title, 'note-' + seq) + '.md';
      indexLines.push((idx + 1) + '. [' + String(rec.title || ('笔记 ' + (idx + 1))) + '](./' + base + ')' + (rec.platform ? ' — ' + rec.platform : ''));
      var noteMd = [
        '# ' + String(rec.title || ('笔记 ' + (idx + 1))),
        '',
        rec.platform ? '- 平台：' + rec.platform : '',
        rec.url ? '- 来源：' + rec.url : '',
        '',
        String(rec.markdown || rec.content || '').trim(),
        ''
      ].filter(function (l, i, arr) { return l !== '' || (i > 0 && arr[i - 1] !== ''); }).join('\n');
      entries.push({ name: base, data: noteMd });
    });
    entries.unshift({ name: '00_合集索引.md', data: indexLines.join('\n') + '\n' });
    return entries;
  }

  root.ChatSavorSmartCollections = {
    BUILTIN_COLLECTIONS: BUILTIN_COLLECTIONS,
    normalizeRule: normalizeRule,
    filterRecords: filterRecords,
    buildCollectionMarkdown: buildCollectionMarkdown,
    buildCollectionHtml: buildCollectionHtml,
    buildCollectionZipEntries: buildCollectionZipEntries
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
