// ChatSavor — WeChat Official Account inline-style formatter (zero-build, 100% offline).
// Exposed as globalThis.ChatSavorWechat.
// Compiles rendered Markdown into strict inline-styled HTML safe for the WeChat editor:
// - strips <style>, <script>, on* handlers and leftover classes
// - converts syntax-highlight token classes (.cs-hl-*) into inline color styles
// - wraps code blocks in scrollable dark <section><pre><code> preserving indentation
// - converts external links to numbered footnotes at the end (WeChat restriction)
// - replaces native <math> with safe inline/block rendering so formulas aren't dropped
(function() {
  'use strict';

  var THEMES = {
    'tech-blue': {
      id: 'tech-blue',
      label: '科技蓝',
      labelEn: 'Tech Blue',
      accent: '#2563eb',
      accentSoft: '#eff6ff',
      text: '#1e293b',
      muted: '#64748b',
      border: '#cbd5e1',
      tableHeaderBg: '#f1f5f9',
      codeBg: '#1e293b',
      codeText: '#e2e8f0',
      inlineCodeBg: '#f1f5f9',
      inlineCodeText: '#be185d',
      headingFont: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
      bodyFont: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
      quoteBg: '#f0f7ff',
    },
    'minimal-ink': {
      id: 'minimal-ink',
      label: '极简黑',
      labelEn: 'Minimal Ink',
      accent: '#111827',
      accentSoft: '#f9fafb',
      text: '#1f2937',
      muted: '#6b7280',
      border: '#e5e7eb',
      tableHeaderBg: '#f3f4f6',
      codeBg: '#111827',
      codeText: '#f3f4f6',
      inlineCodeBg: '#f3f4f6',
      inlineCodeText: '#111827',
      headingFont: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
      bodyFont: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif',
      quoteBg: '#f9fafb',
    },
    'academic-warm': {
      id: 'academic-warm',
      label: '学术暖纸',
      labelEn: 'Academic Warm',
      accent: '#92400e',
      accentSoft: '#fefce8',
      text: '#292524',
      muted: '#78716c',
      border: '#d6d3d1',
      tableHeaderBg: '#f5f5f4',
      codeBg: '#292524',
      codeText: '#fafaf9',
      inlineCodeBg: '#f5f5f4',
      inlineCodeText: '#9a3412',
      headingFont: 'Georgia,"Noto Serif SC","Songti SC",serif',
      bodyFont: '-apple-system,BlinkMacSystemFont,"PingFang SC","Noto Sans SC",sans-serif',
      quoteBg: '#faf8f5',
    },
  };

  var TOKEN_COLORS = {
    'cs-hl-keyword': 'color:#93c5fd;font-weight:600;',
    'cs-hl-string': 'color:#86efac;',
    'cs-hl-comment': 'color:#94a3b8;font-style:italic;',
    'cs-hl-number': 'color:#fdba74;',
    'cs-hl-tag': 'color:#f9a8d4;',
    'cs-hl-attr': 'color:#fcd34d;',
    'cs-hl-meta': 'color:#c4b5fd;',
    'cs-hl-add': 'color:#86efac;background:rgba(34,197,94,0.12);display:inline-block;width:100%;',
    'cs-hl-del': 'color:#fca5a5;background:rgba(239,68,68,0.12);display:inline-block;width:100%;',
  };

  function listThemes() {
    return Object.keys(THEMES).map(function(k) {
      var t = THEMES[k];
      return { id: t.id, label: t.label, labelEn: t.labelEn, accent: t.accent };
    });
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTheme(id) {
    return THEMES[id] || THEMES['tech-blue'];
  }

  function stripUnsafe(container) {
    var bad = container.querySelectorAll('script, style, iframe, object, embed, link, meta, form, input, button');
    for (var i = bad.length - 1; i >= 0; i--) {
      if (bad[i].parentNode) bad[i].parentNode.removeChild(bad[i]);
    }
    var all = container.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      var el = all[j];
      var attrs = Array.prototype.slice.call(el.attributes || []);
      for (var k = 0; k < attrs.length; k++) {
        var name = String(attrs[k].name || '').toLowerCase();
        var val = String(attrs[k].value || '');
        if (name.indexOf('on') === 0) {
          el.removeAttribute(attrs[k].name);
        } else if ((name === 'href' || name === 'src') && /^\s*javascript:/i.test(val)) {
          el.removeAttribute(attrs[k].name);
        }
      }
    }
  }

  function extractLatex(el) {
    if (!el) return '';
    var ann = el.querySelector && el.querySelector('annotation[encoding="application/x-tex"], annotation');
    if (ann && ann.textContent) return ann.textContent.trim();
    var raw = el.getAttribute && (el.getAttribute('data-latex') || el.getAttribute('aria-label'));
    return raw ? raw.trim() : '';
  }

  function compileMath(container, theme, doc) {
    var mathNodes = container.querySelectorAll('.chatsavor-math, math');
    var seen = [];
    for (var i = 0; i < mathNodes.length; i++) {
      var node = mathNodes[i];
      if (!node.parentNode) continue;
      if (seen.indexOf(node) !== -1) continue;
      var parentMath = node.closest ? (node.parentElement && node.parentElement.closest('.chatsavor-math')) : null;
      if (parentMath && parentMath !== node) continue;
      seen.push(node);

      var isDisplay = false;
      var cls = String(node.className || '');
      if (/display|block/i.test(cls) || String(node.getAttribute('display') || '').toLowerCase() === 'block') {
        isDisplay = true;
      } else if (node.tagName && node.tagName.toLowerCase() === 'div') {
        isDisplay = true;
      }

      var latex = extractLatex(node) || (node.textContent || '').trim();
      if (!latex) {
        node.parentNode.removeChild(node);
        continue;
      }

      if (isDisplay) {
        var box = doc.createElement('section');
        box.setAttribute('style', 'margin:14px 0;padding:12px 16px;background:' + theme.accentSoft + ';border-radius:6px;text-align:center;overflow-x:auto;font-family:"Cambria Math",Georgia,Consolas,monospace;font-size:14px;color:' + theme.text + ';border:1px solid ' + theme.border + ';');
        var inner = doc.createElement('code');
        inner.setAttribute('style', 'font-family:inherit;color:inherit;background:transparent;font-size:14px;white-space:pre-wrap;');
        inner.textContent = latex;
        box.appendChild(inner);
        node.parentNode.replaceChild(box, node);
      } else {
        var span = doc.createElement('code');
        span.setAttribute('style', 'font-family:"Cambria Math",Georgia,Consolas,monospace;font-size:14px;padding:1px 4px;border-radius:3px;background:' + theme.inlineCodeBg + ';color:' + theme.text + ';');
        span.textContent = latex;
        node.parentNode.replaceChild(span, node);
      }
    }
  }

  function compileCodeBlocks(container, theme, doc) {
    var pres = Array.prototype.slice.call(container.querySelectorAll('pre'));
    pres.forEach(function(pre) {
      var code = pre.querySelector('code');
      var target = code || pre;

      // Convert .cs-hl-* token classes to inline color styles.
      var spans = Array.prototype.slice.call(target.querySelectorAll('span'));
      spans.forEach(function(sp) {
        var classes = String(sp.className || '').split(/\s+/);
        var styles = [];
        for (var i = 0; i < classes.length; i++) {
          if (TOKEN_COLORS[classes[i]]) styles.push(TOKEN_COLORS[classes[i]]);
        }
        if (styles.length) sp.setAttribute('style', styles.join(''));
        sp.removeAttribute('class');
      });

      if (code) {
        code.setAttribute('style', 'font-family:Menlo,Monaco,Consolas,"Courier New",monospace;font-size:13px;line-height:1.6;color:' + theme.codeText + ';background:transparent;padding:0;margin:0;white-space:pre;display:block;');
        code.removeAttribute('class');
      }

      pre.setAttribute('style', 'margin:0;padding:0;background:transparent;overflow-x:auto;white-space:pre;font-family:Menlo,Monaco,Consolas,"Courier New",monospace;font-size:13px;line-height:1.6;color:' + theme.codeText + ';');
      pre.removeAttribute('class');

      var section = doc.createElement('section');
      section.setAttribute('style', 'margin:14px 0;padding:14px 16px;background:' + theme.codeBg + ';border-radius:8px;overflow-x:auto;box-sizing:border-box;');
      if (pre.parentNode) {
        pre.parentNode.insertBefore(section, pre);
        section.appendChild(pre);
      }
    });
  }

  function convertLinksToFootnotes(container, theme, doc, enabled) {
    var footnotes = [];
    if (!enabled) return footnotes;
    var urlIndex = Object.create(null);
    var links = Array.prototype.slice.call(container.querySelectorAll('a[href]'));
    links.forEach(function(a) {
      var href = String(a.getAttribute('href') || '').trim();
      if (!/^https?:\/\//i.test(href)) return;
      var label = (a.textContent || '').trim() || href;
      var idx = urlIndex[href];
      if (!idx) {
        idx = footnotes.length + 1;
        urlIndex[href] = idx;
        footnotes.push({ index: idx, text: label, url: href });
      }
      var wrap = doc.createElement('span');
      wrap.setAttribute('style', 'color:' + theme.accent + ';border-bottom:1px dashed ' + theme.accent + ';');
      wrap.textContent = label;
      var sup = doc.createElement('sup');
      sup.setAttribute('style', 'font-size:11px;color:' + theme.accent + ';margin-left:2px;font-weight:600;');
      sup.textContent = '[' + idx + ']';
      wrap.appendChild(sup);
      if (a.parentNode) a.parentNode.replaceChild(wrap, a);
    });
    return footnotes;
  }

  function appendFootnoteSection(root, footnotes, theme, doc) {
    if (!footnotes || !footnotes.length) return;
    var sec = doc.createElement('section');
    sec.setAttribute('style', 'margin-top:24px;padding-top:14px;border-top:1px dashed ' + theme.border + ';font-size:13px;color:' + theme.muted + ';line-height:1.7;');
    var heading = doc.createElement('p');
    heading.setAttribute('style', 'margin:0 0 8px;font-size:13px;font-weight:700;color:' + theme.text + ';');
    heading.textContent = '参考链接';
    sec.appendChild(heading);

    footnotes.forEach(function(item) {
      var p = doc.createElement('p');
      p.setAttribute('style', 'margin:3px 0;font-size:12px;word-break:break-all;color:' + theme.muted + ';');
      p.textContent = '[' + item.index + '] ' + item.text + ': ' + item.url;
      sec.appendChild(p);
    });
    root.appendChild(sec);
  }

  function applyInlineStyles(container, theme) {
    var rules = {
      h1: 'margin:24px 0 14px;font-size:22px;font-weight:700;line-height:1.4;color:' + theme.text + ';border-bottom:2px solid ' + theme.accent + ';padding-bottom:6px;font-family:' + theme.headingFont + ';',
      h2: 'margin:22px 0 12px;font-size:18px;font-weight:700;line-height:1.45;color:' + theme.text + ';border-left:4px solid ' + theme.accent + ';padding-left:10px;font-family:' + theme.headingFont + ';',
      h3: 'margin:18px 0 10px;font-size:16px;font-weight:700;line-height:1.5;color:' + theme.accent + ';font-family:' + theme.headingFont + ';',
      h4: 'margin:16px 0 8px;font-size:15px;font-weight:700;line-height:1.5;color:' + theme.text + ';font-family:' + theme.headingFont + ';',
      h5: 'margin:14px 0 6px;font-size:14px;font-weight:700;line-height:1.5;color:' + theme.text + ';',
      h6: 'margin:12px 0 6px;font-size:13px;font-weight:700;line-height:1.5;color:' + theme.muted + ';',
      p: 'margin:10px 0;font-size:15px;line-height:1.8;color:' + theme.text + ';letter-spacing:0.02em;word-break:break-word;',
      blockquote: 'margin:14px 0;padding:10px 14px;background:' + theme.quoteBg + ';border-left:3.5px solid ' + theme.accent + ';border-radius:0 6px 6px 0;color:' + theme.muted + ';font-size:14px;line-height:1.75;',
      ul: 'margin:10px 0;padding-left:22px;font-size:15px;line-height:1.8;color:' + theme.text + ';',
      ol: 'margin:10px 0;padding-left:22px;font-size:15px;line-height:1.8;color:' + theme.text + ';',
      li: 'margin:4px 0;font-size:15px;line-height:1.75;color:' + theme.text + ';',
      table: 'width:100%;border-collapse:collapse;margin:14px 0;font-size:14px;line-height:1.6;',
      th: 'border:1px solid ' + theme.border + ';padding:8px 10px;background:' + theme.tableHeaderBg + ';font-weight:700;text-align:left;color:' + theme.text + ';',
      td: 'border:1px solid ' + theme.border + ';padding:8px 10px;text-align:left;color:' + theme.text + ';',
      hr: 'border:0;border-top:1px solid ' + theme.border + ';margin:20px 0;',
      img: 'max-width:100%;height:auto;display:block;margin:12px auto;border-radius:6px;',
      strong: 'font-weight:700;color:' + theme.text + ';',
      em: 'font-style:italic;',
      del: 'text-decoration:line-through;color:' + theme.muted + ';',
    };

    Object.keys(rules).forEach(function(tag) {
      var nodes = container.querySelectorAll(tag);
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (el.getAttribute('style') && (tag === 'code' || el.closest('pre'))) continue;
        el.setAttribute('style', rules[tag]);
        el.removeAttribute('class');
      }
    });

    // Inline <code> outside <pre>
    var codes = container.querySelectorAll('code');
    for (var j = 0; j < codes.length; j++) {
      var c = codes[j];
      if (c.closest && c.closest('pre')) continue;
      if (c.getAttribute('style')) continue;
      c.setAttribute('style', 'font-family:Menlo,Monaco,Consolas,monospace;font-size:13.5px;padding:1px 5px;border-radius:4px;background:' + theme.inlineCodeBg + ';color:' + theme.inlineCodeText + ';word-break:break-word;');
      c.removeAttribute('class');
    }

    // Remove remaining class attributes outside section wrappers
    var remaining = container.querySelectorAll('[class]');
    for (var k = 0; k < remaining.length; k++) {
      remaining[k].removeAttribute('class');
    }
  }

  function renderWechatHtml(markdown, options) {
    var opts = options || {};
    var theme = getTheme(opts.theme);
    var useFootnotes = opts.footnotes !== false;
    var mdText = String(markdown == null ? '' : markdown);
    var mdApi = globalThis.ChatSavorMarkdown;
    var rawHtml = (mdApi && typeof mdApi.render === 'function')
      ? mdApi.render(mdText)
      : '<p>' + escapeHtml(mdText).replace(/\n/g, '<br>') + '</p>';

    var doc = (typeof document !== 'undefined') ? document : null;
    if (!doc) {
      return {
        html: '<section style="font-size:15px;line-height:1.8;color:' + theme.text + ';">' + rawHtml + '</section>',
        plainText: mdText,
        footnotes: [],
        theme: theme.id,
      };
    }

    var root = doc.createElement('section');
    root.setAttribute('style', 'font-family:' + theme.bodyFont + ';font-size:15px;line-height:1.8;color:' + theme.text + ';word-wrap:break-word;padding:4px 0;');
    root.innerHTML = rawHtml;

    stripUnsafe(root);
    compileMath(root, theme, doc);
    compileCodeBlocks(root, theme, doc);
    var footnotes = convertLinksToFootnotes(root, theme, doc, useFootnotes);
    applyInlineStyles(root, theme);
    appendFootnoteSection(root, footnotes, theme, doc);

    var plainText = (root.textContent || mdText).trim();
    return {
      html: root.outerHTML,
      plainText: plainText,
      footnotes: footnotes,
      theme: theme.id,
    };
  }

  function fallbackCopyRich(html, plainText) {
    if (typeof document === 'undefined') return false;
    var host = document.createElement('div');
    host.contentEditable = 'true';
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0;pointer-events:none;';
    host.innerHTML = html;
    document.body.appendChild(host);
    var range = document.createRange();
    range.selectNodeContents(host);
    var sel = window.getSelection ? window.getSelection() : null;
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (ignored) {
      ok = false;
    }
    if (sel) sel.removeAllRanges();
    if (host.parentNode) host.parentNode.removeChild(host);
    if (!ok && plainText && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(plainText).then(function() { return true; }).catch(function() { return false; });
    }
    return ok;
  }

  function copyForWechat(markdown, options) {
    var result = renderWechatHtml(markdown, options);
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem !== 'undefined') {
      try {
        var htmlBlob = new Blob([result.html], { type: 'text/html' });
        var textBlob = new Blob([result.plainText], { type: 'text/plain' });
        var item = new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob });
        return navigator.clipboard.write([item]).then(function() {
          return { ok: true, result: result };
        }).catch(function() {
          var ok = fallbackCopyRich(result.html, result.plainText);
          return Promise.resolve(ok).then(function(v) { return { ok: !!v, result: result }; });
        });
      } catch (ignored) {
        var ok = fallbackCopyRich(result.html, result.plainText);
        return Promise.resolve(ok).then(function(v) { return { ok: !!v, result: result }; });
      }
    }
    var copied = fallbackCopyRich(result.html, result.plainText);
    return Promise.resolve(copied).then(function(v) { return { ok: !!v, result: result }; });
  }

  globalThis.ChatSavorWechat = {
    listThemes: listThemes,
    renderWechatHtml: renderWechatHtml,
    copyForWechat: copyForWechat,
  };
})();
