// ChatSavor v3.0.0 — Scholar & Research Verification Toolkit:
// - Formula preflight checker (unclosed delimiters, risky LaTeX macros)
// - RIS / CSL-JSON citation exporters (Zotero / EndNote / JabRef compatible)
// - Multi-model citation cross-check matrix (consensus vs isolated sources)
// Zero-dependency, 100% local offline.
(function (root) {
  'use strict';

  var RISKY_MACROS = ['\\def', '\\gdef', '\\newcommand', '\\renewcommand', '\\tikz', '\\input', '\\include', '\\write18'];

  function preflightMath(markdown) {
    var lines = String(markdown || '').split('\n');
    var inFence = false;
    var issues = [];
    var blockDelimCount = 0;

    lines.forEach(function (line, idx) {
      var lineNo = idx + 1;
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
        inFence = !inFence;
        return;
      }
      if (inFence) return;

      // Strip inline code spans before scanning math delimiters.
      var clean = line.replace(/`[^`\n]+`/g, '');

      // Check risky LaTeX macros
      RISKY_MACROS.forEach(function (macro) {
        if (clean.indexOf(macro) !== -1) {
          issues.push({ line: lineNo, severity: 'warn', code: 'RISKY_MACRO', message: '检测到高风险/降级宏 ' + macro + '，Word OMML 或 KaTeX 可能无法直接渲染。' });
        }
      });

      // Count $$ block delimiters
      var ddMatches = clean.match(/\$\$/g) || [];
      blockDelimCount += ddMatches.length;

      // Remove $$ pairs and escaped \$ before checking inline $
      var inlineScan = clean.replace(/\$\$/g, '').replace(/\\\$/g, '');
      var singleDollars = (inlineScan.match(/\$/g) || []).length;
      if (singleDollars % 2 === 1) {
        issues.push({ line: lineNo, severity: 'error', code: 'UNCLOSED_INLINE_MATH', message: '本行行内公式定界符 $ 数量为奇数，可能存在未闭合公式。' });
      }
      var openParen = (clean.match(/\\\(/g) || []).length;
      var closeParen = (clean.match(/\\\)/g) || []).length;
      if (openParen !== closeParen) {
        issues.push({ line: lineNo, severity: 'error', code: 'UNCLOSED_PAREN_MATH', message: '本行 \\( 与 \\) 数量不匹配。' });
      }
    });

    if (blockDelimCount % 2 === 1) {
      issues.push({ line: lines.length, severity: 'error', code: 'UNCLOSED_BLOCK_MATH', message: '全文块级公式定界符 $$ 数量为奇数，可能吞噬后续正文。' });
    }

    return {
      ok: !issues.some(function (i) { return i.severity === 'error'; }),
      issueCount: issues.length,
      errorCount: issues.filter(function (i) { return i.severity === 'error'; }).length,
      warnCount: issues.filter(function (i) { return i.severity === 'warn'; }).length,
      issues: issues
    };
  }

  function normalizeUrl(url) {
    try {
      var u = new URL(String(url || '').trim());
      u.hash = '';
      var out = u.toString();
      return out.endsWith('/') ? out.slice(0, -1) : out;
    } catch (ignored) {
      return String(url || '').trim();
    }
  }

  function extractCitationsFromText(markdown) {
    var out = [];
    var seen = Object.create(null);
    var re = /\[([^\]]{1,120})\]\((https?:\/\/[^\s)]+)\)/g;
    var m;
    while ((m = re.exec(String(markdown || ''))) !== null) {
      var norm = normalizeUrl(m[2]);
      if (!norm || seen[norm]) continue;
      seen[norm] = true;
      out.push({ title: m[1].trim(), url: norm });
    }
    return out;
  }

  function exportRis(citations) {
    var lines = [];
    (citations || []).forEach(function (c, idx) {
      if (!c || (!c.url && !c.title)) return;
      lines.push('TY  - ELEC');
      lines.push('TI  - ' + String(c.title || ('Reference ' + (idx + 1))).replace(/[\r\n]+/g, ' '));
      if (c.author) lines.push('AU  - ' + String(c.author).replace(/[\r\n]+/g, ' '));
      if (c.year) lines.push('PY  - ' + String(c.year));
      if (c.url) lines.push('UR  - ' + String(c.url));
      if (c.platform) lines.push('N1  - Cited by ' + String(c.platform));
      lines.push('ER  - ');
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function exportCslJson(citations) {
    var items = (citations || []).filter(function (c) { return c && (c.url || c.title); }).map(function (c, idx) {
      var entry = {
        id: c.id || ('chatsavor-ref-' + (idx + 1)),
        type: 'webpage',
        title: String(c.title || ('Reference ' + (idx + 1))),
        URL: String(c.url || '')
      };
      if (c.author) entry.author = [{ literal: String(c.author) }];
      if (c.year && /^\d{4}$/.test(String(c.year))) entry.issued = { 'date-parts': [[Number(c.year)]] };
      return entry;
    });
    return JSON.stringify(items, null, 2);
  }

  function crossCheckCitations(modelItems) {
    var map = Object.create(null);
    var totalModels = 0;
    (modelItems || []).forEach(function (item) {
      if (!item) return;
      totalModels += 1;
      var model = String(item.platform || item.model || ('Model ' + totalModels));
      var cites = Array.isArray(item.citations) && item.citations.length
        ? item.citations
        : extractCitationsFromText(item.markdown || item.content || '');
      var seenInModel = Object.create(null);
      cites.forEach(function (c) {
        var norm = normalizeUrl(c && c.url || c);
        if (!norm || seenInModel[norm]) return;
        seenInModel[norm] = true;
        if (!map[norm]) map[norm] = { url: norm, title: (c && c.title) || norm, models: [], count: 0 };
        map[norm].models.push(model);
        map[norm].count += 1;
      });
    });

    var all = Object.keys(map).map(function (k) {
      var entry = map[k];
      entry.status = entry.count >= 2 ? 'consensus' : 'isolated';
      return entry;
    }).sort(function (a, b) { return b.count - a.count || a.url.localeCompare(b.url); });

    return {
      totalModels: totalModels,
      totalUniqueUrls: all.length,
      consensus: all.filter(function (x) { return x.status === 'consensus'; }),
      isolated: all.filter(function (x) { return x.status === 'isolated'; }),
      all: all
    };
  }

  root.ChatSavorScholar = {
    preflightMath: preflightMath,
    extractCitationsFromText: extractCitationsFromText,
    exportRis: exportRis,
    exportCslJson: exportCslJson,
    crossCheckCitations: crossCheckCitations
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
