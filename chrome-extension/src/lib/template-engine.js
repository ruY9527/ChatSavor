// ChatSavor — lightweight template engine for filenames and frontmatter.
// Pure string substitution: no eval, no new Function, no network.
// Exposed as window.ChatSavorTemplate. Loaded before content/metadata.js.
(function () {
  'use strict';

  var DEFAULT_FILENAME_TEMPLATE = '{{date}}_{{platform}}_{{title}}';
  var DEFAULT_CUSTOM_TEMPLATE = '---\ntitle: "{{title}}"\nplatform: {{platform}}\nsource: {{url}}\nexported_at: {{datetime}}\ntags:\n  - ai-chat\n---\n';
  var ILLEGAL = /[<>:"/\\|?*\x00-\x1F]/g;
  var PLACEHOLDER = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g;

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function dateParts(meta) {
    var source = meta || {};
    var date = String(source.date || '').trim();
    var datetime = String(source.datetime || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      var fromDatetime = /^(\d{4}-\d{2}-\d{2})/.exec(datetime);
      if (fromDatetime) {
        date = fromDatetime[1];
      } else {
        var now = new Date();
        date = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
      }
    }
    var clock = /(\d{2}):(\d{2})/.exec(datetime);
    if (!clock) {
      var current = new Date();
      clock = [pad(current.getHours()) + ':' + pad(current.getMinutes()), pad(current.getHours()), pad(current.getMinutes())];
    }
    return {
      date: date,
      year: date.slice(0, 4),
      month: date.slice(5, 7),
      day: date.slice(8, 10),
      hour: clock[1],
      minute: clock[2],
      datetime: date + ' ' + clock[1] + ':' + clock[2],
    };
  }

  function cleanTitle(title) {
    return String(title == null ? '' : title)
      .replace(ILLEGAL, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'ai-response';
  }

  function platformSlug(meta) {
    var id = String(meta && (meta.platformId || meta.platform) || 'ai').toLowerCase();
    return id.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ai';
  }

  function buildVars(meta, options) {
    var m = meta || {};
    var opts = options || {};
    var parts = dateParts(m);
    return {
      date: parts.date,
      year: parts.year,
      month: parts.month,
      day: parts.day,
      time: parts.hour + '-' + parts.minute,
      datetime: parts.datetime,
      platform: String(m.platform || 'AI').replace(ILLEGAL, ''),
      platformId: String(m.platformId || platformSlug(m)),
      title: cleanTitle(m.title),
      mode: String(opts.mode || m.mode || 'single'),
      url: String(m.url || ''),
      count: String(opts.count == null ? '' : opts.count),
    };
  }

  // Pure placeholder substitution — unknown placeholders collapse to an empty string.
  function renderTemplate(template, vars) {
    var table = vars || {};
    return String(template == null ? '' : template).replace(PLACEHOLDER, function (match, key) {
      return Object.prototype.hasOwnProperty.call(table, key) ? String(table[key]) : '';
    });
  }

  // Filters '.', '..', drive letters, control characters and Windows-reserved symbols
  // from every path segment, so a template can never escape the vault root.
  function safeSegments(input) {
    var raw = String(input == null ? '' : input).replace(/\\/g, '/');
    var pieces = raw.split('/');
    var out = [];
    for (var i = 0; i < pieces.length; i++) {
      var segment = pieces[i].replace(ILLEGAL, '').replace(/^\.+/, '').trim();
      if (!segment || segment === '.' || segment === '..') continue;
      out.push(segment.replace(/^[-_]+|[-_]+$/g, '') || 'untitled');
    }
    return out;
  }

  function normalizeExt(ext) {
    var value = String(ext == null ? 'md' : ext).replace(/^\.+/, '').replace(ILLEGAL, '').trim();
    return value || 'md';
  }

  function renderFilename(template, meta, ext) {
    var tpl = String(template == null ? '' : template).trim() || DEFAULT_FILENAME_TEMPLATE;
    var rendered = renderTemplate(tpl, buildVars(meta));
    var segments = safeSegments(rendered);
    var suffix = normalizeExt(ext);
    if (!segments.length) segments = [cleanTitle(meta && meta.title)];
    segments[segments.length - 1] = segments[segments.length - 1] + '.' + suffix;
    return segments.join('/');
  }

  function splitRelativePath(path) {
    var segments = safeSegments(path);
    if (!segments.length) return { dir: '', filename: '', path: '' };
    var filename = segments[segments.length - 1];
    var dir = segments.slice(0, -1).join('/');
    return { dir: dir, filename: filename, path: segments.join('/') };
  }

  function baseTags(meta, customTags) {
    var tags = ['ai-chat', platformSlug(meta)];
    var extra = customTags;
    if (typeof extra === 'string') extra = extra.split(',');
    if (extra && extra.length) {
      for (var i = 0; i < extra.length; i++) {
        var tag = String(extra[i] == null ? '' : extra[i]).trim().replace(/^#/, '').replace(/[\s]+/g, '-');
        if (tag && tags.indexOf(tag) === -1) tags.push(tag);
      }
    }
    return tags;
  }

  function yamlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '\\r').replace(/\n/g, '\\n');
  }

  function isoDate(meta) {
    var parts = dateParts(meta);
    return parts.date + 'T' + parts.hour + ':' + parts.minute + ':00';
  }

  function renderFrontmatter(style, meta, options) {
    var opts = options || {};
    if (opts.enabled === false) return '';
    var m = meta || {};
    var tags = baseTags(m, opts.customTags);
    var title = yamlEscape(m.title || 'AI Response');
    var platform = yamlEscape(m.platform || 'AI');
    var source = yamlEscape(m.url || '');
    var exportedAt = yamlEscape(m.datetime || m.date || '');

    if (style === 'logseq') {
      return [
        'title:: ' + (m.title || 'AI Response'),
        'platform:: ' + (m.platform || 'AI'),
        'source:: ' + (m.url || ''),
        'exported_at:: ' + (m.datetime || m.date || ''),
        'tags:: ' + tags.join(', '),
        '',
        '',
      ].join('\n');
    }

    if (style === 'hugo') {
      return [
        '---',
        'title: "' + title + '"',
        'date: ' + isoDate(m),
        'draft: false',
        'categories:',
        '  - ai-chat',
        'tags:',
      ].concat(tags.map(function (tag) { return '  - ' + tag; })).concat([
        'source: "' + source + '"',
        '---',
        '',
      ]).join('\n');
    }

    if (style === 'custom') {
      var tpl = String(opts.template == null || opts.template === '' ? DEFAULT_CUSTOM_TEMPLATE : opts.template);
      var tplVars = buildVars(m);
      // Frontmatter keeps the human title (YAML-escaped for double-quoted templates).
      tplVars.title = yamlEscape(m.title || 'AI Response');
      var rendered = renderTemplate(tpl, tplVars);
      if (!rendered) return '';
      return rendered.charAt(rendered.length - 1) === '\n' ? rendered : rendered + '\n';
    }

    // obsidian (default) — byte-identical to the historical format.
    var lines = [
      '---',
      'title: "' + title + '"',
      'platform: ' + platform,
      'source: ' + source,
      'exported_at: ' + exportedAt,
      'tags:',
    ];
    for (var i = 0; i < tags.length; i++) lines.push('  - ' + tags[i]);
    lines.push('---', '');
    return lines.join('\n');
  }

  var api = {
    DEFAULT_FILENAME_TEMPLATE: DEFAULT_FILENAME_TEMPLATE,
    DEFAULT_CUSTOM_TEMPLATE: DEFAULT_CUSTOM_TEMPLATE,
    buildVars: buildVars,
    cleanTitle: cleanTitle,
    renderTemplate: renderTemplate,
    renderFilename: renderFilename,
    renderFrontmatter: renderFrontmatter,
    safeSegments: safeSegments,
    splitRelativePath: splitRelativePath,
  };

  if (typeof window !== 'undefined') window.ChatSavorTemplate = api;
  else if (typeof globalThis !== 'undefined') globalThis.ChatSavorTemplate = api;
})();
