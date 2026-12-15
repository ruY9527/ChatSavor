// Multi-QA data and export pipeline. No single-reply preferences are written here.
(function () {
  'use strict';

  var DEFAULTS = {
    includeQuestions: true, qaStyle: 'callout', numbering: true,
    includeToc: false, cotMode: 'omit', includeCitations: true
  };
  var cachedPrefs = Object.assign({}, DEFAULTS);
  var ids = new WeakMap();
  var nextId = 1;
  var fallbackKey = 'chatsavor_multiqa_prefs';

  function normalizePrefs(value) {
    var prefs = Object.assign({}, DEFAULTS);
    if (!value || typeof value !== 'object') return prefs;
    Object.keys(DEFAULTS).forEach(function (key) {
      if (typeof DEFAULTS[key] === 'boolean' && typeof value[key] === 'boolean') prefs[key] = value[key];
    });
    if (/^(callout|heading|quote|dialogue)$/.test(value.qaStyle)) prefs.qaStyle = value.qaStyle;
    if (/^(omit|details|callout)$/.test(value.cotMode)) prefs.cotMode = value.cotMode;
    return prefs;
  }

  function parsePrefs(value) {
    try { return normalizePrefs(typeof value === 'string' ? JSON.parse(value) : value); }
    catch (ignored) { return normalizePrefs(null); }
  }

  function loadPrefs(callback) {
    function fallback() {
      try { cachedPrefs = parsePrefs(localStorage.getItem(fallbackKey)); } catch (ignored) {}
      if (callback) callback(Object.assign({}, cachedPrefs));
    }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get('multiQaPrefs', function (result) {
          if (chrome.runtime && chrome.runtime.lastError) { fallback(); return; }
          cachedPrefs = parsePrefs(result && result.multiQaPrefs);
          if (callback) callback(Object.assign({}, cachedPrefs));
        });
      } else fallback();
    } catch (ignored) { fallback(); }
    return Object.assign({}, cachedPrefs);
  }

  function savePrefs(value) {
    cachedPrefs = normalizePrefs(Object.assign({}, cachedPrefs, value));
    var serialized = JSON.stringify(cachedPrefs);
    function fallback() { try { localStorage.setItem(fallbackKey, serialized); } catch (ignored) {} }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ multiQaPrefs: serialized }, function () {
          if (chrome.runtime && chrome.runtime.lastError) fallback();
        });
      } else fallback();
    } catch (ignored) { fallback(); }
    return Object.assign({}, cachedPrefs);
  }

  function plainText(el) {
    if (!el) return '';
    return String(window.ChatSavorDOM ? window.ChatSavorDOM.text(el) : el.textContent || '').trim();
  }

  function summary(text, limit) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
  }

  // Per-item structure signals used by the picker badges and filter chips.
  function hasCodeMarkup(el) {
    try { return !!(el && el.querySelector && el.querySelector('pre, code')); } catch (ignored) { return false; }
  }

  function hasMathMarkup(el, text) {
    try { if (el && el.querySelector && el.querySelector('.katex, mjx-container, math, [data-math]')) return true; } catch (ignored) {}
    return /\$\$[\s\S]+?\$\$/.test(String(text || ''));
  }

  function hasImageMarkup(el) {
    try { return !!(el && el.querySelector && el.querySelector('img, svg')); } catch (ignored) { return false; }
  }

  function hasTableMarkup(el) {
    try { return !!(el && el.querySelector && el.querySelector('table')); } catch (ignored) { return false; }
  }

  // Lightweight in-reply outline source for the Chat Minimap sub-outline.
  // Only visible h2/h3 headings are returned (at most 20) and the DOM is never mutated.
  function extractHeadings(assistantEl) {
    if (!assistantEl || typeof assistantEl.querySelectorAll !== 'function') return [];
    var nodes;
    try { nodes = assistantEl.querySelectorAll('h2, h3'); } catch (ignored) { return []; }
    var result = [];
    for (var i = 0; i < nodes.length && result.length < 20; i++) {
      var node = nodes[i];
      if (!node) continue;
      if (node.closest && node.closest('.ai-saver-minimap-host, .ai-saver-host, .ai-saver-modal-host, .ai-saver-select-host, .ai-saver-multiqa-host, [hidden], [aria-hidden="true"]')) continue;
      var view = node.ownerDocument && node.ownerDocument.defaultView;
      if (view && typeof view.getComputedStyle === 'function') {
        var style = view.getComputedStyle(node);
        if (style && (style.display === 'none' || style.visibility === 'hidden')) continue;
      }
      var text = String(node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      var level = node.tagName && /^H([23])$/i.test(node.tagName) ? Number(node.tagName.charAt(1)) : 2;
      result.push({ level: level, text: text, element: node });
    }
    return result;
  }

  function collectQAItems(adapter) {
    if (!adapter) return [];
    var turns = typeof adapter.getTurns === 'function' ? adapter.getTurns() : [];
    if (!turns || !turns.length) {
      turns = typeof adapter.getResponses === 'function' ? Array.from(adapter.getResponses()).map(function (el) {
        return { role: 'assistant', element: el };
      }) : [];
    }
    var items = [];
    var currentUserEl = null;
    var repliesPerParent = new Map();
    Array.from(turns).forEach(function (turn) {
      if (turn.role !== 'assistant' || !turn.element) return;
      var parent = turn.element.parentElement;
      repliesPerParent.set(parent, (repliesPerParent.get(parent) || 0) + 1);
    });
    Array.from(turns).forEach(function (turn) {
      if (turn.role === 'user') { currentUserEl = turn.element; return; }
      if (turn.role !== 'assistant' || !turn.element) return;
      var answerText = plainText(turn.element);
      if (!answerText) return;
      var questionEl = currentUserEl;
      if (!questionEl && typeof adapter.findQuestionElement === 'function') questionEl = adapter.findQuestionElement(turn.element);
      if (!ids.has(turn.element)) ids.set(turn.element, 'qa-' + nextId++);
      // A shared thread parent must not give every answer the same thinking badge.
      var parent = turn.element.parentElement;
      var scope = parent && repliesPerParent.get(parent) === 1 ? parent : turn.element;
      items.push({
        id: ids.get(turn.element), originalIndex: items.length,
        questionEl: questionEl || null, replyEl: turn.element,
        questionPreview: summary(plainText(questionEl), 120), answerPreview: summary(answerText, 160),
        charCount: answerText.length, hasQuestion: !!questionEl, selected: true, _extracted: null,
        hasThinking: !!scope.querySelector('[class*="thinking"], [class*="reasoning"], [data-testid*="thinking"]'),
        hasCode: hasCodeMarkup(turn.element),
        hasMath: hasMathMarkup(turn.element, answerText),
        hasImage: hasImageMarkup(turn.element),
        hasTable: hasTableMarkup(turn.element)
      });
    });
    return items;
  }

  function markdownText(result) { return String(typeof result === 'string' ? result : result && result.markdown || '').trim(); }

  function extractQAItem(adapter, item) {
    if (item._extracted) return item._extracted;
    var question = '';
    if (item.questionEl) {
      question = markdownText(typeof adapter.extractQuestion === 'function'
        ? adapter.extractQuestion(item.questionEl) : window.ChatSavorCore.extractMarkdown(item.questionEl));
    }
    var result = adapter.extractMarkdown(item.replyEl);
    var mdApi = window.ChatSavorMarkdown;
    item._extracted = {
      questionMd: question, answerMd: markdownText(result), thinking: String(result && result.thinking || ''),
      citations: mdApi && typeof mdApi.collectCitations === 'function' ? mdApi.collectCitations(item.replyEl) : []
    };
    return item._extracted;
  }

  // Accept both the public composer shape and the lazy extraction cache shape.
  function normalizedItems(items) {
    return (items || []).map(function (item) {
      return {
        question: String(item.question != null ? item.question : item.questionMd || '').replace(/\r\n?/g, '\n').trim(),
        answer: String(item.answer != null ? item.answer : item.answerMd || '').trim(),
        thinking: String(item.thinking || ''), citations: item.citations || []
      };
    }).filter(function (item) { return item.question || item.answer; });
  }

  function quoted(text) { return text.split('\n').map(function (line) { return line ? '> ' + line : '>'; }).join('\n'); }

  // Only annotate prose: Markdown examples in fenced/inline code must stay verbatim.
  function annotateCitations(text, citations) {
    var fence = null;
    var seen = new Set();
    return text.split('\n').map(function (line) {
      var match = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
      if (match) {
        if (!fence) fence = match[1];
        else if (match[1][0] === fence[0] && match[1].length >= fence.length) fence = null;
        return line;
      }
      if (fence) return line;
      return line.split(/(`+[^`]*`+)/g).map(function (part) {
        if (part[0] === '`') return part;
        citations.forEach(function (c) {
          var marker = '](' + c.url + ')';
          var segments = part.split(marker);
          for (var i = 1; i < segments.length; i++) {
            var existing = /^\s*\[\^\d+\]/.exec(segments[i]);
            if (seen.has(c.url) && !existing) continue;
            segments[i] = ' [^' + c.index + ']' + segments[i].slice(existing ? existing[0].length : 0);
            seen.add(c.url);
          }
          part = segments.join(marker);
        });
        return part;
      }).join('');
    }).join('\n');
  }

  function composeMultiQAMarkdown(extractedItems, options) {
    var opts = normalizePrefs(options);
    var items = normalizedItems(extractedItems);
    var mdApi = window.ChatSavorMarkdown;
    var citations = [];
    var seen = new Set();
    if (opts.includeCitations) items.forEach(function (item) {
      item.citations.forEach(function (c) {
        if (!c.url || seen.has(c.url)) return;
        seen.add(c.url);
        citations.push({ index: citations.length + 1, title: c.title || c.url, url: c.url });
      });
    });
    var parts = items.map(function (item, index) {
      var suffix = opts.numbering ? ' ' + (index + 1) : '';
      var answer = opts.includeCitations ? annotateCitations(item.answer, citations) : item.answer;
      var body = mdApi.applyThinkingMode(answer, item.thinking, opts.cotMode);
      if (!opts.includeQuestions || !item.question) {
        return (opts.numbering && items.length > 1 ? '## 回答' + suffix + '\n\n' : '') + body;
      }
      if (opts.qaStyle === 'heading') return '## Q' + (opts.numbering ? index + 1 : '') + '：' + summary(item.question, 48) + '\n\n### 提问\n\n' + item.question + '\n\n### 回答\n\n' + body;
      if (opts.qaStyle === 'quote') return '> **提问' + suffix + '**：' + (item.question.indexOf('\n') === -1 ? item.question : '\n' + quoted(item.question)) + '\n\n' + body;
      if (opts.qaStyle === 'dialogue') return '## 👤 提问' + suffix + '\n\n' + item.question + '\n\n## 🤖 回答' + suffix + '\n\n' + body;
      return '> [!question] 提问' + suffix + '\n' + quoted(item.question) + '\n\n' + body;
    });
    var markdown = parts.join('\n\n---\n\n');
    if (opts.includeToc && items.length >= 2) {
      markdown = '## 目录\n\n' + items.map(function (item, index) {
        return (index + 1) + '. ' + (opts.includeQuestions && item.question ? summary(item.question, 48) : '回答 ' + (index + 1));
      }).join('\n') + '\n\n---\n\n' + markdown;
    }
    return markdown + (citations.length ? mdApi.footnotes(citations) : '');
  }

  function buildSplitZip(extractedItems, options, pageMeta) {
    var items = normalizedItems(extractedItems);
    if (!items.length) throw new Error('请至少选择一组有内容的问答。');
    var core = window.ChatSavorCore;
    var metaApi = window.ChatSavorMeta;
    var meta = pageMeta || (metaApi ? metaApi.getPageMeta(null, items[0].question || items[0].answer) : {});
    var frontmatter = core.getPrefs().frontmatter;
    var enabled = frontmatter === true || frontmatter === 'true' || frontmatter === '1';
    var indexLines = splitIndexLines(meta);
    var entries = items.map(function (item, index) {
      var label = summary(item.question || item.answer, 40) || '回答';
      var name = splitNoteName(item, index);
      var markdown = composeMultiQAMarkdown([item], Object.assign({}, options, { includeToc: false, numbering: false }));
      if (enabled && metaApi) markdown = metaApi.withFrontmatter(markdown, Object.assign({}, meta, { title: label }), true);
      // Encode destinations so spaces, parentheses and # remain valid Markdown links.
      indexLines.push((index + 1) + '. [' + label.replace(/[\\[\]]/g, '\\$&') + '](' + encodeIndexDestination(name) + ')');
      return { name: name, data: markdown };
    });
    entries.unshift({ name: '00_目录索引.md', data: indexLines.join('\n') + '\n' });
    var blob = window.ChatSavorZip.pack(entries);
    var filename = splitZipFilename(meta, items.length);
    triggerDownload(blob, filename);
    return { blob: blob, filename: filename };
  }

  function splitIndexLines(meta) {
    return ['# 问答目录索引', '', '来源平台：' + (meta.platform || 'AI'), '导出时间：' + (meta.datetime || meta.date || new Date().toISOString()), '来源：' + (meta.url || ''), ''];
  }

  function splitNoteName(item, index) {
    var label = summary(item.question || item.answer, 40) || '回答';
    var safe = label.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/[. ]+$/g, '_');
    return String(index + 1).padStart(2, '0') + '_' + safe + '.md';
  }

  function encodeIndexDestination(name) {
    return './' + encodeURIComponent(name).replace(/[()']/g, function (ch) { return '%' + ch.charCodeAt(0).toString(16); });
  }

  function splitZipFilename(meta, count) {
    var metaApi = window.ChatSavorMeta;
    var base = metaApi ? metaApi.buildFilename(meta, 'md').replace(/\.md$/i, '') : 'ai-response';
    return base + '_multi-qa_' + count + 'items.zip';
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename;
    try {
      (document.body || document.documentElement).appendChild(anchor);
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
  }

  // Async split export: same note shape plus offline assets, deduped across items.
  function buildSplitFilesAsync(extractedItems, options, pageMeta) {
    var opts = Object.assign({}, options || {});
    var bundleAssets = opts.bundleAssets !== false;
    var items = normalizedItems(extractedItems);
    if (!items.length) return Promise.reject(new Error('请至少选择一组有内容的问答。'));
    var core = window.ChatSavorCore;
    var metaApi = window.ChatSavorMeta;
    var meta = pageMeta || (metaApi ? metaApi.getPageMeta(null, items[0].question || items[0].answer) : {});
    var frontmatter = core && typeof core.getPrefs === 'function' ? core.getPrefs().frontmatter : null;
    var enabled = frontmatter === true || frontmatter === 'true' || frontmatter === '1';
    var assetsApi = bundleAssets ? window.ChatSavorAssets : null;
    var stats = { total: 0, fetched: 0, failed: 0 };
    var notes = [];
    var assetFiles = [];
    var seenUrl = new Map();
    var chain = Promise.resolve();
    items.forEach(function (item, index) {
      chain = chain.then(function () {
        var label = summary(item.question || item.answer, 40) || '回答';
        var name = splitNoteName(item, index);
        var markdown = composeMultiQAMarkdown([item], Object.assign({}, opts, { includeToc: false, numbering: false }));
        if (enabled && metaApi) markdown = metaApi.withFrontmatter(markdown, Object.assign({}, meta, { title: label }), true);
        if (!assetsApi || typeof assetsApi.collectAndFetchAssets !== 'function') {
          notes.push({ relativePath: name, data: markdown });
          return null;
        }
        // Known URLs are rewritten first so a shared image is fetched only once.
        return assetsApi.collectAndFetchAssets(rewriteKnownAssets(markdown, seenUrl)).then(function (result) {
          var group = 'qa' + String(index + 1).padStart(2, '0');
          if (result && result.stats) {
            stats.total += result.stats.total || 0;
            stats.fetched += result.stats.fetched || 0;
            stats.failed += result.stats.failed || 0;
          }
          var body = String(result && result.markdown || markdown);
          (result && result.assets || []).forEach(function (asset) {
            var base = String(asset.name || 'fig.png').replace(/^.*\//, '');
            var key = asset.originalUrl || asset.path || base;
            var target = seenUrl.get(key);
            if (!target) {
              target = 'assets/' + group + '_' + base;
              seenUrl.set(key, target);
              assetFiles.push({ relativePath: target, data: asset.bytes });
            }
            body = body.split('./assets/' + base).join('./' + target);
          });
          notes.push({ relativePath: name, data: body });
        });
      });
    });
    var indexLines = splitIndexLines(meta);
    items.forEach(function (item, index) {
      var label = summary(item.question || item.answer, 40) || '回答';
      indexLines.push((index + 1) + '. [' + label.replace(/[\\[\]]/g, '\\$&') + '](' + encodeIndexDestination(splitNoteName(item, index)) + ')');
    });
    return chain.then(function () {
      var files = [{ relativePath: '00_目录索引.md', data: indexLines.join('\n') + '\n' }].concat(notes, assetFiles);
      return { files: files, stats: stats, filename: splitZipFilename(meta, items.length), noteCount: notes.length };
    });
  }

  function rewriteKnownAssets(markdown, seenUrl) {
    var text = String(markdown || '');
    seenUrl.forEach(function (target, url) {
      if (!url || url.indexOf('assets/') === 0) return;
      text = text.split(url).join('./' + target);
    });
    return text;
  }

  function buildSplitZipAsync(extractedItems, options, pageMeta) {
    return buildSplitFilesAsync(extractedItems, options, pageMeta).then(function (result) {
      var entries = result.files.map(function (file) { return { name: file.relativePath, data: file.data }; });
      var blob = window.ChatSavorZip.pack(entries, 'application/zip');
      triggerDownload(blob, result.filename);
      return { blob: blob, filename: result.filename, stats: result.stats, entriesCount: entries.length };
    });
  }

  window.ChatSavorMultiQAModel = {
    collectQAItems: collectQAItems, buildQAItems: collectQAItems, extractQAItem: extractQAItem,
    extractHeadings: extractHeadings,
    composeMultiQAMarkdown: composeMultiQAMarkdown, buildSplitZip: buildSplitZip,
    buildSplitZipAsync: buildSplitZipAsync, buildSplitFilesAsync: buildSplitFilesAsync,
    loadPrefs: loadPrefs, savePrefs: savePrefs
  };
})();
