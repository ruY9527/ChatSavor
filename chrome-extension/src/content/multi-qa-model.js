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
        hasThinking: !!scope.querySelector('[class*="thinking"], [class*="reasoning"], [data-testid*="thinking"]')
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
    var indexLines = ['# 问答目录索引', '', '来源平台：' + (meta.platform || 'AI'), '导出时间：' + (meta.datetime || meta.date || new Date().toISOString()), '来源：' + (meta.url || ''), ''];
    var entries = items.map(function (item, index) {
      var label = summary(item.question || item.answer, 40) || '回答';
      var safe = label.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/[. ]+$/g, '_');
      var name = String(index + 1).padStart(2, '0') + '_' + safe + '.md';
      var markdown = composeMultiQAMarkdown([item], Object.assign({}, options, { includeToc: false, numbering: false }));
      if (enabled && metaApi) markdown = metaApi.withFrontmatter(markdown, Object.assign({}, meta, { title: label }), true);
      // Encode destinations so spaces, parentheses and # remain valid Markdown links.
      indexLines.push((index + 1) + '. [' + label.replace(/[\\[\]]/g, '\\$&') + '](./' + encodeURIComponent(name).replace(/[()']/g, function (ch) { return '%' + ch.charCodeAt(0).toString(16); }) + ')');
      return { name: name, data: markdown };
    });
    entries.unshift({ name: '00_目录索引.md', data: indexLines.join('\n') + '\n' });
    var blob = window.ChatSavorZip.pack(entries);
    var base = metaApi ? metaApi.buildFilename(meta, 'md').replace(/\.md$/i, '') : 'ai-response';
    var filename = base + '_multi-qa_' + items.length + 'items.zip';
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
    return { blob: blob, filename: filename };
  }

  window.ChatSavorMultiQAModel = {
    collectQAItems: collectQAItems, extractQAItem: extractQAItem,
    composeMultiQAMarkdown: composeMultiQAMarkdown, buildSplitZip: buildSplitZip,
    loadPrefs: loadPrefs, savePrefs: savePrefs
  };
})();
