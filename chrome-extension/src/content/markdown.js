// Shared, source-preserving Markdown conversion and offline equation rendering.
window.ChatSavorMarkdown = (function() {
  'use strict';

  var turndownService;
  var markedLib;
  var MATH_SELECTOR = '.katex-display, .katex, mjx-container, math, .MathJax_Display, script[type^="math/tex"], [data-latex], [data-tex], [data-math]';

  function escapeHtml(value) {
    var span = document.createElement('span');
    span.textContent = value;
    return span.innerHTML;
  }

  function isEscaped(text, index) {
    var count = 0;
    while (index > 0 && text[--index] === '\\') count++;
    return count % 2 === 1;
  }

  function readMath(text, index) {
    if (isEscaped(text, index)) return null;
    var open, close, display;
    if (text.slice(index, index + 2) === '\\[') { open = '\\['; close = '\\]'; display = true; }
    else if (text.slice(index, index + 2) === '\\(') { open = '\\('; close = '\\)'; display = false; }
    else if (text.slice(index, index + 2) === '$$') { open = close = '$$'; display = true; }
    else if (text[index] === '$' && text[index + 1] !== '$' && !/\s/.test(text[index + 1] || ' ')) { open = close = '$'; display = false; }
    else return null;
    var start = index + open.length;
    var end = text.indexOf(close, start);
    while (end !== -1) {
      if (!isEscaped(text, end)) {
        if (close === '$' && (/\s/.test(text[end - 1]) || /\d/.test(text[end + 1] || '') || text[end + 1] === '$')) return null;
        var latex = text.slice(start, end).trim();
        if (!latex || (!display && /\n\s*\n/.test(latex))) return null;
        return { raw: text.slice(index, end + close.length), latex: latex, display: display };
      }
      end = text.indexOf(close, end + close.length);
    }
    return null;
  }

  function normalizeLatex(source) {
    source = source.replace(/\r\n?/g, '\n').trim();
    var enclosed = readMath(source, 0);
    var latex = enclosed && enclosed.raw.length === source.length ? enclosed.latex : source;
    // Collapse meaningless line breaks in single-line formulas (e.g. KaTeX annotations
    // wrapping around `=` or `\neq`), while preserving real multiline environments.
    if (latex.indexOf('\n') !== -1 && latex.indexOf('\\\\') === -1 && !/\\begin\{/.test(latex)) {
      latex = latex.replace(/[ \t]*\n+[ \t]*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
    }
    return latex;
  }

  function formatMath(latex, display, inTable) {
    latex = normalizeLatex(latex);
    if (inTable) {
      // Markdown consumes escaped table separators. Preserve TeX's double-bar command separately.
      latex = latex.replace(/\\\|/g, '\\Vert ').replace(/\|/g, '\\|');
      display = false;
    }
    if (!display) return '$' + latex.replace(/\s*\n\s*/g, ' ').trim() + '$';
    return '$$\n' + latex + '\n$$';
  }

  function getMathSource(node) {
    var annotation = node.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="application/x-latex"]');
    if (annotation && annotation.textContent.trim()) return annotation.textContent;
    var sourceNode = node.matches('script[type^="math/tex"]') ? node : node.querySelector('script[type^="math/tex"]');
    if (sourceNode) return sourceNode.textContent;
    var attributes = ['data-latex', 'data-tex', 'data-math', 'alttext'];
    var sources = [node].concat(Array.from(node.querySelectorAll('[data-latex], [data-tex], [data-math], math[alttext]')));
    for (var i = 0; i < sources.length; i++) {
      for (var j = 0; j < attributes.length; j++) {
        var value = sources[i].getAttribute(attributes[j]);
        if (value && value.trim() && value !== 'true' && value !== 'false') return value;
      }
    }
    return null;
  }

  function protectMath(root) {
    var tokens = [];
    var prefix = 'CHATSAVORMATH';
    while (root.textContent.indexOf(prefix) !== -1) prefix += 'X';
    function placeholder(latex, display, inTable, html) {
      var token = prefix + 'TOKEN' + tokens.length + 'END';
      var node = document.createElement(display && !inTable ? 'div' : 'span');
      node.textContent = token;
      tokens.push({ token: token, value: html || formatMath(latex, display, inTable) });
      return node;
    }

    Array.from(root.querySelectorAll(MATH_SELECTOR)).forEach(function(node) {
      if (!root.contains(node) || node.closest('pre, code')) return;
      var source = getMathSource(node);
      if (node.matches('script[type^="math/tex"]')) {
        var previous = node.previousElementSibling;
        while (previous && previous.matches('.MathJax, .MathJax_Display, .MathJax_Preview, mjx-container')) {
          var before = previous.previousElementSibling;
          previous.remove();
          previous = before;
        }
      }
      // Legacy MathJax may put its source in a following script; let that script handle it.
      if (!source && node.matches('.MathJax_Display') && node.nextElementSibling && node.nextElementSibling.matches('script[type^="math/tex"]')) return;
      var inTable = !!node.closest('td, th');
      var display = node.matches('.katex-display, .MathJax_Display, mjx-container[display="true"], math[display="block"], [data-display="block"], [data-display="true"]') ||
        !!node.querySelector('math[display="block"]') || /mode\s*=\s*display/.test(node.getAttribute('type') || '');
      if (source) {
        node.replaceWith(placeholder(source, display, inTable));
      } else {
        var math = node.matches('math') ? node : node.querySelector('math');
        var original = math ? math.outerHTML : escapeHtml(node.textContent);
        node.replaceWith(placeholder('', false, inTable, '<span data-chatsavor-unconverted-math="true">' + original + '</span>'));
      }
    });

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
    textNodes.forEach(function(node) {
      if (!node.parentElement || node.parentElement.closest('pre, code, script, style, [data-chatsavor-unconverted-math]')) return;
      var text = node.nodeValue;
      var fragment = document.createDocumentFragment();
      var last = 0;
      for (var i = 0; i < text.length; i++) {
        var math = readMath(text, i);
        if (!math) continue;
        fragment.appendChild(document.createTextNode(text.slice(last, i)));
        fragment.appendChild(placeholder(math.latex, math.display, !!node.parentElement.closest('td, th')));
        i += math.raw.length - 1;
        last = i + 1;
      }
      if (last) {
        fragment.appendChild(document.createTextNode(text.slice(last)));
        node.replaceWith(fragment);
      }
    });
    return tokens;
  }

  function getTurndown() {
    if (turndownService) return turndownService;
    if (typeof TurndownService !== 'function') return null;
    turndownService = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
    var originalEscape = turndownService.escape;
    turndownService.escape = function(text) { return originalEscape.call(this, text).replace(/\$/g, '\\$'); };
    turndownService.addRule('fencedCodeBlock', {
      filter: function(node) { return node.nodeName === 'PRE'; },
      replacement: function(content, node) {
        var code = node.querySelector('code') || node;
        var lang = ((code.className || '').match(/(?:language-|lang-)(\S+)/) || ['', ''])[1];
        var text = code.textContent || '';
        var runs = text.match(/`{3,}/g) || [];
        var length = runs.reduce(function(max, run) { return Math.max(max, run.length + 1); }, 3);
        var fence = '`'.repeat(length);
        return '\n\n' + fence + lang + '\n' + text.replace(/\n$/, '') + '\n' + fence + '\n\n';
      }
    });
    turndownService.addRule('table', { filter: 'table', replacement: function(content, table) { return '\n\n' + tableToMarkdown(table) + '\n\n'; } });
    turndownService.addRule('strikethrough', { filter: ['del', 's', 'strike'], replacement: function(content) { return '~~' + content + '~~'; } });
    turndownService.addRule('checkbox', {
      filter: function(node) { return node.nodeName === 'INPUT' && node.type === 'checkbox'; },
      replacement: function(content, node) { return node.checked ? '[x] ' : '[ ] '; }
    });
    return turndownService;
  }

  function tableToMarkdown(table) {
    var rows = Array.from(table.querySelectorAll('tr')).filter(function(row) { return row.closest('table') === table; });
    var matrix = rows.map(function() { return []; });
    var firstRowHasHeader = false;
    rows.forEach(function(row, rowIndex) {
      var column = 0;
      Array.from(row.children).filter(function(cell) { return cell.matches('th, td'); }).forEach(function(cell) {
        while (matrix[rowIndex][column] !== undefined) column++;
        if (rowIndex === 0 && cell.nodeName === 'TH') firstRowHasHeader = true;
        var value = getTurndown().turndown(cell.innerHTML).trim().replace(/\n+/g, '<br>');
        value = value.replace(/(\\*)\|/g, function(match, slashes) { return (slashes.length % 2 ? '' : '\\') + match; });
        var colspan = Math.min(Math.max(parseInt(cell.getAttribute('colspan'), 10) || 1, 1), 100);
        var rowspan = Math.min(Math.max(parseInt(cell.getAttribute('rowspan'), 10) || 1, 1), rows.length - rowIndex);
        for (var r = 0; r < rowspan; r++) {
          for (var c = 0; c < colspan; c++) matrix[rowIndex + r][column + c] = r === 0 && c === 0 ? value : '';
        }
        column += colspan;
      });
    });
    var columns = matrix.reduce(function(max, row) { return Math.max(max, row.length); }, 0);
    if (!columns) return '';
    matrix = matrix.map(function(row) { return Array.from({ length: columns }, function(_, i) { return row[i] || ''; }); });
    var header = firstRowHasHeader ? matrix.shift() : Array.from({ length: columns }, function(_, i) { return 'Column ' + (i + 1); });
    return [header, header.map(function() { return '---'; })].concat(matrix).map(function(row) { return '| ' + row.join(' | ') + ' |'; }).join('\n');
  }

  function restoreTokens(markdown, tokens) {
    tokens.forEach(function(item) {
      markdown = markdown.replace(new RegExp(item.token, 'g'), function(token, offset, source) {
        var prefix = source.slice(source.lastIndexOf('\n', offset - 1) + 1, offset);
        var continuation = /^(?:[ \t]|>)*(?:(?:[-+*]|\d+\.)[ \t]+)?$/.test(prefix)
          ? prefix.replace(/(?:[-+*]|\d+\.)[ \t]+$/, function(marker) { return ' '.repeat(marker.length); }) : '';
        return item.value.replace(/\n/g, '\n' + continuation);
      });
    });
    return markdown;
  }

  var SVG_SHAPE_PROPS = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-opacity', 'opacity', 'visibility', 'display'];
  var SVG_TEXT_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'color', 'visibility', 'display'];

  // Freeze computed SVG presentation styles from the live DOM onto a detached
  // clone so standalone data:image/svg+xml images keep exact fills, strokes and
  // text alignment across Markdown preview, PDF, Word (DOCX), EPUB and cards.
  function freezeSvgStyles(liveRoot, clonedRoot) {
    if (!liveRoot || !clonedRoot || !liveRoot.querySelectorAll || !clonedRoot.querySelectorAll) return;
    var view = (liveRoot.ownerDocument && liveRoot.ownerDocument.defaultView) || (typeof window !== 'undefined' ? window : null);
    if (!view || typeof view.getComputedStyle !== 'function') return;
    var liveSvgs = Array.from(liveRoot.querySelectorAll('svg'));
    var clonedSvgs = Array.from(clonedRoot.querySelectorAll('svg'));
    if (!liveSvgs.length || liveSvgs.length !== clonedSvgs.length) return;
    for (var s = 0; s < liveSvgs.length; s++) {
      var liveSvg = liveSvgs[s];
      var clonedSvg = clonedSvgs[s];
      if (!liveSvg.isConnected) continue;
      if (liveSvg.closest && liveSvg.closest('button, [role="button"], a')) continue;
      if (clonedSvg.namespaceURI !== 'http://www.w3.org/2000/svg' && !clonedSvg.getAttribute('xmlns')) clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      try {
        var rect = liveSvg.getBoundingClientRect ? liveSvg.getBoundingClientRect() : null;
        if (rect && rect.width > 0 && rect.height > 0) {
          var rw = Math.round(rect.width);
          var rh = Math.round(rect.height);
          if (!/^\d+(?:\.\d+)?$/.test(String(clonedSvg.getAttribute('width') || '').trim())) clonedSvg.setAttribute('width', String(rw));
          if (!/^\d+(?:\.\d+)?$/.test(String(clonedSvg.getAttribute('height') || '').trim())) clonedSvg.setAttribute('height', String(rh));
          if (!clonedSvg.getAttribute('viewBox')) clonedSvg.setAttribute('viewBox', '0 0 ' + rw + ' ' + rh);
        }
      } catch (ignored) {}
      try {
        var svgCs = view.getComputedStyle(liveSvg);
        if (svgCs) {
          ['color', 'font-family', 'font-size'].forEach(function(prop) {
            var v = svgCs.getPropertyValue(prop);
            if (v && v !== 'normal' && v !== 'initial' && !clonedSvg.style.getPropertyValue(prop)) {
              clonedSvg.style.setProperty(prop, v);
            }
          });
        }
      } catch (ignored) {}
      var liveNodes = Array.from(liveSvg.querySelectorAll('rect, path, polygon, polyline, line, circle, ellipse, text, tspan, marker, g'));
      var clonedNodes = Array.from(clonedSvg.querySelectorAll('rect, path, polygon, polyline, line, circle, ellipse, text, tspan, marker, g'));
      if (liveNodes.length !== clonedNodes.length) continue;
      for (var i = 0; i < liveNodes.length; i++) {
        var ln = liveNodes[i];
        var cn = clonedNodes[i];
        var tag = String(ln.tagName || '').toLowerCase();
        var props = (tag === 'text' || tag === 'tspan') ? SVG_TEXT_PROPS : SVG_SHAPE_PROPS;
        try {
          var cs = view.getComputedStyle(ln);
          if (!cs) continue;
          for (var p = 0; p < props.length; p++) {
            var prop = props[p];
            var val = cs.getPropertyValue(prop);
            if (!val || val === 'initial' || val === 'unset') continue;
            if (cn.style && !cn.style.getPropertyValue(prop)) {
              cn.style.setProperty(prop, val);
            }
          }
        } catch (ignored) {}
      }
    }
  }

  function extract(container) {
    var root = document.createElement('div');
    var cloned = window.ChatSavorDOM ? window.ChatSavorDOM.clone(container) : container.cloneNode(true);
    root.appendChild(cloned);
    freezeSvgStyles(container, root);
    var tokens = protectMath(root);
    root.querySelectorAll('.ai-saver-host, .ai-saver-modal-host, .ai-saver-select-host, .ai-saver-select-mark, .ai-saver-btn, button, [role="button"], input:not([type="checkbox"]), textarea, select, script, style, noscript, [hidden], [aria-hidden="true"]').forEach(function(node) {
      // Preserve <style> inside <svg> so Mermaid / flowchart diagrams keep their fills, strokes and text alignment.
      if (String(node.tagName || '').toLowerCase() === 'style' && node.closest && node.closest('svg')) return;
      node.remove();
    });
    // Normalize / strip SVG data URIs before the decorative <svg> sweep.
    root.querySelectorAll('img[src^="data:image/svg+xml"]').forEach(function(img) {
      var safe = normalizeSafeSvgDataUrl(img.getAttribute('src'));
      if (safe) img.setAttribute('src', safe);
      else img.remove();
    });
    // Capture Mermaid diagrams before generic SVG stripping: prefer raw source into
    // ```mermaid fences; otherwise preserve rendered SVG (even foreignObject-based).
    Array.from(root.querySelectorAll('.mermaid, [data-mermaid], [data-mermaid-source], [class*="mermaid-diagram"], svg[id^="mermaid"]')).forEach(function(node) {
      if (!root.contains(node) || node.closest('pre, code')) return;
      var src = node.getAttribute('data-mermaid-source') || node.getAttribute('data-source') || '';
      if (!src) {
        var codeNode = node.querySelector('code.language-mermaid, pre code');
        if (codeNode && (codeNode.textContent || '').trim()) src = codeNode.textContent.trim();
      }
      if (src) {
        var pre = document.createElement('pre');
        var code = document.createElement('code');
        code.className = 'language-mermaid';
        code.textContent = src.trim();
        pre.appendChild(code);
        node.replaceWith(pre);
        return;
      }
      var svg = node.tagName && node.tagName.toLowerCase() === 'svg' ? node : node.querySelector('svg');
      if (!svg) return;
      var serialized = new XMLSerializer().serializeToString(svg);
      var uri = normalizeSafeSvgDataUrl('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized));
      if (!uri) return;
      var img = document.createElement('img');
      img.setAttribute('alt', 'Mermaid Diagram');
      img.setAttribute('src', uri);
      var wrap = document.createElement('p');
      wrap.appendChild(img);
      node.replaceWith(wrap);
    });
    // Standalone data charts (<svg> with 2+ <text>) become portable Base64 images.
    Array.from(root.querySelectorAll('svg')).forEach(function(svg) {
      if (svg.closest('button, [role="button"], a')) return;
      if (svg.querySelectorAll('text').length < 2) return;
      var serialized = new XMLSerializer().serializeToString(svg);
      var uri = normalizeSafeSvgDataUrl('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(serialized));
      if (!uri) return;
      var img = document.createElement('img');
      img.setAttribute('alt', '');
      img.setAttribute('src', uri);
      // Block-level charts must not glue onto adjacent caption text: wrap in <p>
      // when the svg is not inside an inline context (p/td/th/li/a/span).
      var parent = svg.parentElement;
      if (parent && !parent.matches('p, td, th, li, a, span')) {
        var wrap = document.createElement('p');
        wrap.appendChild(img);
        svg.replaceWith(wrap);
      } else {
        svg.replaceWith(img);
      }
    });
    root.querySelectorAll('img[src^="http"]').forEach(function(img) { img.setAttribute('referrerpolicy', 'no-referrer'); });
    root.querySelectorAll('svg').forEach(function(node) { node.remove(); });
    var td = getTurndown();
    var markdown = restoreTokens(td ? td.turndown(root) : root.textContent.trim(), tokens);
    if (!markdown) return null;
    var cachedHtml = null;
    var output = { markdown: markdown };
    Object.defineProperty(output, 'html', {
      enumerable: true,
      get: function() {
        if (cachedHtml === null) cachedHtml = render(markdown);
        return cachedHtml;
      }
    });
    return output;
  }

  function renderMath(latex, display) {
    var tag = display ? 'div' : 'span';
    var source = formatMath(latex, display, false);
    try {
      if (!window.katex) throw new Error('公式渲染器未加载');
      var html = window.katex.renderToString(latex, { displayMode: display, output: 'mathml', throwOnError: true, trust: false, strict: 'ignore' });
      return '<' + tag + ' class="chatsavor-math" data-latex="' + escapeHtml(latex).replace(/"/g, '&quot;') + '">' + html + '</' + tag + '>';
    } catch (error) {
      return '<' + tag + ' class="math-error" title="' + escapeHtml(error.message).replace(/"/g, '&quot;') + '">' + escapeHtml(source) + '</' + tag + '>';
    }
  }

  function getMarked() {
    if (markedLib) return markedLib;
    if (!window.marked) return null;
    markedLib = new window.marked.Marked({ gfm: true });
    markedLib.use({
      // Only double-tilde ~~text~~ is strikethrough. A single ~ is a literal
      // range sign (e.g. 1~2 GB, 1T~10T) and must never become <del>.
      // CRITICAL: return undefined (bare return), NOT false — false hands control
      // back to Marked's built-in GFM del rule and re-introduces the single-~ bug.
      tokenizer: {
        del: function(src) {
          var match = /^~~(?=\S)([\s\S]*?\S)~~(?!~)/.exec(src);
          if (match) {
            return {
              type: 'del', raw: match[0], text: match[1],
              tokens: this.lexer.inlineTokens(match[1])
            };
          }
          return;
        }
      },
      extensions: [
      {
        name: 'blockMath', level: 'block',
        start: function(src) {
          var match = /\$\$|\\\[/.exec(src);
          return match ? match.index : undefined;
        },
        tokenizer: function(src) {
          var match = /^(?:\$\$|\\\[)/.test(src) && readMath(src, 0);
          if (match && match.display && /^(?:[ \t]*\n|[ \t]*$)/.test(src.slice(match.raw.length))) return { type: 'blockMath', raw: match.raw, latex: match.latex };
        },
        renderer: function(token) { return renderMath(token.latex, true) + '\n'; }
      },
      {
        name: 'inlineMath', level: 'inline',
        start: function(src) { var match = /\$|\\[([]/.exec(src); return match ? match.index : undefined; },
        tokenizer: function(src) {
          var match = readMath(src, 0);
          if (match) return { type: 'inlineMath', raw: match.raw, latex: match.latex, display: match.display };
        },
        renderer: function(token) { return renderMath(token.latex, token.display); }
      }
    ] });
    return markedLib;
  }

  // Validate, sanitize and re-encode a data:image/svg+xml URI. Returns a clean
  // Base64 SVG URI or null (which means the caller must strip the image).
  function normalizeSafeSvgDataUrl(rawUrl) {
    var m = /^\s*data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)$/i.exec(String(rawUrl || ''));
    if (!m) return null;
    var text;
    try {
      if (/;base64/i.test(m[1])) {
        var bin = atob(m[2].replace(/\s+/g, ''));
        // decodeURIComponent(escape(...)) is a dependency-free UTF-8 decoder
        // available in both browsers and JSDOM (TextDecoder may not be).
        text = decodeURIComponent(escape(bin));
      } else {
        text = decodeURIComponent(m[2]);
      }
    } catch (ignored) { return null; }
    var probe = text.replace(/\s+/g, '');
    if (probe.indexOf('<svg') === -1 || probe.indexOf('</svg>') === -1) return null;
    if (/<(?:script|foreignobject|iframe|frame|object|embed|meta|link)\b/i.test(text) ||
        /\bon[a-z]+\s*=/i.test(text) || /javascript\s*:/i.test(text) || /data\s*:\s*text\/html/i.test(text)) return null;
    var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
    if (!doc.documentElement || doc.documentElement.tagName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return null;
    var nodes = [doc.documentElement].concat(Array.from(doc.documentElement.querySelectorAll('*')));
    function resolveSvgCssVars(str) {
      return String(str || '')
        .replace(/var\(--[^),]*(?:text|fg|foreground|prose|ink|label|primary)[^)]*\)/gi, '#1f2937')
        .replace(/var\(--[^),]*(?:muted|secondary|caption|sub)[^)]*\)/gi, '#64748b')
        .replace(/var\(--[^),]*(?:border|line|grid|divider|stroke)[^)]*\)/gi, '#cbd5e1')
        .replace(/var\(--[^),]*(?:bg|background|surface|card|fill)[^)]*\)/gi, '#f8fafc');
    }
    nodes.forEach(function(node) {
      if (String(node.tagName || '').toLowerCase() === 'style') {
        var css = String(node.textContent || '')
          .replace(/@import\b[^;]*;?/gi, '')
          .replace(/url\(\s*['"]?(?:https?:|\/\/|javascript:|data:\s*text\/html)[^)]*\)/gi, 'none');
        node.textContent = resolveSvgCssVars(css);
      }
      Array.from(node.attributes).forEach(function(attr) {
        var name = attr.name.toLowerCase();
        if (name.indexOf('on') === 0) { node.removeAttribute(attr.name); return; }
        if ((name === 'href' || name === 'xlink:href') && String(attr.value).charAt(0) !== '#') node.removeAttribute(attr.name);
        // Freeze host CSS variables in attribute values (presentation attrs + style).
        var v = String(attr.value || '');
        var next = resolveSvgCssVars(v);
        if (next !== v) node.setAttribute(attr.name, next);
      });
    });
    // Inject a readable text color without ever producing a duplicate `style` attribute.
    var existingStyle = doc.documentElement.getAttribute('style') || '';
    if (!/(?:^|;)\s*color\s*:/i.test(existingStyle)) {
      doc.documentElement.setAttribute('style', (existingStyle ? existingStyle.replace(/;\s*$/, '') + '; ' : '') + 'color: #1f2937');
    }
    var svg = new XMLSerializer().serializeToString(doc.documentElement);
    try {
      return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    } catch (ignored) { return null; }
  }

  function sanitizeHtml(html) {
    var inertDoc = document.implementation && typeof document.implementation.createHTMLDocument === 'function'
      ? document.implementation.createHTMLDocument('')
      : document;
    var root = inertDoc.createElement('div');
    root.innerHTML = html;
    root.querySelectorAll('script, style, iframe, frame, object, embed, base, link, meta, form, .ai-saver-select-host, .ai-saver-select-mark, input:not([type="checkbox"]), textarea, select, button, annotation-xml').forEach(function(node) { node.remove(); });
    root.querySelectorAll('input[type="checkbox"]').forEach(function(node) {
      if (node.getAttribute('type') !== 'checkbox') { node.remove(); return; }
      node.setAttribute('disabled', '');
    });
    var allowed = /^(?:class|title|alt|href|src|start|colspan|rowspan|scope|align|display|encoding|xmlns|mathvariant|mathsize|mathcolor|stretchy|fence|separator|lspace|rspace|accent|accentunder|columnalign|rowalign|rowspacing|columnspacing|displaystyle|scriptlevel|linethickness|width|height|depth|voffset|selection|data-latex|data-chatsavor-unconverted-math|type|checked|disabled|referrerpolicy)$/;
    root.querySelectorAll('*').forEach(function(node) {
      Array.from(node.attributes).forEach(function(attribute) {
        var url = attribute.value.replace(/[\u0000-\u0020]/g, '');
        var mathAttribute = node.namespaceURI === 'http://www.w3.org/1998/Math/MathML' && !/^(?:on|style$|href$|src$|xlink:href$|definitionurl$)/i.test(attribute.name);
        var safeBase64Image = node.tagName === 'IMG' && attribute.name === 'src' && /^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(url);
        // referrerpolicy is allowed only with the safe no-referrer value.
        if (attribute.name === 'referrerpolicy') {
          if (node.tagName === 'IMG' && String(attribute.value).toLowerCase() === 'no-referrer') return;
          node.removeAttribute(attribute.name);
          return;
        }
        if (node.tagName === 'IMG' && attribute.name === 'src' && /^data:image\/svg\+xml/i.test(attribute.value)) {
          var safeSvg = normalizeSafeSvgDataUrl(attribute.value);
          if (safeSvg) node.setAttribute('src', safeSvg);
          else node.removeAttribute('src');
          return;
        }
        if (node.tagName === 'INPUT') {
          if (!/^(?:type|checked|disabled)$/.test(attribute.name)) node.removeAttribute(attribute.name);
          return;
        }
        if ((!allowed.test(attribute.name) && !mathAttribute) ||
            (/^(?:href|src)$/.test(attribute.name) && !safeBase64Image && /^[a-z][a-z0-9+.-]*:/i.test(url) && !/^(?:https?|mailto|tel):/i.test(url))) node.removeAttribute(attribute.name);
      });
    });
    enhanceQuestionCallouts(root);
    return root.innerHTML;
  }

  // Runs only after sanitization. Move safe nodes rather than rebuilding their HTML,
  // so paragraphs, code, lists and MathML retain their structure and source.
  function enhanceQuestionCallouts(root) {
    Array.from(root.querySelectorAll('blockquote')).forEach(function(quote) {
      var first = quote.firstElementChild;
      if (!first || first.tagName !== 'P' || !/^\[!question\](?:\s|$)/i.test(first.textContent)) return;
      var walker = document.createTreeWalker(first, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      var node, boundary = false, title = '';
      var range = document.createRange();
      range.setStart(first, 0);
      while ((node = walker.nextNode())) {
        if (node.nodeType === 1 && node.tagName === 'BR') {
          range.setEndAfter(node); boundary = true; break;
        }
        if (node.nodeType === 3) {
          var newline = node.nodeValue.indexOf('\n');
          title += newline < 0 ? node.nodeValue : node.nodeValue.slice(0, newline);
          if (newline >= 0) { range.setEnd(node, newline + 1); boundary = true; break; }
        }
      }
      if (boundary) range.deleteContents();
      else first.remove();
      if (first.parentNode && !first.textContent.trim() && !first.querySelector('img, math, code')) first.remove();
      var card = document.createElement('div');
      card.className = 'cs-question-block';
      var header = document.createElement('div');
      header.className = 'cs-question-header';
      var badge = document.createElement('span');
      badge.className = 'cs-question-badge'; badge.textContent = 'Q';
      var label = document.createElement('span');
      label.className = 'cs-question-label'; label.textContent = title.replace(/^\[!question\]\s*/i, '').trim() || '提问';
      header.appendChild(badge); header.appendChild(label);
      var body = document.createElement('div');
      body.className = 'cs-question-body';
      while (quote.firstChild) body.appendChild(quote.firstChild);
      card.appendChild(header); card.appendChild(body);
      quote.replaceWith(card);
      if (card.nextElementSibling && card.nextElementSibling.tagName === 'HR') card.nextElementSibling.classList.add('cs-qa-divider');
    });
  }

  function render(markdown) {
    var m = getMarked();
    var clean = sanitizeHtml(m ? m.parse(markdown) : '<pre>' + escapeHtml(markdown) + '</pre>');
    var hl = (typeof window !== 'undefined' && window.ChatSavorHighlight) || (typeof globalThis !== 'undefined' && globalThis.ChatSavorHighlight);
    if (hl && typeof hl.highlightContainer === 'function' && clean.indexOf('<code') !== -1) {
      var tmp = document.createElement('div');
      tmp.innerHTML = clean;
      hl.highlightContainer(tmp);
      return tmp.innerHTML;
    }
    return clean;
  }

  function getFormulas(markdown) {
    var m = getMarked();
    var formulas = [];
    if (m) m.walkTokens(m.lexer(markdown), function(token) {
      if (token.type === 'inlineMath' || token.type === 'blockMath') formulas.push({ latex: token.latex, display: token.type === 'blockMath' || !!token.display });
    });
    return formulas;
  }

  function copyText(text) {
    function fallback() {
      var input = document.createElement('textarea');
      input.value = text;
      input.style.cssText = 'position:fixed;left:-9999px;top:0;';
      document.body.appendChild(input);
      input.select();
      try { if (!document.execCommand('copy')) throw new Error('无法访问剪贴板，请手动复制。'); }
      finally { input.remove(); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(fallback);
    return Promise.resolve().then(fallback);
  }

  // Convert LaTeX to clean presentation MathML (no <annotation>/<semantics> wrapper)
  // that Microsoft PowerPoint & Word natively paste as editable Office equations.
  function toOfficeMathML(latex, display) {
    var clean = normalizeLatex(latex || '');
    if (!clean || !window.katex || typeof window.katex.renderToString !== 'function') return '';
    try {
      var raw = window.katex.renderToString(clean, {
        displayMode: !!display,
        output: 'mathml',
        throwOnError: true,
        trust: false,
        strict: 'ignore',
      });
      var holder = document.createElement('div');
      holder.innerHTML = raw;
      var math = holder.querySelector('math');
      if (!math) return '';
      math.setAttribute('xmlns', 'http://www.w3.org/1998/Math/MathML');
      if (display) math.setAttribute('display', 'block');
      else math.removeAttribute('display');
      math.querySelectorAll('annotation, annotation-xml').forEach(function(n) { n.remove(); });
      Array.from(math.querySelectorAll('semantics')).forEach(function(sem) {
        var parent = sem.parentNode;
        if (!parent) return;
        while (sem.firstChild) parent.insertBefore(sem.firstChild, sem);
        parent.removeChild(sem);
      });
      return math.outerHTML;
    } catch (ignored) { return ''; }
  }

  function copyFormulaForPpt(latex, display) {
    var mathml = toOfficeMathML(latex, display);
    if (!mathml) return Promise.reject(new Error('无法将公式转换为 PPT MathML 格式'));
    var html = '<html><body><!--StartFragment-->' + mathml + '<!--EndFragment--></body></html>';
    if (navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem === 'function') {
      return navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([mathml], { type: 'text/plain' }),
      })]).then(function() { return { mode: 'ppt-mathml', mathml: mathml }; }, function() {
        return copyText(mathml).then(function() { return { mode: 'ppt-mathml-text', mathml: mathml }; });
      });
    }
    return copyText(mathml).then(function() { return { mode: 'ppt-mathml-text', mathml: mathml }; });
  }

  function copy(markdown, rich) {
    if (rich && navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
      try {
        return navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([markdown], { type: 'text/plain' }),
          'text/html': new Blob([render(markdown)], { type: 'text/html' })
        })]).then(function() { return true; }, function() { return copyText(markdown).then(function() { return false; }); });
      } catch (error) { /* Older browsers can expose ClipboardItem without supporting HTML. */ }
    }
    return copyText(markdown).then(function() { return false; });
  }

  // ── Citation footnotes & thinking-mode helpers (T3.4) ──
  function collectCitations(root) {
    var scope = root || document;
    var links = Array.from(scope.querySelectorAll('a[href]')).filter(function(a) {
      var href = a.getAttribute('href') || '';
      return /^https?:\/\//i.test(href) && !a.closest('.ai-saver-host, .ai-saver-modal-host');
    });
    var seen = new Map();
    var result = [];
    links.forEach(function(a) {
      var href = a.getAttribute('href');
      if (seen.has(href)) return;
      seen.set(href, result.length + 1);
      result.push({ index: result.length + 1, title: (a.textContent || '').trim() || a.getAttribute('title') || href, url: href, element: a });
    });
    // Pure data collection: never mutate the host page's DOM.
    return result;
  }

  function footnotes(citations) {
    if (!citations || !citations.length) return '';
    return '\n\n' + citations.map(function(c) { return '[^' + c.index + ']: [' + c.title + '](' + c.url + ')'; }).join('\n') + '\n';
  }

  function applyThinkingMode(markdown, thinking, mode) {
    if (!thinking || mode === 'omit' || !mode) return markdown;
    var block = mode === 'callout'
      ? '> [!abstract]- 思考过程\n> ' + String(thinking).split('\n').join('\n> ')
      : '<details><summary>思考过程</summary>\n\n' + thinking + '\n\n</details>';
    return block + '\n\n' + String(markdown || '');
  }

  function toBlockquoteLines(text) {
    return text.split('\n').map(function(line) { return line ? '> ' + line : '>'; }).join('\n');
  }

  function applyQuestionMode(markdown, question, enabled, style) {
    if (!enabled || !question || !String(question).trim()) return markdown;
    var text = String(question).replace(/\r\n?/g, '\n').trim();
    var answer = String(markdown || '');
    if (style === 'heading') return '## 提问\n\n' + text + '\n\n---\n\n## 回答\n\n' + answer;
    if (style === 'quote') return (text.indexOf('\n') < 0 ? '> **提问**：' + text : '> **提问**：\n' + toBlockquoteLines(text)) + '\n\n' + answer;
    return '> [!question] 提问\n' + toBlockquoteLines(text) + '\n\n---\n\n' + answer;
  }

  function stripQuestionBlock(markdown) {
    var original = String(markdown || '');
    var text = original.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '');
    var patterns = [
      /^> \[!question\] 提问[^\S\n]*(?:\n>[^\n]*)*(?:\n|$)(?:[ \t]*\n)*(?:---[ \t]*(?:\n|$))?/,
      /^## 提问[ \t]*\n[\s\S]*?\n---[ \t]*\n+## 回答[ \t]*(?:\n+|$)/,
      /^> \*\*提问\*\*：[^\n]*(?:\n>[^\n]*)*(?:\n|$)/
    ];
    for (var i = 0; i < patterns.length; i++) {
      var match = patterns[i].exec(text);
      if (match) return text.slice(match[0].length).replace(/^(?:[ \t]*\n)+/, '');
    }
    return original;
  }

  return { extract: extract, freezeSvgStyles: freezeSvgStyles, getTurndown: getTurndown, getMarked: getMarked, render: render, getFormulas: getFormulas, toOfficeMathML: toOfficeMathML, copyFormulaForPpt: copyFormulaForPpt, copy: copy, copyText: copyText, collectCitations: collectCitations, footnotes: footnotes, applyThinkingMode: applyThinkingMode, applyQuestionMode: applyQuestionMode, stripQuestionBlock: stripQuestionBlock };
})();
