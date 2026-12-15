// ChatSavor — zero-dependency EPUB 3.0 builder (offline, zero-build).
// Exposed as window.ChatSavorEpub.
//
// Structure produced (order matters for EPUB readers):
//   mimetype                       -> "application/epub+zip" (STORED, first, no extra field)
//   META-INF/container.xml
//   OEBPS/content.opf
//   OEBPS/nav.xhtml
//   OEBPS/style.css
//   OEBPS/chapter_01.xhtml ...
(function () {
  'use strict';

  var XHTML_NS = 'http://www.w3.org/1999/xhtml';
  var EPUB_MIME = 'application/epub+zip';
  var CHAPTER_LIMIT = 60;

  function escapeXml(value) {
    return stripIllegalXml(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function stripIllegalXml(value) {
    return String(value == null ? '' : value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function uuid() {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch (ignored) {}
    var hex = '';
    for (var i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16);
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) + '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
  }

  function isoNow() {
    var d = new Date();
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) +
      'T' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + 'Z';
  }

  // ── Chapter splitting ─────────────────────────────────────────────────────
  function isDivider(line) {
    return /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(String(line || ''));
  }

  function firstHeading(text) {
    var lines = String(text || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var m = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(lines[i]);
      if (m) return m[1].trim();
    }
    return '';
  }

  function splitByDividers(markdown) {
    var lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
    var parts = [];
    var current = [];
    var fence = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (fenceMatch && fenceMatch[1].charAt(0) === fence.charAt(0) && fenceMatch[1].length >= fence.length && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) fence = null;
        current.push(line);
        continue;
      }
      if (fenceMatch) { fence = fenceMatch[1]; current.push(line); continue; }
      if (isDivider(line)) {
        parts.push(current.join('\n'));
        current = [];
        continue;
      }
      current.push(line);
    }
    parts.push(current.join('\n'));
    return parts.filter(function(part) { return part.trim().length > 0; });
  }

  function splitByH2(markdown) {
    var lines = String(markdown || '').split('\n');
    var chunks = [];
    var current = [];
    var fence = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (fenceMatch && fenceMatch[1].charAt(0) === fence.charAt(0) && fenceMatch[1].length >= fence.length && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) fence = null;
        current.push(line);
        continue;
      }
      if (fenceMatch) { fence = fenceMatch[1]; current.push(line); continue; }
      if (/^##\s+/.test(line) && current.join('\n').trim()) {
        chunks.push(current.join('\n'));
        current = [line];
        continue;
      }
      current.push(line);
    }
    if (current.join('\n').trim()) chunks.push(current.join('\n'));
    return chunks.filter(function(part) { return part.trim().length > 0; });
  }

  function splitChapters(markdown) {
    var parts = splitByDividers(markdown);
    var chunks = [];
    parts.forEach(function(part) {
      var inner = splitByH2(part);
      (inner.length ? inner : [part]).forEach(function(chunk) { chunks.push(chunk); });
    });
    if (!chunks.length) chunks = [String(markdown || '')];
    return chunks.slice(0, CHAPTER_LIMIT).map(function(chunk, index) {
      var title = firstHeading(chunk);
      if (!title) {
        var trimmed = chunk.replace(/^[ \t]*\n+/, '').trim();
        title = trimmed ? trimmed.split('\n')[0].replace(/^[>*\-\s]+/, '').slice(0, 40) : '第 ' + (index + 1) + ' 章';
      }
      return { index: index + 1, title: title || ('第 ' + (index + 1) + ' 章'), markdown: chunk.trim() };
    });
  }

  // ── HTML -> strict XHTML ──────────────────────────────────────────────────
  function sanitizeOnce(html) {
    var md = window.ChatSavorMarkdown;
    if (md && typeof md.renderRaw === 'function') return md.renderRaw(html);
    var root = document.createElement('div');
    root.innerHTML = String(html || '');
    root.querySelectorAll('script, style, iframe, frame, object, embed, base, link, meta, form, input, textarea, select, button').forEach(function(node) { node.remove(); });
    Array.from(root.querySelectorAll('*')).forEach(function(node) {
      Array.from(node.attributes).forEach(function(attr) {
        var name = attr.name.toLowerCase();
        var value = String(attr.value || '');
        if (name.indexOf('on') === 0 || name === 'srcdoc') { node.removeAttribute(attr.name); return; }
        if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(value)) node.removeAttribute(attr.name);
      });
    });
    return root.innerHTML;
  }

  function toXhtml(html) {
    var clean = sanitizeOnce(html);
    var container = document.createElement('div');
    container.innerHTML = clean;
    // Defensive: never let a script/style survive into an EPUB chapter.
    container.querySelectorAll('script, style, iframe, object, embed, link, meta, base, form').forEach(function(node) { node.remove(); });
    return serializeNode(container, true);
  }

  function serializeNode(node, isRoot) {
    var out = '';
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var MATH_NS = 'http://www.w3.org/1998/Math/MathML';
    Array.from(node.childNodes || []).forEach(function(child) {
      if (child.nodeType === 3) { out += escapeXml(stripIllegalXml(child.nodeValue)); return; }
      if (child.nodeType !== 1) return;
      var isSvg = child.namespaceURI === SVG_NS;
      var tag = isSvg ? (child.localName || child.nodeName || '') : (child.localName || child.nodeName || '').toLowerCase();
      if (!tag) return;
      if (!isSvg && (tag === 'br' || tag === 'img' || tag === 'hr' || tag === 'input')) {
        out += '<' + tag + serializeAttributes(child, false) + '/>';
        return;
      }
      var parentNs = node && node.namespaceURI;
      var ns = '';
      if (child.namespaceURI === MATH_NS && parentNs !== MATH_NS) ns = ' xmlns="' + MATH_NS + '"';
      else if (isSvg && parentNs !== SVG_NS) ns = ' xmlns="' + SVG_NS + '"';
      out += '<' + tag + ns + serializeAttributes(child, isSvg) + '>' + serializeNode(child, false) + '</' + tag + '>';
    });
    return out;
  }

  function serializeAttributes(el, preserveCase) {
    var out = '';
    Array.from(el.attributes || []).forEach(function(attr) {
      var rawName = String(attr.name || '');
      var lower = rawName.toLowerCase();
      if (!lower || lower === 'xmlns' || lower.indexOf('xmlns:') === 0 || lower.indexOf('on') === 0) return;
      var name = preserveCase ? rawName : lower;
      if (name === 'xlink:href') name = 'href';
      else if (name.indexOf(':') !== -1 && name !== 'xml:lang' && name !== 'xml:space') return;
      out += ' ' + name + '="' + escapeXml(stripIllegalXml(attr.value)) + '"';
    });
    return out;
  }

  function chapterXhtml(chapter, meta, total) {
    var render = window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.render === 'function'
      ? window.ChatSavorMarkdown.render
      : null;
    var bodyHtml = render ? render(chapter.markdown) : '<pre>' + escapeXml(chapter.markdown) + '</pre>';
    var xhtml = toXhtml(bodyHtml);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE html>\n' +
      '<html xmlns="' + XHTML_NS + '" xml:lang="zh-CN" lang="zh-CN">\n' +
      '<head>\n' +
      '<meta charset="utf-8"/>\n' +
      '<title>' + escapeXml(chapter.title) + '</title>\n' +
      '<link rel="stylesheet" type="text/css" href="style.css"/>\n' +
      '</head>\n' +
      '<body>\n' +
      '<section class="chapter" id="chapter-' + pad2(chapter.index) + '">\n' +
      '<p class="chapter-label">' + escapeXml((meta.platform || 'AI') + ' · ' + (chapter.index) + ' / ' + total) + '</p>\n' +
      xhtml + '\n' +
      '</section>\n' +
      '</body>\n' +
      '</html>\n';
  }

  function navXhtml(chapters, meta) {
    var items = chapters.map(function(chapter) {
      return '      <li><a href="chapter_' + pad2(chapter.index) + '.xhtml">' + escapeXml(chapter.title) + '</a></li>';
    }).join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE html>\n' +
      '<html xmlns="' + XHTML_NS + '" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN" lang="zh-CN">\n' +
      '<head>\n<meta charset="utf-8"/>\n<title>目录</title>\n<link rel="stylesheet" type="text/css" href="style.css"/>\n</head>\n' +
      '<body>\n' +
      '<nav epub:type="toc" id="toc">\n' +
      '  <h1>' + escapeXml(meta.title || '目录') + '</h1>\n' +
      '  <ol>\n' + items + '\n  </ol>\n' +
      '</nav>\n' +
      '</body>\n</html>\n';
  }

  function containerXml() {
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n' +
      '  <rootfiles>\n' +
      '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>\n' +
      '  </rootfiles>\n' +
      '</container>\n';
  }

  function contentOpf(chapters, meta, identifier) {
    var manifestItems = chapters.map(function(chapter) {
      return '    <item id="chapter_' + pad2(chapter.index) + '" href="chapter_' + pad2(chapter.index) +
        '.xhtml" media-type="application/xhtml+xml"/>';
    }).join('\n');
    var spineItems = chapters.map(function(chapter) {
      return '    <itemref idref="chapter_' + pad2(chapter.index) + '"/>';
    }).join('\n');
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="zh-CN">\n' +
      '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
      '    <dc:identifier id="pub-id">urn:uuid:' + escapeXml(identifier) + '</dc:identifier>\n' +
      '    <dc:title>' + escapeXml(meta.title || 'AI Response') + '</dc:title>\n' +
      '    <dc:creator>' + escapeXml(meta.platform || 'AI') + '</dc:creator>\n' +
      '    <dc:language>zh-CN</dc:language>\n' +
      '    <dc:source>' + escapeXml(meta.url || '') + '</dc:source>\n' +
      '    <meta property="dcterms:modified">' + escapeXml(isoNow()) + '</meta>\n' +
      '  </metadata>\n' +
      '  <manifest>\n' +
      '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>\n' +
      '    <item id="css" href="style.css" media-type="text/css"/>\n' +
      manifestItems + '\n' +
      '  </manifest>\n' +
      '  <spine>\n' + spineItems + '\n  </spine>\n' +
      '</package>\n';
  }

  var STYLE_CSS = [
    'html,body{margin:0;padding:0;}',
    'body{font-family:Georgia,"Songti SC","Noto Serif SC",-apple-system,sans-serif;line-height:1.78;color:#1f2937;background:#fbf9f4;padding:1.2em 1.4em 3em;}',
    'h1{font-size:1.5em;line-height:1.35;margin:1.1em 0 .6em;}',
    'h2{font-size:1.24em;margin:1.3em 0 .5em;}',
    'h3,h4,h5,h6{font-size:1.06em;margin:1em 0 .4em;}',
    'p,li{font-size:1em;margin:.62em 0;}',
    'a{color:#4f46e5;text-decoration:none;}',
    '.chapter-label{font-size:.72em;letter-spacing:.12em;text-transform:uppercase;color:#9a8f7d;margin:0 0 1em;}',
    'pre{background:#f3f4f6;border:1px solid #e5e7eb;border-radius:6px;padding:.7em .9em;overflow-x:auto;font-size:.85em;line-height:1.55;white-space:pre-wrap;word-break:break-word;}',
    'code{font-family:Consolas,Menlo,monospace;font-size:.9em;background:#f3f4f6;padding:.1em .28em;border-radius:3px;}',
    'pre code{background:transparent;padding:0;}',
    'blockquote{border-left:3px solid #c7bfae;background:#f6f2e9;margin:.9em 0;padding:.5em .9em;color:#57534e;}',
    'table{width:100%;border-collapse:collapse;margin:.9em 0;font-size:.9em;}',
    'th,td{border:1px solid #e0dbd1;padding:.34em .5em;text-align:left;vertical-align:top;}',
    'th{background:#f1ece2;font-weight:600;}',
    'img{max-width:100%;height:auto;}',
    '.cs-question-block{border:1px solid #ddd6cb;border-left:3px solid #9a3412;border-radius:6px;background:#f8f4ec;margin:0 0 1.1em;padding:.7em .9em;}',
    '.cs-question-header{display:flex;align-items:center;gap:.45em;font-size:.8em;font-weight:700;color:#9a3412;margin-bottom:.4em;}',
    '.cs-question-badge{display:inline-block;width:1.35em;height:1.35em;line-height:1.35em;text-align:center;border-radius:4px;background:#9a3412;color:#fff;font-size:.9em;}',
    'hr{border:none;border-top:1px solid #ddd6cb;margin:1.2em 0;}',
  ].join('\n');

  function baseNameOf(meta, ext) {
    var name = String((meta && (meta.title || meta.platform)) || 'ai-response')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'ai-response';
    var stamp = meta && meta.date ? meta.date + '_' : '';
    return stamp + name + '.' + ext;
  }

  function buildEpubBlob(markdown, pageMeta, options) {
    options = options || {};
    var meta = pageMeta || {};
    var zip = window.ChatSavorZip || (typeof globalThis !== 'undefined' ? globalThis.ChatSavorZip : null);
    if (!zip || typeof zip.pack !== 'function') throw new Error('ChatSavorZip is not available');

    var chapters = options.chapters || splitChapters(markdown);
    if (!chapters.length) chapters = [{ index: 1, title: meta.title || 'AI Response', markdown: String(markdown || '') }];
    var identifier = options.identifier || uuid();

    var entries = [
      // EPUB 3.0: mimetype MUST be the first entry, STORED, no extra field.
      { name: 'mimetype', data: EPUB_MIME, store: true },
      { name: 'META-INF/container.xml', data: containerXml(), store: true },
      { name: 'OEBPS/content.opf', data: contentOpf(chapters, meta, identifier), store: true },
      { name: 'OEBPS/nav.xhtml', data: navXhtml(chapters, meta), store: true },
      { name: 'OEBPS/style.css', data: STYLE_CSS, store: true },
    ];
    chapters.forEach(function(chapter) {
      entries.push({
        name: 'OEBPS/chapter_' + pad2(chapter.index) + '.xhtml',
        data: chapterXhtml(chapter, meta, chapters.length),
        store: true,
      });
    });

    return {
      blob: zip.pack(entries, EPUB_MIME),
      filename: options.filename || baseNameOf(meta, 'epub'),
      chapters: chapters,
      entries: entries.map(function(entry) { return entry.name; }),
      identifier: identifier,
    };
  }

  window.ChatSavorEpub = {
    EPUB_MIME: EPUB_MIME,
    buildEpubBlob: buildEpubBlob,
    splitChapters: splitChapters,
    escapeXml: escapeXml,
    toXhtml: toXhtml,
    STYLE_CSS: STYLE_CSS,
  };
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorEpub = window.ChatSavorEpub;
})();
