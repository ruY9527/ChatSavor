// ChatSavor — Deep Research Report Enhancer (TOC generator + BibTeX/APA/IEEE references)
// Zero-dependency, offline. Exposed as window.ChatSavorResearch.
(function() {
  'use strict';

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[`*_~[\]()]/g, '')
      .replace(/[^\w\u4e00-\u9fff\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  }

  function extractHeadings(markdown) {
    var lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    var headings = [];
    var fence = null;
    var slugCounts = Object.create(null);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (fm && fm[1][0] === fence[0] && fm[1].length >= fence.length && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) fence = null;
        continue;
      }
      if (fm) { fence = fm[1]; continue; }
      var hm = /^ {0,3}(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
      if (!hm) continue;
      var text = hm[2].trim();
      if (/^(目录|table of contents)$/i.test(text)) continue;
      var baseSlug = slugify(text);
      slugCounts[baseSlug] = (slugCounts[baseSlug] || 0) + 1;
      var slug = slugCounts[baseSlug] > 1 ? baseSlug + '-' + slugCounts[baseSlug] : baseSlug;
      headings.push({ level: hm[1].length, text: text, slug: slug });
    }
    return headings;
  }

  function buildToc(markdown, options) {
    options = options || {};
    var headings = extractHeadings(markdown);
    if (!headings.length) return '';
    var minLevel = headings.reduce(function(m, h) { return Math.min(m, h.level); }, 6);
    var title = options.title || '目录';
    var lines = ['## ' + title, ''];
    headings.forEach(function(h) {
      var indent = '  '.repeat(Math.max(0, h.level - minLevel));
      lines.push(indent + '- [' + h.text + '](#' + h.slug + ')');
    });
    return lines.join('\n');
  }

  function insertToc(markdown, options) {
    var src = String(markdown || '');
    if (/^##\s+(?:目录|Table of Contents)\s*$/im.test(src)) return src;
    var toc = buildToc(src, options);
    if (!toc) return src;
    // Preserve leading YAML frontmatter if present.
    var fm = /^(---\r?\n[\s\S]*?\r?\n---\r?\n+)/.exec(src);
    if (fm) {
      return fm[1] + toc + '\n\n---\n\n' + src.slice(fm[1].length);
    }
    return toc + '\n\n---\n\n' + src;
  }

  function extractLinks(markdown) {
    var src = String(markdown || '');
    var seen = Object.create(null);
    var results = [];
    // Markdown links [title](https://...)
    var mdLinkRe = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
    var m;
    while ((m = mdLinkRe.exec(src))) {
      var url = m[2].replace(/[.,;:]+$/, '');
      if (seen[url]) continue;
      seen[url] = true;
      var host = '';
      try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (ignored) {}
      results.push({ index: results.length + 1, title: m[1].trim() || host || url, url: url, host: host });
    }
    // Bare URLs not already captured
    var bareRe = /(?:^|[\s(])(https?:\/\/[^\s<>)\]]+)/g;
    while ((m = bareRe.exec(src))) {
      var bUrl = m[1].replace(/[.,;:]+$/, '');
      if (seen[bUrl]) continue;
      seen[bUrl] = true;
      var bHost = '';
      try { bHost = new URL(bUrl).hostname.replace(/^www\./, ''); } catch (ignored) {}
      results.push({ index: results.length + 1, title: bHost || bUrl, url: bUrl, host: bHost });
    }
    return results;
  }

  function bibEscape(str) {
    return String(str || '').replace(/[{}]/g, '').replace(/&/g, '\\&').replace(/%/g, '\\%').trim();
  }

  function formatReferences(citations, style, options) {
    var list = Array.isArray(citations) ? citations : [];
    if (!list.length) return '';
    options = options || {};
    var date = options.date || new Date().toISOString().slice(0, 10);
    var year = date.slice(0, 4);
    var fmt = String(style || 'markdown').toLowerCase();

    if (fmt === 'bibtex') {
      return list.map(function(c, i) {
        var key = 'ref' + (i + 1) + '_' + String(c.host || 'web').replace(/[^a-z0-9]/gi, '').slice(0, 12);
        return [
          '@misc{' + key + ',',
          '  title = {' + bibEscape(c.title || c.url) + '},',
          '  howpublished = {\\url{' + c.url + '}},',
          '  year = {' + year + '},',
          '  note = {Accessed: ' + date + '}',
          '}',
        ].join('\n');
      }).join('\n\n') + '\n';
    }

    if (fmt === 'apa') {
      return list.map(function(c, i) {
        var site = c.host || 'Web Source';
        return (i + 1) + '. ' + site + '. (' + year + '). *' + (c.title || c.url) + '*. Retrieved ' + date + ', from ' + c.url;
      }).join('\n') + '\n';
    }

    if (fmt === 'ieee') {
      return list.map(function(c, i) {
        return '[' + (i + 1) + '] "' + (c.title || c.url) + '," ' + (c.host || 'Online') + '. [Online]. Available: ' + c.url + '. [Accessed: ' + date + '].';
      }).join('\n') + '\n';
    }

    // Default: standard Markdown footnotes
    return list.map(function(c, i) {
      return '[^' + (i + 1) + ']: [' + (c.title || c.url) + '](' + c.url + ')';
    }).join('\n') + '\n';
  }

  function runAcademicPipeline(markdown, options) {
    var opts = options || {};
    var src = String(markdown || '');
    var refFormat = String(opts.refFormat || 'bibtex').toLowerCase();
    var preflight = null;
    if (typeof globalThis !== 'undefined' && globalThis.ChatSavorScholar && typeof globalThis.ChatSavorScholar.preflightFormulas === 'function') {
      preflight = globalThis.ChatSavorScholar.preflightFormulas(src);
    }
    var out = opts.skipToc ? src : insertToc(src, { title: opts.tocTitle || '目录' });
    var links = extractLinks(out);
    var formattedRefs = links.length ? formatReferences(links, refFormat) : '';
    if (formattedRefs && !/^##\s+参考文献/im.test(out)) {
      out = out.trim() + '\n\n---\n\n## 参考文献（' + refFormat.toUpperCase() + '）\n\n' + formattedRefs;
    }
    return {
      markdown: out,
      refCount: links.length,
      refFormat: refFormat,
      preflight: preflight
    };
  }

  var api = {
    extractHeadings: extractHeadings,
    buildToc: buildToc,
    insertToc: insertToc,
    extractLinks: extractLinks,
    formatReferences: formatReferences,
    runAcademicPipeline: runAcademicPipeline,
  };

  if (typeof window !== 'undefined') window.ChatSavorResearch = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorResearch = api;
})();
