// Multi-platform social & tech-blog formatter:
// - Zhihu / Juejin / CSDN Markdown adaptations
// - X / Twitter Thread splitter with weighted 280-char counting
// Zero-dependency, 100% local offline.
(function (root) {
  'use strict';

  var PLATFORM_LABELS = {
    zhihu: '知乎',
    juejin: '掘金',
    csdn: 'CSDN'
  };

  function stripYamlFrontmatter(md) {
    var text = String(md || '');
    return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
  }

  function convertExternalLinksToFootnotes(md) {
    var refs = [];
    var seen = {};
    var body = String(md || '').replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, function (match, label, url) {
      if (label === url) return match;
      var idx = seen[url];
      if (!idx) {
        idx = refs.length + 1;
        seen[url] = idx;
        refs.push({ idx: idx, label: label, url: url });
      }
      return label + '[' + idx + ']';
    });
    if (!refs.length) return body;
    var foot = ['\n\n---\n\n### 参考链接'];
    refs.forEach(function (r) {
      foot.push('[' + r.idx + '] ' + r.label + ': ' + r.url);
    });
    return body + foot.join('\n');
  }

  function normalizeHeadings(md, minLevel) {
    var min = Math.max(1, Math.min(6, minLevel || 2));
    var lines = String(md || '').split('\n');
    var inFence = false;
    return lines.map(function (line) {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      var m = /^(#{1,6})(\s+.*)$/.exec(line);
      if (!m) return line;
      var level = Math.max(min, m[1].length);
      return '#'.repeat(Math.min(6, level)) + m[2];
    }).join('\n');
  }

  function formatForPlatform(markdown, platform, options) {
    var opts = options || {};
    var target = String(platform || 'zhihu').toLowerCase();
    var body = stripYamlFrontmatter(markdown).trim();

    if (target === 'zhihu') {
      // Zhihu prefers clean headings (H2+), footnote-style external links, and compact block math.
      body = normalizeHeadings(body, 2);
      if (opts.footnotes !== false) body = convertExternalLinksToFootnotes(body);
      return {
        platform: 'zhihu',
        label: PLATFORM_LABELS.zhihu,
        markdown: body
      };
    }

    if (target === 'juejin') {
      // Juejin supports standard Markdown and optional theme frontmatter hint.
      var prefix = opts.theme ? '---\ntheme: ' + String(opts.theme).replace(/[\r\n]/g, '') + '\n---\n\n' : '';
      return {
        platform: 'juejin',
        label: PLATFORM_LABELS.juejin,
        markdown: prefix + body
      };
    }

    if (target === 'csdn') {
      // CSDN body editors work best starting from H2, with external links listed clearly.
      body = normalizeHeadings(body, 2);
      if (opts.footnotes !== false) body = convertExternalLinksToFootnotes(body);
      return {
        platform: 'csdn',
        label: PLATFORM_LABELS.csdn,
        markdown: body
      };
    }

    return { platform: target, label: target, markdown: body };
  }

  function weightedLength(text) {
    var s = String(text || '');
    // Replace URLs with fixed 23-char placeholder per X counting rules.
    var normalized = s.replace(/https?:\/\/[^\s]+/g, 'U'.repeat(23));
    var total = 0;
    for (var i = 0; i < normalized.length; i++) {
      var code = normalized.codePointAt(i);
      if (code > 0xffff) i += 1;
      // CJK / fullwidth characters count as 2; standard ASCII counts as 1.
      total += code >= 0x1100 ? 2 : 1;
    }
    return total;
  }

  function splitLongSegment(segment, budget) {
    var parts = [];
    var remaining = segment.trim();
    while (remaining && weightedLength(remaining) > budget) {
      var cut = -1;
      var acc = 0;
      var lastSpace = -1;
      var lastPunct = -1;
      for (var i = 0; i < remaining.length; i++) {
        var ch = remaining[i];
        var w = remaining.codePointAt(i) >= 0x1100 ? 2 : 1;
        if (acc + w > budget) break;
        acc += w;
        if (/[。！？；.!?;]/.test(ch)) lastPunct = i + 1;
        if (/\s/.test(ch)) lastSpace = i + 1;
        cut = i + 1;
      }
      var splitAt = lastPunct > Math.floor(cut * 0.4)
        ? lastPunct
        : (lastSpace > Math.floor(cut * 0.5) ? lastSpace : Math.max(1, cut));
      parts.push(remaining.slice(0, splitAt).trim());
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) parts.push(remaining);
    return parts;
  }

  function tokenizePreservingFences(md) {
    var lines = String(md || '').split('\n');
    var tokens = [];
    var buf = [];
    var inFence = false;
    lines.forEach(function (line) {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
        if (!inFence) {
          if (buf.length) {
            tokens.push({ isCode: false, text: buf.join('\n').trim() });
            buf = [];
          }
          inFence = true;
          buf.push(line);
        } else {
          buf.push(line);
          tokens.push({ isCode: true, text: buf.join('\n').trim() });
          buf = [];
          inFence = false;
        }
        return;
      }
      if (!inFence && !line.trim()) {
        if (buf.length) {
          tokens.push({ isCode: false, text: buf.join('\n').trim() });
          buf = [];
        }
        return;
      }
      buf.push(line);
    });
    if (buf.length) tokens.push({ isCode: inFence, text: buf.join('\n').trim() });
    return tokens.filter(function (t) { return t.text.length > 0; });
  }

  function splitThread(markdown, options) {
    var opts = options || {};
    var maxWeight = Math.max(80, Number(opts.maxWeight) || 280);
    var addNumbering = opts.numbering !== false;
    var suffixReserve = addNumbering ? 8 : 0; // room for " (12/12)"
    var budget = Math.max(40, maxWeight - suffixReserve);
    var clean = stripYamlFrontmatter(markdown).trim();
    if (!clean) return [];

    var tokens = tokenizePreservingFences(clean);
    var chunks = [];
    var current = '';

    tokens.forEach(function (tok) {
      if (!tok.isCode && weightedLength(tok.text) > budget) {
        if (current) {
          chunks.push(current);
          current = '';
        }
        splitLongSegment(tok.text, budget).forEach(function (p) { chunks.push(p); });
        return;
      }
      var candidate = current ? (current + '\n\n' + tok.text) : tok.text;
      if (weightedLength(candidate) <= budget) {
        current = candidate;
      } else {
        if (current) chunks.push(current);
        current = tok.isCode && weightedLength(tok.text) > budget
          ? tok.text
          : tok.text;
      }
    });
    if (current) chunks.push(current);

    var total = chunks.length;
    return chunks.map(function (text, idx) {
      var numbered = addNumbering && total > 1 ? (text + '\n\n' + (idx + 1) + '/' + total) : text;
      return {
        index: idx + 1,
        total: total,
        text: numbered,
        weight: weightedLength(numbered)
      };
    });
  }

  root.ChatSavorSocial = {
    PLATFORM_LABELS: PLATFORM_LABELS,
    formatForPlatform: formatForPlatform,
    weightedLength: weightedLength,
    splitThread: splitThread
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
