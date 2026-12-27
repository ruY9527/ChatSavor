// ChatSavor — text-selection highlight, annotation and digest export (v2.3-A).
// Shadow DOM isolated popovers, safe text-node wrapping, fuzzy anchor restore,
// local persistence via ChatSavorHighlightStore, and Chat Minimap integration.
// Exposed as window.ChatSavorHighlighter.
(function () {
  'use strict';

  if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.dispose === 'function') {
    try { window.ChatSavorHighlighter.dispose(); } catch (ignored) {}
  }

  var root = typeof window !== 'undefined' ? window : globalThis;
  var POPOVER_CLASS = 'ai-saver-highlight-popover-host';
  var MARK_CLASS = 'cs-hl-mark';
  var NOTE_CLASS = 'cs-hl-note-dot';
  var STYLE_ATTR = 'data-chatsavor-highlight-style';
  var OWN_UI_SELECTOR = '.ai-saver-host, .ai-saver-modal-host, .ai-saver-launcher-host, .ai-saver-select-host, .ai-saver-select-mark, .ai-saver-rulepicker-host, .ai-saver-minimap-host, .ai-saver-highlight-popover-host, .cs-hl-note-dot';
  var EXCLUDED_SELECTOR = 'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"], form, nav, ' + OWN_UI_SELECTOR;
  var COLORS = { yellow: '#fef08a', green: '#bbf7d0', blue: '#bfdbfe' };
  var CONTEXT_LEN = 32;
  var MAX_QUOTE = 2000;

  var state = {
    adapter: null,
    attached: false,
    disposed: false,
    routeActive: true,
    url: '',
    urlHash: '',
    records: [],
    byId: {},
    pendingSelection: null,
    selectionPopover: null,
    editor: null,
    cardPopover: null,
    toastHost: null,
    toastTimer: null,
    restoreObserver: null,
    restoreTimer: null,
    listenersBound: false,
    styleEl: null,
  };

  var POPOVER_CSS = [
    ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans SC",sans-serif;font-size:12.5px;line-height:1.45;color:#0f172a}',
    '.cs-hl-bar{display:inline-flex;align-items:center;gap:5px;padding:5px 7px;background:rgba(15,23,42,.94);color:#f8fafc;border:1px solid rgba(255,255,255,.14);border-radius:999px;box-shadow:0 12px 32px rgba(2,6,23,.38);white-space:nowrap}',
    '.cs-hl-btn{display:inline-flex;align-items:center;gap:3px;padding:4px 9px;border:none;border-radius:999px;background:rgba(255,255,255,.1);color:#f8fafc;font-size:12px;cursor:pointer;font-family:inherit}',
    '.cs-hl-btn:hover{background:rgba(255,255,255,.2)}',
    '.cs-hl-sep{width:1px;height:16px;background:rgba(255,255,255,.18);margin:0 1px}',
    '.cs-hl-color{width:18px;height:18px;padding:0;border-radius:999px;border:2px solid transparent;cursor:pointer;flex:none}',
    '.cs-hl-color[data-color="yellow"]{background:#fef08a}',
    '.cs-hl-color[data-color="green"]{background:#bbf7d0}',
    '.cs-hl-color[data-color="blue"]{background:#bfdbfe}',
    '.cs-hl-color.is-active{border-color:#fff;box-shadow:0 0 0 1px rgba(255,255,255,.5)}',
    '.cs-hl-card{display:flex;flex-direction:column;gap:6px;padding:8px 10px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 14px 36px rgba(15,23,42,.22);min-width:200px}',
    '.cs-hl-card img{max-width:220px;max-height:320px;border-radius:8px;display:block}',
    '.cs-hl-card-actions{display:flex;gap:5px;flex-wrap:wrap}',
    '.cs-hl-card-actions button{padding:4px 8px;border:1px solid #e2e8f0;border-radius:6px;background:#f8fafc;color:#334155;font-size:11.5px;cursor:pointer;font-family:inherit}',
    '.cs-hl-editor{display:flex;flex-direction:column;gap:7px;width:264px;padding:9px 10px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;box-shadow:0 16px 40px rgba(15,23,42,.24);color:#0f172a}',
    '.cs-hl-editor-head{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11px;font-weight:600;color:#475569}',
    '.cs-hl-editor-colors{display:flex;gap:5px;align-items:center}',
    '.cs-hl-editor-color{width:16px;height:16px;padding:0;border-radius:999px;border:2px solid transparent;cursor:pointer}',
    '.cs-hl-editor-color[data-color="yellow"]{background:#fef08a}',
    '.cs-hl-editor-color[data-color="green"]{background:#bbf7d0}',
    '.cs-hl-editor-color[data-color="blue"]{background:#bfdbfe}',
    '.cs-hl-editor-color.is-active{border-color:#4f46e5}',
    '.cs-hl-note-input{width:100%;box-sizing:border-box;min-height:62px;resize:vertical;border:1px solid #cbd5e1;border-radius:8px;padding:7px 8px;font-family:inherit;font-size:12px;line-height:1.5;color:#0f172a;background:#f8fafc}',
    '.cs-hl-editor-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap}',
    '.cs-hl-editor-actions button{padding:4px 9px;border-radius:7px;border:1px solid #e2e8f0;background:#f8fafc;color:#334155;font-size:11.5px;cursor:pointer;font-family:inherit}',
    '.cs-hl-editor-actions .cs-hl-save{background:#4f46e5;border-color:#4f46e5;color:#fff;font-weight:600}',
    '.cs-hl-editor-actions .cs-hl-delete{color:#dc2626}',
  ].join('\n');

  function pageCss() {
    return [
      '.cs-hl-mark{background:#fef08a;color:inherit;border-radius:2px;padding:0 1px;cursor:pointer;transition:background 120ms ease}',
      '.cs-hl-mark[data-cs-hl-color="green"]{background:#bbf7d0}',
      '.cs-hl-mark[data-cs-hl-color="blue"]{background:#bfdbfe}',
      '.cs-hl-note-dot{display:inline-block;margin-left:2px;font-size:10px;line-height:1;color:#b45309;vertical-align:super;cursor:pointer;user-select:none;-webkit-user-select:none}',
    ].join('\n');
  }

  function dom() { return root.ChatSavorDOM || null; }
  function storeApi() { return root.ChatSavorHighlightStore || null; }
  function minimapStoreApi() { return root.ChatSavorMinimapStore || null; }
  function coreApi() { return root.ChatSavorCore || null; }
  function masterApi() { return root.ChatSavorMarkdown || null; }

  function cloneRecord(record) {
    return {
      id: record.id,
      urlHash: record.urlHash,
      turnHash: record.turnHash,
      color: record.color,
      quote: record.quote,
      prefix: record.prefix,
      suffix: record.suffix,
      note: record.note,
      sourceUrl: record.sourceUrl || '',
      title: record.title || '',
      platform: record.platform || '',
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  function normalizeRecord(record) {
    var store = storeApi();
    if (store && typeof store.normalize === 'function') return store.normalize(record);
    var src = record && typeof record === 'object' ? record : {};
    var created = typeof src.createdAt === 'number' && isFinite(src.createdAt) ? src.createdAt : Date.now();
    return {
      id: String(src.id || ('hl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
      urlHash: String(src.urlHash || ''),
      turnHash: String(src.turnHash || ''),
      color: COLORS[src.color] ? src.color : 'yellow',
      quote: String(src.quote || '').slice(0, MAX_QUOTE),
      prefix: String(src.prefix || '').slice(0, CONTEXT_LEN),
      suffix: String(src.suffix || '').slice(0, CONTEXT_LEN),
      note: String(src.note || '').slice(0, 4000),
      sourceUrl: String(src.sourceUrl || '').slice(0, 1000),
      title: String(src.title || '').slice(0, 200),
      platform: String(src.platform || '').slice(0, 64),
      createdAt: created,
      updatedAt: typeof src.updatedAt === 'number' && isFinite(src.updatedAt) ? src.updatedAt : created,
    };
  }

  function prefValue(key, fallback) {
    try {
      if (root.ChatSavorPrefs && typeof root.ChatSavorPrefs.get === 'function') {
        var v = root.ChatSavorPrefs.get(key);
        if (v !== undefined && v !== null) return v;
      }
      if (root.ChatSavorCore && typeof root.ChatSavorCore.getPrefs === 'function') {
        var all = root.ChatSavorCore.getPrefs();
        if (all && all[key] !== undefined && all[key] !== null) return all[key];
      }
    } catch (ignored) {}
    return fallback;
  }

  function isFalseValue(v) { return v === false || v === 'false' || v === '0'; }
  function highlighterEnabled() {
    if (state.disposed) return false;
    return !isFalseValue(prefValue('highlighterEnabled', true));
  }

  function ensureStyle() {
    if (state.styleEl && state.styleEl.isConnected) return state.styleEl;
    var existing = document.querySelector('style[' + STYLE_ATTR + '="1"]');
    if (existing) { state.styleEl = existing; return existing; }
    var style = document.createElement('style');
    style.setAttribute(STYLE_ATTR, '1');
    style.textContent = pageCss();
    var parent = document.head || document.documentElement;
    if (parent) parent.appendChild(style);
    state.styleEl = style;
    return style;
  }

  function removeStyle() {
    document.querySelectorAll('style[' + STYLE_ATTR + '="1"]').forEach(function (node) { node.remove(); });
    state.styleEl = null;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // ── DOM text & safe anchor helpers ──────────────────────────────────

  function getReplies() {
    var adapter = state.adapter;
    if (!adapter) return [];
    var replies = [];
    try {
      if (typeof adapter.getResponses === 'function') {
        replies = Array.from(adapter.getResponses() || []);
      }
      if (!replies.length && typeof adapter.getTurns === 'function') {
        replies = Array.from(adapter.getTurns() || []).filter(function (t) { return t && t.role === 'assistant' && t.element; }).map(function (t) { return t.element; });
      }
    } catch (ignored) { replies = []; }
    return replies.filter(function (node) { return node && node.nodeType === 1; });
  }

  function getLogicalText(rootNode) {
    var entries = [];
    var text = '';
    if (!rootNode) return { text: text, entries: entries };
    var walker;
    try {
      walker = document.createTreeWalker(rootNode, 4 /* SHOW_TEXT */, {
        acceptNode: function (node) {
          var parent = node.parentElement;
          if (!parent) return 2;
          try {
            if (parent.closest(OWN_UI_SELECTOR + ', script, style, noscript, textarea, input')) return 2;
            if (parent.closest('[hidden], [aria-hidden="true"]')) return 2;
          } catch (ignored) {}
          return 1;
        },
      });
    } catch (ignored) { return { text: text, entries: entries }; }
    var node;
    while ((node = walker.nextNode())) {
      var value = node.nodeValue || '';
      if (!value) continue;
      var start = text.length;
      text += value;
      entries.push({ node: node, start: start, end: text.length });
    }
    return { text: text, entries: entries };
  }

  function nodeExcluded(node) {
    if (!node) return true;
    var element = node.nodeType === 1 ? node : node.parentElement;
    if (!element || !element.closest) return true;
    try {
      return !!element.closest(EXCLUDED_SELECTOR + ', script, style, noscript');
    } catch (ignored) { return false; }
  }

  function containsNode(container, node) {
    if (!container || !node) return false;
    if (container === node) return true;
    try { return container.contains(node); } catch (ignored) { return false; }
  }

  function findReplyForSelection(range) {
    var replies = getReplies();
    for (var i = 0; i < replies.length; i++) {
      var reply = replies[i];
      if (containsNode(reply, range.startContainer) && containsNode(reply, range.endContainer)) return reply;
    }
    return null;
  }

  function offsetsFromRange(reply, range, logical) {
    var map = new Map();
    logical.entries.forEach(function (entry) { map.set(entry.node, entry); });
    var start = null;
    var end = null;
    if (range.startContainer && range.startContainer.nodeType === 3 && map.has(range.startContainer)) {
      var se = map.get(range.startContainer);
      start = se.start + Math.min(range.startOffset, (range.startContainer.nodeValue || '').length);
    }
    if (range.endContainer && range.endContainer.nodeType === 3 && map.has(range.endContainer)) {
      var ee = map.get(range.endContainer);
      end = ee.start + Math.min(range.endOffset, (range.endContainer.nodeValue || '').length);
    }
    if (start == null || end == null || end <= start) {
      var raw = '';
      try { raw = String(range.toString() || ''); } catch (ignored) { raw = ''; }
      if (!raw) return null;
      var idx = logical.text.indexOf(raw);
      if (idx === -1) {
        var trimmed = raw.trim();
        if (!trimmed) return null;
        idx = logical.text.indexOf(trimmed);
        if (idx === -1) return null;
        raw = trimmed;
      }
      start = idx;
      end = idx + raw.length;
    }
    return { start: start, end: end };
  }

  function plainText(node) {
    if (!node) return '';
    var api = dom();
    if (api && typeof api.text === 'function') {
      try { return String(api.text(node) || '').trim(); } catch (ignored) {}
    }
    return String(node.textContent || '').trim();
  }

  function summaryText(text, limit) {
    var value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return value.slice(0, limit || 120).replace(/[\uD800-\uDBFF]$/, '');
  }

  function qaItems() {
    try {
      var model = root.ChatSavorMultiQAModel;
      if (model && typeof model.collectQAItems === 'function') {
        var items = model.collectQAItems(state.adapter);
        if (Array.isArray(items)) return items;
      }
    } catch (ignored) {}
    return [];
  }

  function fallbackItemForReply(reply) {
    var answer = plainText(reply);
    var questionEl = null;
    try {
      if (state.adapter && typeof state.adapter.findQuestionElement === 'function') questionEl = state.adapter.findQuestionElement(reply);
    } catch (ignored) {}
    if (!questionEl && state.adapter && typeof state.adapter.getTurns === 'function') {
      try {
        var turns = Array.from(state.adapter.getTurns() || []);
        var idx = turns.findIndex(function (t) { return t && t.element === reply; });
        for (var i = idx - 1; i >= 0; i--) if (turns[i] && turns[i].role === 'user') { questionEl = turns[i].element; break; }
      } catch (ignored) {}
    }
    var question = plainText(questionEl);
    return {
      questionPreview: summaryText(question, 120),
      answerPreview: summaryText(answer, 160),
      charCount: answer.length,
    };
  }

  function itemForReply(reply) {
    var items = qaItems();
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].replyEl === reply) return items[i];
    }
    return null;
  }

  function turnHashForReply(reply) {
    var store = minimapStoreApi();
    if (!store || typeof store.turnFingerprint !== 'function') return '';
    var item = itemForReply(reply);
    if (!item) item = fallbackItemForReply(reply);
    try { return store.turnFingerprint(item); } catch (ignored) { return ''; }
  }

  // ── Safe wrapping / unwrapping ──────────────────────────────────────

  function noteDotsFor(id) {
    return Array.from(document.querySelectorAll('.' + NOTE_CLASS)).filter(function (dot) {
      return dot.getAttribute('data-cs-hl-id') === id;
    });
  }

  function marksFor(id) {
    return Array.from(document.querySelectorAll('.' + MARK_CLASS)).filter(function (mark) {
      return mark.getAttribute('data-cs-hl-id') === id;
    });
  }

  function noteTooltipText(note) {
    var clean = String(note || '').trim();
    return clean ? ('批注：' + clean) : '点击添加/编辑批注';
  }

  function appendNoteDot(mark, id, note) {
    if (!mark || !mark.parentNode) return null;
    var existing = noteDotsFor(id);
    if (existing.length) {
      existing[0].setAttribute('title', noteTooltipText(note));
      return existing[0];
    }
    var dot = document.createElement('span');
    dot.className = NOTE_CLASS;
    dot.setAttribute('data-cs-hl-id', id);
    dot.setAttribute('title', noteTooltipText(note));
    dot.textContent = '✎';
    mark.parentNode.insertBefore(dot, mark.nextSibling);
    return dot;
  }

  function removeNoteDots(id) {
    noteDotsFor(id).forEach(function (dot) { if (dot.parentNode) dot.parentNode.removeChild(dot); });
  }

  function unwrapMark(mark) {
    if (!mark || !mark.parentNode) return;
    var parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    try { parent.normalize(); } catch (ignored) {}
  }

  function unwrapId(id) {
    var marks = id == null ? Array.from(document.querySelectorAll('.' + MARK_CLASS)) : marksFor(id);
    marks.forEach(unwrapMark);
    if (id == null) {
      Array.from(document.querySelectorAll('.' + NOTE_CLASS)).forEach(function (dot) { if (dot.parentNode) dot.parentNode.removeChild(dot); });
    } else {
      removeNoteDots(id);
    }
  }

  function wrapOffsets(reply, start, end, record) {
    if (!reply || !record || end <= start) return [];
    ensureStyle();
    var logical = getLogicalText(reply);
    var marks = [];
    logical.entries.forEach(function (entry) {
      if (entry.end <= start || entry.start >= end) return;
      var node = entry.node;
      if (!node || !node.parentNode) return;
      var parentEl = node.parentElement;
      if (parentEl && parentEl.closest('.' + MARK_CLASS)) return; // never nest/duplicate marks
      var len = (node.nodeValue || '').length;
      var localStart = Math.max(0, start - entry.start);
      var localEnd = Math.min(len, end - entry.start);
      if (localEnd <= localStart) return;
      var value = node.nodeValue || '';
      var before = value.slice(0, localStart);
      var middle = value.slice(localStart, localEnd);
      var after = value.slice(localEnd);
      if (!middle) return;
      var mark = document.createElement('mark');
      mark.className = MARK_CLASS;
      mark.setAttribute('data-cs-hl-id', record.id);
      mark.setAttribute('data-cs-hl-color', record.color || 'yellow');
      mark.setAttribute('title', noteTooltipText(record.note));
      mark.style.backgroundColor = COLORS[record.color] || COLORS.yellow;
      mark.textContent = middle;
      var frag = document.createDocumentFragment();
      if (before) frag.appendChild(document.createTextNode(before));
      frag.appendChild(mark);
      if (after) frag.appendChild(document.createTextNode(after));
      node.parentNode.replaceChild(frag, node);
      marks.push(mark);
    });
    if (record.note && marks.length) appendNoteDot(marks[marks.length - 1], record.id, record.note);
    return marks;
  }

  function commonSuffixLength(a, b) {
    var i = 0;
    while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
    return i;
  }

  function commonPrefixLength(a, b) {
    var i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return i;
  }

  function locateQuote(text, record) {
    var quote = String(record.quote || '');
    if (!quote) return -1;
    var prefix = String(record.prefix || '');
    var suffix = String(record.suffix || '');
    if (prefix || suffix) {
      var anchor = prefix + quote + suffix;
      var exact = text.indexOf(anchor);
      if (exact !== -1) return exact + prefix.length;
    }
    var bestIndex = -1;
    var bestScore = -1;
    var pos = text.indexOf(quote);
    while (pos !== -1) {
      var before = text.slice(Math.max(0, pos - prefix.length), pos);
      var after = text.slice(pos + quote.length, pos + quote.length + suffix.length);
      var score = commonSuffixLength(before, prefix) + commonPrefixLength(after, suffix);
      if (score > bestScore) { bestScore = score; bestIndex = pos; }
      pos = text.indexOf(quote, pos + 1);
    }
    return bestIndex;
  }

  function restoreRecords() {
    if (!state.attached || state.routeActive === false || state.disposed) return 0;
    ensureStyle();
    var replies = getReplies();
    var turnMap = {};
    replies.forEach(function (reply) {
      var th = turnHashForReply(reply);
      if (!th) return;
      if (!turnMap[th]) turnMap[th] = [];
      turnMap[th].push(reply);
    });
    var restored = 0;
    state.records.slice().sort(function (a, b) {
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return String(a.id).localeCompare(String(b.id));
    }).forEach(function (record) {
      if (marksFor(record.id).length) return;
      var candidates = record.turnHash && turnMap[record.turnHash] ? turnMap[record.turnHash].slice() : [];
      if (!candidates.length) candidates = replies.slice();
      for (var i = 0; i < candidates.length; i++) {
        var reply = candidates[i];
        var logical = getLogicalText(reply);
        var start = locateQuote(logical.text, record);
        if (start === -1) continue;
        var end = start + String(record.quote || '').length;
        if (end <= start) continue;
        var marks = wrapOffsets(reply, start, end, record);
        if (marks.length) { restored++; break; }
      }
    });
    return restored;
  }

  function hasUnrestoredRecords() {
    if (!state.records.length) return false;
    for (var i = 0; i < state.records.length; i++) {
      if (!marksFor(state.records[i].id).length) return true;
    }
    return false;
  }

  function isOwnMutationNode(node) {
    if (!node) return false;
    var element = node.nodeType === 1 ? node : node.parentElement;
    if (!element || !element.closest) return false;
    try {
      return !!element.closest(OWN_UI_SELECTOR + ', .' + MARK_CLASS);
    } catch (ignored) { return false; }
  }

  function scheduleRestore() {
    if (state.disposed || !state.attached || state.routeActive === false) return;
    if (!hasUnrestoredRecords()) return;
    if (state.restoreTimer) return;
    state.restoreTimer = setTimeout(function () {
      state.restoreTimer = null;
      if (state.disposed || !state.attached || state.routeActive === false) return;
      if (!hasUnrestoredRecords()) return;
      var restored = restoreRecords();
      if (restored > 0) notifyChanged('restore', null);
    }, 250);
  }

  function disconnectRestoreObserver() {
    if (state.restoreTimer) {
      clearTimeout(state.restoreTimer);
      state.restoreTimer = null;
    }
    if (state.restoreObserver) {
      try { state.restoreObserver.disconnect(); } catch (ignored) {}
      state.restoreObserver = null;
    }
  }

  function ensureRestoreObserver() {
    if (state.disposed || !state.attached || state.routeActive === false) return;
    if (!state.records.length || state.restoreObserver) return;
    if (typeof root.MutationObserver !== 'function') return;
    var target = document.body || document.documentElement;
    if (!target) return;
    try {
      state.restoreObserver = new root.MutationObserver(function (mutations) {
        if (!state.records.length || !hasUnrestoredRecords()) return;
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.target && isOwnMutationNode(m.target)) continue;
          if (m.addedNodes && m.addedNodes.length) {
            var external = false;
            for (var j = 0; j < m.addedNodes.length; j++) {
              if (!isOwnMutationNode(m.addedNodes[j])) { external = true; break; }
            }
            if (external) { scheduleRestore(); return; }
          }
        }
      });
      state.restoreObserver.observe(target, { childList: true, subtree: true });
    } catch (ignored) {
      state.restoreObserver = null;
    }
  }

  function closeToast() {
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
      state.toastTimer = null;
    }
    if (state.toastHost && state.toastHost.parentNode) {
      state.toastHost.parentNode.removeChild(state.toastHost);
    }
    state.toastHost = null;
  }

  function showToast(message, isError) {
    if (state.disposed || !message) return;
    closeToast();
    var host = document.createElement('div');
    host.className = POPOVER_CLASS;
    host.setAttribute('data-role', 'toast');
    host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483636;pointer-events:none;';
    var shadow = host.attachShadow({ mode: 'open' });
    var box = document.createElement('div');
    box.style.cssText = 'padding:8px 12px;border-radius:10px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;font-size:12px;line-height:1.4;color:#fff;box-shadow:0 12px 28px rgba(2,6,23,.28);background:' + (isError ? '#dc2626' : 'rgba(15,23,42,.92)') + ';';
    box.textContent = String(message);
    shadow.appendChild(box);
    (document.body || document.documentElement).appendChild(host);
    state.toastHost = host;
    state.toastTimer = setTimeout(closeToast, 2600);
  }

  function rebuildIndex() {
    state.byId = {};
    state.records.forEach(function (record) { state.byId[record.id] = record; });
  }

  // ── State / notifications ───────────────────────────────────────────

  function countsByTurn() {
    var counts = {};
    state.records.forEach(function (record) {
      if (!record.turnHash) return;
      counts[record.turnHash] = (counts[record.turnHash] || 0) + 1;
    });
    return counts;
  }

  function notifyMinimap() {
    try {
      if (root.ChatSavorMinimap && typeof root.ChatSavorMinimap.refresh === 'function' && !state.disposed) {
        root.ChatSavorMinimap.refresh();
      }
    } catch (ignored) {}
  }

  function notifyChanged(action, record) {
    if (state.disposed) return;
    var detail = {
      action: action || 'update',
      url: state.url,
      urlHash: state.urlHash,
      count: state.records.length,
      countsByTurn: countsByTurn(),
      record: record ? cloneRecord(record) : null,
      records: state.records.map(cloneRecord),
    };
    try {
      var view = root;
      var event;
      if (view && typeof view.CustomEvent === 'function') {
        event = new view.CustomEvent('chatsavor:highlights-changed', { detail: detail });
      } else {
        event = document.createEvent('CustomEvent');
        event.initCustomEvent('chatsavor:highlights-changed', false, false, detail);
      }
      if (view && typeof view.dispatchEvent === 'function') view.dispatchEvent(event);
      else if (document && typeof document.dispatchEvent === 'function') document.dispatchEvent(event);
    } catch (ignored) {}
    notifyMinimap();
  }

  // ── Popover positioning / lifecycle ─────────────────────────────────

  function rectFromRange(range) {
    var rect = { left: 100, top: 100, width: 0, height: 20, bottom: 120, right: 100 };
    try {
      if (range && typeof range.getBoundingClientRect === 'function') {
        var r = range.getBoundingClientRect();
        if (r && isFinite(r.left) && isFinite(r.top)) {
          rect = {
            left: r.left, top: r.top, width: r.width || 0, height: r.height || 20,
            right: r.right != null ? r.right : r.left + (r.width || 0),
            bottom: r.bottom != null ? r.bottom : r.top + (r.height || 20),
          };
        }
      }
    } catch (ignored) {}
    return rect;
  }

  function rectFromElement(node) {
    try {
      if (node && typeof node.getBoundingClientRect === 'function') {
        var r = node.getBoundingClientRect();
        if (r && isFinite(r.left) && isFinite(r.top)) {
          return { left: r.left, top: r.top, width: r.width || 0, height: r.height || 20, right: r.right, bottom: r.bottom };
        }
      }
    } catch (ignored) {}
    return { left: 100, top: 100, width: 0, height: 20, right: 100, bottom: 120 };
  }

  function positionHost(host, rect, above) {
    var vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
    var left = Math.max(8, Math.min(vw - 8, rect.left + (rect.width || 0) / 2));
    if (above && rect.top >= 56) {
      host.style.left = left + 'px';
      host.style.top = Math.max(8, rect.top - 8) + 'px';
      host.style.transform = 'translate(-50%, -100%)';
    } else {
      host.style.left = left + 'px';
      host.style.top = ((rect.bottom || rect.top + 24) + 8) + 'px';
      host.style.transform = 'translate(-50%, 0)';
    }
  }

  function removePopoverHost(entry) {
    if (!entry || !entry.host) return;
    if (entry.host.parentNode) entry.host.parentNode.removeChild(entry.host);
  }

  function closeSelectionPopover() {
    removePopoverHost(state.selectionPopover);
    state.selectionPopover = null;
  }

  function closeEditor() {
    removePopoverHost(state.editor);
    state.editor = null;
  }

  function closeCardPopover() {
    if (state.cardPopover && state.cardPopover.objectUrl) {
      try { URL.revokeObjectURL(state.cardPopover.objectUrl); } catch (ignored) {}
    }
    removePopoverHost(state.cardPopover);
    state.cardPopover = null;
  }

  function closeAllPopovers() {
    closeSelectionPopover();
    closeEditor();
    closeCardPopover();
  }

  function mountPopover(role) {
    document.querySelectorAll('.' + POPOVER_CLASS).forEach(function (node) {
      if (node.getAttribute('data-role') === role) node.remove();
    });
    var host = document.createElement('div');
    host.className = POPOVER_CLASS;
    host.setAttribute('data-role', role);
    host.style.cssText = 'position:fixed;z-index:2147483635;left:0;top:0;pointer-events:auto;';
    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = POPOVER_CSS;
    shadow.appendChild(style);
    return { host: host, shadow: shadow };
  }

  // ── Selection popover ───────────────────────────────────────────────

  function buildSelection() {
    if (!state.adapter || !highlighterEnabled()) return null;
    var selection = null;
    try { selection = window.getSelection ? window.getSelection() : null; } catch (ignored) {}
    if (!selection || !selection.rangeCount || selection.isCollapsed) return null;
    var raw = '';
    try { raw = String(selection.toString() || ''); } catch (ignored) {}
    if (raw.trim().length < 2) return null;
    var range;
    try { range = selection.getRangeAt(0); } catch (ignored) { return null; }
    if (!range || range.collapsed) return null;
    if (nodeExcluded(range.startContainer) || nodeExcluded(range.endContainer)) return null;
    var common = range.commonAncestorContainer;
    if (nodeExcluded(common)) return null;
    var reply = findReplyForSelection(range);
    if (!reply) return null;
    var logical = getLogicalText(reply);
    var offsets = offsetsFromRange(reply, range, logical);
    if (!offsets) return null;
    var start = offsets.start;
    var end = offsets.end;
    var selected = logical.text.slice(start, end);
    var lead = (selected.match(/^\s*/) || [''])[0].length;
    var trail = (selected.match(/\s*$/) || [''])[0].length;
    start += lead;
    end -= trail;
    if (end <= start) return null;
    if (end - start > MAX_QUOTE) end = start + MAX_QUOTE;
    var quote = logical.text.slice(start, end);
    if (quote.length < 2) return null;
    return {
      replyEl: reply,
      start: start,
      end: end,
      quote: quote,
      prefix: logical.text.slice(Math.max(0, start - CONTEXT_LEN), start),
      suffix: logical.text.slice(end, end + CONTEXT_LEN),
      turnHash: turnHashForReply(reply),
      rect: rectFromRange(range),
      urlHash: state.urlHash,
    };
  }

  function handleSelection() {
    if (!state.attached || state.disposed || !highlighterEnabled()) return null;
    if (state.routeActive === false) return null;
    var pending = buildSelection();
    if (!pending) { return null; }
    state.pendingSelection = pending;
    openSelectionPopover(pending);
    return pending;
  }

  function openSelectionPopover(pending) {
    closeSelectionPopover();
    closeCardPopover();
    var view = mountPopover('selection');
    state.selectionPopover = view;
    var bar = el('div', 'cs-hl-bar');
    ['yellow', 'green', 'blue'].forEach(function (color) {
      var btn = el('button', 'cs-hl-color');
      btn.type = 'button';
      btn.setAttribute('data-color', color);
      btn.setAttribute('aria-label', '高亮：' + color);
      btn.title = color === 'yellow' ? '黄色高亮' : color === 'green' ? '绿色高亮' : '蓝色高亮';
      btn.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        createHighlightFromSelection(color, false);
      });
      bar.appendChild(btn);
    });
    bar.appendChild(el('span', 'cs-hl-sep'));
    var noteBtn = el('button', 'cs-hl-btn cs-hl-btn-note', '✎ 批注');
    noteBtn.type = 'button';
    noteBtn.title = '高亮并添加批注';
    noteBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      createHighlightFromSelection('yellow', true);
    });
    var cardBtn = el('button', 'cs-hl-btn cs-hl-btn-card', '🖼 金句卡片');
    cardBtn.type = 'button';
    cardBtn.title = '生成金句卡片';
    cardBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var snapshot = state.pendingSelection;
      closeSelectionPopover();
      if (snapshot) openQuoteCard(snapshot.quote, snapshot.rect);
    });
    var copyBtn = el('button', 'cs-hl-btn cs-hl-btn-copy', '📋 复制');
    copyBtn.type = 'button';
    copyBtn.title = '复制选中片段';
    copyBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var snapshot = state.pendingSelection;
      if (snapshot) copyText(snapshot.quote);
      closeSelectionPopover();
    });
    var basketBtn = el('button', 'cs-hl-btn cs-hl-btn-basket', '🧺 入篮');
    basketBtn.type = 'button';
    basketBtn.title = '收入伴随式知识篮';
    basketBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var snapshot = state.pendingSelection;
      if (snapshot && snapshot.quote && typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
        var metaApi = window.ChatSavorMeta || null;
        var pageMeta = metaApi && typeof metaApi.getPageMeta === 'function' ? metaApi.getPageMeta(null, snapshot.quote) : {};
        var qText = (state.adapter && typeof state.adapter.getQuestionForReply === 'function' && snapshot.replyEl)
          ? (state.adapter.getQuestionForReply(snapshot.replyEl) || '') : '';
        try {
          chrome.runtime.sendMessage({
            type: 'CHATSAVOR_BASKET_ADD',
            item: {
              platform: (pageMeta && pageMeta.platform) || (state.adapter && state.adapter.platform) || location.hostname || 'AI',
              platformId: (state.adapter && state.adapter.platform) || '',
              title: (pageMeta && pageMeta.title) || document.title || '选中片段',
              sourceUrl: location.href,
              question: qText,
              markdown: snapshot.quote,
              captureType: 'selection',
            },
          }, function (resp) {
            if (chrome.runtime && chrome.runtime.lastError) {
              showToast('入篮失败：' + (chrome.runtime.lastError.message || '请刷新页面重试'), true);
              return;
            }
            if (resp && resp.ok) {
              var countPart = typeof resp.totalInBasket === 'number' ? ('（当前 ' + resp.totalInBasket + ' 条）') : '';
              showToast(resp.duplicate ? ('该片段已在知识篮中' + countPart) : ('✓ 已收入知识篮' + countPart), false);
            } else {
              showToast('入篮失败：' + ((resp && resp.error) || '未知错误'), true);
            }
          });
        } catch (err) {
          showToast('入篮失败：' + String(err && err.message || err), true);
        }
      } else {
        showToast('当前环境不支持收入知识篮', true);
      }
      closeSelectionPopover();
    });
    bar.appendChild(noteBtn);
    bar.appendChild(cardBtn);
    bar.appendChild(copyBtn);
    bar.appendChild(basketBtn);
    view.shadow.appendChild(bar);
    (document.body || document.documentElement).appendChild(view.host);
    positionHost(view.host, pending.rect, true);
  }

  function copyText(text) {
    var value = String(text || '');
    if (!value) return Promise.resolve(false);
    try {
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return Promise.resolve(navigator.clipboard.writeText(value)).then(function () { return true; }, function () { return fallbackCopy(value); });
      }
    } catch (ignored) {}
    return Promise.resolve(fallbackCopy(value));
  }

  function fallbackCopy(value) {
    try {
      var area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', 'true');
      area.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      (document.body || document.documentElement).appendChild(area);
      area.select();
      var ok = document.execCommand && document.execCommand('copy');
      area.remove();
      return !!ok;
    } catch (ignored) { return false; }
  }

  // ── Highlight CRUD ──────────────────────────────────────────────────

  function isContextInvalidatedErr(err) {
    if (!err) return false;
    if (err.code === 'EXTENSION_CONTEXT_INVALIDATED') return true;
    var store = storeApi();
    if (store && typeof store.isInvalidatedError === 'function') {
      try { return store.isInvalidatedError(err); } catch (ignored) {}
    }
    return /context invalidated|extension context/i.test(String(err.message || err || ''));
  }

  function applyMarkVisuals(record) {
    if (!record) return;
    var marks = marksFor(record.id);
    marks.forEach(function (mark) {
      mark.setAttribute('data-cs-hl-color', record.color);
      mark.style.backgroundColor = COLORS[record.color] || COLORS.yellow;
      mark.setAttribute('title', noteTooltipText(record.note));
    });
    if (record.note) {
      if (marks.length) appendNoteDot(marks[marks.length - 1], record.id, record.note);
    } else {
      removeNoteDots(record.id);
    }
  }

  function createHighlightFromSelection(color, openNote) {
    var pending = state.pendingSelection;
    if (!pending || !pending.replyEl || !pending.quote) return null;
    var store = storeApi();
    var id = store && typeof store.createId === 'function' ? store.createId() : ('hl_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
    var stamp = Date.now();
    var metaApi = root.ChatSavorMeta || null;
    var meta = null;
    try {
      if (metaApi && typeof metaApi.getPageMeta === 'function') meta = metaApi.getPageMeta(null, pending.quote);
    } catch (ignored) {}
    var record = normalizeRecord({
      id: id,
      urlHash: state.urlHash,
      turnHash: pending.turnHash,
      color: color || 'yellow',
      quote: pending.quote,
      prefix: pending.prefix,
      suffix: pending.suffix,
      note: '',
      sourceUrl: state.url || (typeof location !== 'undefined' ? location.href : ''),
      title: (meta && meta.title) || (typeof document !== 'undefined' ? document.title : '') || '',
      platform: (meta && meta.platform) || (state.adapter && state.adapter.platform) || (typeof location !== 'undefined' ? location.hostname : '') || '',
      createdAt: stamp,
      updatedAt: stamp,
    });
    state.records.push(record);
    state.byId[record.id] = record;
    wrapOffsets(pending.replyEl, pending.start, pending.end, record);
    ensureRestoreObserver();
    if (store && typeof store.add === 'function') {
      try {
        Promise.resolve(store.add(record)).catch(function (err) {
          // Roll back optimistic DOM mutation so the UI never lies about saved data.
          unwrapId(record.id);
          state.records = state.records.filter(function (item) { return item.id !== record.id; });
          delete state.byId[record.id];
          if (!state.records.length) disconnectRestoreObserver();
          if (state.editor && state.editor.id === record.id) closeEditor();
          notifyChanged('remove', record);
          showToast(
            isContextInvalidatedErr(err)
              ? '扩展已重载，请刷新当前页面后再标黄'
              : ('高亮保存失败，已撤销本次标记：' + String((err && err.message) || err || '存储错误')),
            true
          );
        });
      } catch (err) {
        unwrapId(record.id);
        state.records = state.records.filter(function (item) { return item.id !== record.id; });
        delete state.byId[record.id];
        if (!state.records.length) disconnectRestoreObserver();
        notifyChanged('remove', record);
        showToast(
          isContextInvalidatedErr(err)
            ? '扩展已重载，请刷新当前页面后再标黄'
            : '高亮保存失败，已撤销本次标记',
          true
        );
        state.pendingSelection = null;
        closeSelectionPopover();
        return null;
      }
    }
    state.pendingSelection = null;
    closeSelectionPopover();
    notifyChanged('add', record);
    if (openNote) openEditor(record.id, pending.rect);
    return record;
  }

  function updateRecord(id, patch) {
    var record = state.byId[id];
    if (!record) return null;
    var prev = cloneRecord(record);
    var changes = patch && typeof patch === 'object' ? patch : {};
    if (changes.color !== undefined) record.color = COLORS[changes.color] ? changes.color : 'yellow';
    if (changes.note !== undefined) record.note = String(changes.note || '').slice(0, 4000);
    if (changes.quote !== undefined) record.quote = String(changes.quote || '').slice(0, MAX_QUOTE);
    record.updatedAt = Date.now();
    if (changes.color !== undefined || changes.note !== undefined) {
      applyMarkVisuals(record);
    }
    var store = storeApi();
    if (store && typeof store.update === 'function') {
      try {
        Promise.resolve(store.update(id, { color: record.color, note: record.note, quote: record.quote })).then(function (saved) {
          if (!saved && typeof store.add === 'function') return store.add(record);
        }).catch(function (err) {
          if (state.byId[id]) {
            state.byId[id].color = prev.color;
            state.byId[id].note = prev.note;
            state.byId[id].quote = prev.quote;
            state.byId[id].updatedAt = prev.updatedAt;
            applyMarkVisuals(state.byId[id]);
            notifyChanged('update', state.byId[id]);
          }
          showToast(
            isContextInvalidatedErr(err)
              ? '扩展已重载，请刷新当前页面后再修改批注'
              : ('批注保存失败，已恢复原内容：' + String((err && err.message) || err || '存储错误')),
            true
          );
        });
      } catch (err) {
        record.color = prev.color;
        record.note = prev.note;
        record.quote = prev.quote;
        record.updatedAt = prev.updatedAt;
        applyMarkVisuals(record);
        notifyChanged('update', record);
        showToast(
          isContextInvalidatedErr(err)
            ? '扩展已重载，请刷新当前页面后再修改批注'
            : '批注保存失败，已恢复原内容',
          true
        );
      }
    }
    notifyChanged('update', record);
    return record;
  }

  function removeRecord(id) {
    var record = state.byId[id];
    var snapshot = record ? cloneRecord(record) : null;
    unwrapId(id);
    state.records = state.records.filter(function (item) { return item.id !== id; });
    delete state.byId[id];
    if (!state.records.length) disconnectRestoreObserver();
    var store = storeApi();
    if (store && typeof store.remove === 'function') {
      try {
        Promise.resolve(store.remove(id)).catch(function (err) {
          if (snapshot && !state.byId[snapshot.id]) {
            state.records.push(snapshot);
            state.byId[snapshot.id] = snapshot;
            ensureRestoreObserver();
            try { restoreRecords(); } catch (ignored) {}
            notifyChanged('add', snapshot);
          }
          showToast(
            isContextInvalidatedErr(err)
              ? '扩展已重载，请刷新当前页面后再删除高亮'
              : '删除高亮同步失败，已恢复',
            true
          );
        });
      } catch (ignored) {}
    }
    notifyChanged('remove', record || null);
    return !!record;
  }

  // ── Annotation editor popover ───────────────────────────────────────

  function openEditor(id, anchorRect) {
    var record = state.byId[id];
    if (!record) return null;
    closeSelectionPopover();
    closeEditor();
    var view = mountPopover('editor');
    state.editor = { host: view.host, shadow: view.shadow, id: id };
    var panel = el('div', 'cs-hl-editor');
    var head = el('div', 'cs-hl-editor-head');
    head.appendChild(el('span', '', '✎ 高亮与批注'));
    var colorsWrap = el('div', 'cs-hl-editor-colors');
    ['yellow', 'green', 'blue'].forEach(function (color) {
      var dot = el('button', 'cs-hl-editor-color' + (record.color === color ? ' is-active' : ''));
      dot.type = 'button';
      dot.setAttribute('data-color', color);
      dot.setAttribute('aria-label', '切换高亮颜色：' + color);
      dot.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        updateRecord(id, { color: color });
        colorsWrap.querySelectorAll('.cs-hl-editor-color').forEach(function (btn) {
          btn.classList.toggle('is-active', btn.getAttribute('data-color') === color);
        });
      });
      colorsWrap.appendChild(dot);
    });
    head.appendChild(colorsWrap);
    var input = el('textarea', 'cs-hl-note-input');
    input.setAttribute('placeholder', '写一句批注…（Ctrl+Enter 保存 / Esc 取消）');
    input.setAttribute('aria-label', '高亮批注');
    input.spellcheck = false;
    input.value = record.note || '';
    var actions = el('div', 'cs-hl-editor-actions');
    var saveBtn = el('button', 'cs-hl-save', '保存');
    saveBtn.type = 'button';
    var deleteBtn = el('button', 'cs-hl-delete', '删除高亮');
    deleteBtn.type = 'button';
    var cardBtn = el('button', 'cs-hl-card-btn', '金句卡片');
    cardBtn.type = 'button';
    actions.appendChild(saveBtn);
    actions.appendChild(deleteBtn);
    actions.appendChild(cardBtn);
    panel.appendChild(head);
    panel.appendChild(input);
    panel.appendChild(actions);
    view.shadow.appendChild(panel);

    var initialNote = String(record.note || '').trim();
    function save() {
      var value = String(input.value || '').trim();
      updateRecord(id, { note: value });
      closeEditor();
    }
    state.editor.saveIfDirty = function () {
      var value = String(input.value || '').trim();
      if (value !== initialNote && state.byId[id]) {
        updateRecord(id, { note: value });
      }
      closeEditor();
    };
    saveBtn.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); save(); });
    deleteBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      removeRecord(id);
      closeEditor();
    });
    cardBtn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var current = state.byId[id];
      if (current) openQuoteCard(current.quote, rectFromElement(view.host));
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeEditor();
        return;
      }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        event.stopPropagation();
        save();
      }
    });
    (document.body || document.documentElement).appendChild(view.host);
    positionHost(view.host, anchorRect || { left: 120, top: 120, width: 0, height: 20, bottom: 140 }, false);
    try { input.focus(); } catch (ignored) {}
    return view;
  }

  // ── Quote card ──────────────────────────────────────────────────────

  function pageMeta() {
    var d = new Date();
    function p2(n) { return n < 10 ? '0' + n : String(n); }
    return {
      title: 'ChatSavor 金句摘录',
      platform: state.adapter && state.adapter.platform ? state.adapter.platform : 'ChatSavor',
      url: state.url || (typeof location !== 'undefined' ? location.href : ''),
      date: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()),
      datetime: d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()),
    };
  }

  function openQuoteCard(quote, anchorRect) {
    var text = String(quote || '').trim();
    if (!text) return null;
    closeCardPopover();
    var view = mountPopover('card');
    var panel = el('div', 'cs-hl-card');
    panel.appendChild(el('div', '', '金句卡片 · ' + summaryText(text, 32)));
    var actions = el('div', 'cs-hl-card-actions');
    var downloadBtn = el('button', '', '下载 PNG');
    downloadBtn.type = 'button';
    var copyBtn = el('button', '', '复制图片');
    copyBtn.type = 'button';
    var closeBtn = el('button', '', '关闭');
    closeBtn.type = 'button';
    actions.appendChild(downloadBtn);
    actions.appendChild(copyBtn);
    actions.appendChild(closeBtn);
    panel.appendChild(actions);
    view.shadow.appendChild(panel);
    (document.body || document.documentElement).appendChild(view.host);
    positionHost(view.host, anchorRect || { left: 120, top: 120, width: 0, height: 20, bottom: 140 }, false);
    state.cardPopover = { host: view.host, shadow: view.shadow, objectUrl: null, blobs: [] };
    closeBtn.addEventListener('click', function (event) { event.preventDefault(); closeCardPopover(); });

    var cardApi = root.ChatSavorCardImage;
    var lazyLoader = root.ChatSavorLazyLoader;
    if ((!cardApi || typeof cardApi.renderToBlobs !== 'function') && lazyLoader && typeof lazyLoader.ensureLoaded === 'function') {
      var loading = el('div', 'cs-hl-card-loading', '正在按需加载金句卡片模块…');
      panel.appendChild(loading);
      lazyLoader.ensureLoaded('card').then(function (result) {
        if (!result || !result.ok || !root.ChatSavorCardImage) {
          loading.textContent = '金句卡片模块加载失败，请重新连接页面后重试。';
          return;
        }
        closeCardPopover();
        openQuoteCard(text, anchorRect);
      }).catch(function () { loading.textContent = '金句卡片模块加载失败，请重新连接页面后重试。'; });
      return state.cardPopover;
    }
    var md = '> ' + text.split(/\r?\n/).join('\n> ');
    if (!cardApi || typeof cardApi.renderToBlobs !== 'function') {
      panel.appendChild(el('div', '', '金句卡片模块尚未加载。'));
      return state.cardPopover;
    }
    var prefs = (root.ChatSavorCore && typeof root.ChatSavorCore.getPrefs === 'function') ? root.ChatSavorCore.getPrefs() : {};
    var promise;
    try {
      promise = cardApi.renderToBlobs(md, pageMeta(), {
        cardTheme: prefs.cardTheme || 'light',
        layoutPreset: prefs.cardLayout || 'standard',
      });
    } catch (error) { promise = Promise.reject(error); }
    Promise.resolve(promise).then(function (result) {
      if (!state.cardPopover || state.cardPopover.host !== view.host) return;
      var blobs = result && Array.isArray(result.blobs) ? result.blobs : [];
      state.cardPopover.blobs = blobs;
      var blob = blobs[0];
      var url = '';
      if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try { url = URL.createObjectURL(blob); } catch (ignored) { url = ''; }
      }
      state.cardPopover.objectUrl = url || null;
      if (url) {
        var img = document.createElement('img');
        img.setAttribute('alt', '金句卡片预览');
        img.src = url;
        panel.insertBefore(img, actions);
      }
      downloadBtn.addEventListener('click', function (event) {
        event.preventDefault();
        if (!blob) return;
        try {
          var a = document.createElement('a');
          a.href = url || '#';
          a.download = 'chatsavor-quote-card.png';
          (document.body || document.documentElement).appendChild(a);
          a.click();
          a.remove();
        } catch (ignored) {}
      });
      copyBtn.addEventListener('click', function (event) {
        event.preventDefault();
        try {
          if (blob && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
            navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(function () {});
          }
        } catch (ignored) {}
      });
    }).catch(function () {
      if (!state.cardPopover || state.cardPopover.host !== view.host) return;
      panel.appendChild(el('div', '', '当前环境无法渲染 PNG，请稍后重试。'));
    });
    return state.cardPopover;
  }

  // ── Digest assembly ─────────────────────────────────────────────────

  function questionTextFor(entry) {
    var elNode = entry && (entry.questionEl || (entry.item && entry.item.questionEl));
    if (!elNode) return '';
    try {
      if (state.adapter && typeof state.adapter.extractQuestion === 'function') {
        var q = state.adapter.extractQuestion(elNode);
        if (q) return String(q).replace(/\s+/g, ' ').trim();
      }
    } catch (ignored) {}
    return plainText(elNode).replace(/\s+/g, ' ').trim();
  }

  function buildDigestMarkdown(options) {
    options = options || {};
    var adapter = state.adapter;
    if (!adapter) return '';
    var includeQuestions = options.includeQuestions !== false && options.includeQuestion !== false;
    var turns = [];
    var items = qaItems();
    if (items.length) {
      items.forEach(function (item) {
        if (!item || !item.replyEl) return;
        turns.push({ replyEl: item.replyEl, item: item, questionEl: item.questionEl || null });
      });
    } else {
      getReplies().forEach(function (reply) {
        var item = itemForReply(reply) || fallbackItemForReply(reply);
        turns.push({ replyEl: reply, item: item, questionEl: item && item.questionEl ? item.questionEl : null });
      });
    }
    var lines = [];
    var groupsWritten = 0;
    var usedIds = {};
    var fingerprintStore = minimapStoreApi();
    var turnBuckets = turns.map(function () { return []; });
    var unmatched = [];
    var sortedRecords = state.records.slice().sort(function (a, b) {
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return String(a.id).localeCompare(String(b.id));
    });
    turns.forEach(function (entry, turnIndex) {
      var th = entry.item && fingerprintStore && typeof fingerprintStore.turnFingerprint === 'function'
        ? fingerprintStore.turnFingerprint(entry.item)
        : turnHashForReply(entry.replyEl);
      sortedRecords.forEach(function (record) {
        if (usedIds[record.id]) return;
        if (th && record.turnHash === th) {
          usedIds[record.id] = true;
          turnBuckets[turnIndex].push(record);
        }
      });
    });
    // Fallback: if a record's turnHash drifted after DOM update, locate its quote in turns.
    sortedRecords.forEach(function (record) {
      if (usedIds[record.id]) return;
      var placed = false;
      for (var i = 0; i < turns.length; i++) {
        var logical = getLogicalText(turns[i].replyEl);
        if (locateQuote(logical.text, record) !== -1) {
          usedIds[record.id] = true;
          turnBuckets[i].push(record);
          placed = true;
          break;
        }
      }
      if (!placed) {
        usedIds[record.id] = true;
        unmatched.push(record);
      }
    });
    turns.forEach(function (entry, turnIndex) {
      var matched = turnBuckets[turnIndex];
      if (!matched.length) return;
      groupsWritten++;
      if (includeQuestions) {
        var qText = questionTextFor(entry);
        if (qText) {
          lines.push('### Q' + (turnIndex + 1) + ': ' + qText);
          lines.push('');
        }
      }
      matched.forEach(function (record) {
        var quote = String(record.quote || '');
        if (!quote) return;
        lines.push(quote.split(/\r?\n/).map(function (line) { return '> ' + line; }).join('\n'));
        var note = String(record.note || '').trim();
        if (note) lines.push('**批注**：' + note);
        lines.push('');
      });
    });
    if (unmatched.length) {
      groupsWritten++;
      lines.push('### 其他高亮摘录');
      lines.push('');
      unmatched.forEach(function (record) {
        var quote = String(record.quote || '');
        if (!quote) return;
        lines.push(quote.split(/\r?\n/).map(function (line) { return '> ' + line; }).join('\n'));
        var note = String(record.note || '').trim();
        if (note) lines.push('**批注**：' + note);
        lines.push('');
      });
    }
    if (!groupsWritten) return '';
    var markdown = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    var core = coreApi();
    if (markdown && core && typeof core.applyRedaction === 'function') {
      try {
        var redacted = core.applyRedaction(markdown);
        if (redacted && typeof redacted.text === 'string') markdown = redacted.text;
      } catch (ignored) {}
    }
    return markdown;
  }

  function exportAnki(options) {
    options = options || {};
    var records = getRecords();
    if (!records.length) throw new Error('当前对话还没有高亮片段。');
    var loader = root.ChatSavorLazyLoader;
    var ready = root.ChatSavorAnki
      ? Promise.resolve({ ok: true })
      : (loader && typeof loader.ensureLoaded === 'function'
        ? loader.ensureLoaded('anki')
        : Promise.resolve({ ok: false, error: 'LAZY_LOADER_UNAVAILABLE' }));
    return Promise.resolve(ready).then(function (loaded) {
      if (!loaded.ok || !root.ChatSavorAnki) throw new Error('Anki 模块加载失败，请重新连接页面后重试。');
      var core = coreApi();
      var meta = pageMeta();
      var highlights = records.map(function (record) {
        var quote = record.quote || '';
        var note = record.note || '';
        if (core && typeof core.applyRedaction === 'function') {
          quote = core.applyRedaction(quote).text;
          note = core.applyRedaction(note).text;
        }
        return { text: quote, note: note, sourceTitle: meta.title || document.title || '高亮精华', platform: meta.platform || 'AI' };
      });
      var built = root.ChatSavorAnki.buildFromHighlights(highlights, {
        mode: options.mode === 'basic' ? 'basic' : 'cloze',
        basename: options.basename || 'chatsavor-highlights'
      });
      if (!built.count) throw new Error('没有可生成闪卡的高亮内容。');
      var blob = new Blob([built.tsv], { type: 'text/tab-separated-values;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement('a');
      anchor.href = url; anchor.download = built.filename;
      (document.body || document.documentElement).appendChild(anchor);
      anchor.click(); anchor.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      return built;
    });
  }

  function exportDigest(options) {
    var markdown = buildDigestMarkdown(options || {});
    if (!markdown || !markdown.trim()) throw new Error('当前对话还没有高亮片段。');
    var core = coreApi();
    if (core && typeof core.showPreviewModal === 'function') {
      core.showPreviewModal(markdown, { mode: 'digest', highlights: getRecords() });
    } else {
      throw new Error('预览模块尚未加载。');
    }
    return markdown;
  }

  // ── Persistence lifecycle ───────────────────────────────────────────

  function loadRecords() {
    if (state.disposed || !state.attached) return Promise.resolve([]);
    var url = state.url;
    var hash = state.urlHash;
    var token = (state.loadToken = (state.loadToken || 0) + 1);
    var store = storeApi();
    var promise = store && typeof store.listByUrl === 'function'
      ? Promise.resolve(store.listByUrl(hash))
      : Promise.resolve([]);
    return promise.then(function (list) {
      if (state.disposed || state.url !== url) return state.records.slice();
      if (state.loadToken !== token) return state.records.slice();
      var loaded = (Array.isArray(list) ? list : []).map(normalizeRecord).filter(function (record) {
        return !record.urlHash || record.urlHash === hash;
      });
      // Keep highlights created while the async local read was in flight.
      if (state.loadToken !== token || state.records.length) {
        var seen = {};
        loaded.forEach(function (record) { seen[record.id] = true; });
        state.records.forEach(function (record) {
          if (!seen[record.id]) { loaded.push(record); seen[record.id] = true; }
        });
      }
      state.records = loaded;
      rebuildIndex();
      if (state.routeActive !== false && state.adapter) {
        restoreRecords();
        if (state.records.length) ensureRestoreObserver();
      }
      if (state.records.length) notifyChanged('restore', null);
      return state.records.slice();
    }).catch(function () { return state.records.slice(); });
  }

  function hashUrlFor(url) {
    var store = minimapStoreApi();
    return store && typeof store.hashUrl === 'function' ? store.hashUrl(url) : '';
  }

  function bindGlobalListeners() {
    if (state.listenersBound) return;
    state.listenersBound = true;
    document.addEventListener('mouseup', onMouseUp, true);
    document.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('mousedown', onMouseDown, true);
    document.addEventListener('click', onDocumentClick, true);
    document.addEventListener('keydown', onDocumentKeyDown, true);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
  }

  function unbindGlobalListeners() {
    if (!state.listenersBound) return;
    state.listenersBound = false;
    document.removeEventListener('mouseup', onMouseUp, true);
    document.removeEventListener('keyup', onKeyUp, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('click', onDocumentClick, true);
    document.removeEventListener('keydown', onDocumentKeyDown, true);
    window.removeEventListener('popstate', onPopState);
    window.removeEventListener('hashchange', onPopState);
  }

  function eventInOwnUI(event) {
    if (!event) return false;
    var path = null;
    try { if (typeof event.composedPath === 'function') path = event.composedPath(); } catch (ignored) {}
    if (path && path.length) {
      for (var i = 0; i < path.length; i++) {
        var node = path[i];
        if (!node || node.nodeType !== 1 || !node.matches) continue;
        if (node.matches('.' + POPOVER_CLASS)) return true;
      }
      return false;
    }
    var target = event.target;
    var element = target && target.nodeType === 1 ? target : (target && target.parentElement);
    try {
      return !!(element && element.closest && element.closest('.' + POPOVER_CLASS));
    } catch (ignored) { return false; }
  }

  function onMouseUp(event) {
    if (!state.attached || state.disposed || !highlighterEnabled()) return;
    if (eventInOwnUI(event)) return;
    handleSelection();
  }

  function onKeyUp(event) {
    if (!state.attached || state.disposed || !highlighterEnabled()) return;
    if (eventInOwnUI(event)) return;
    var key = event && event.key;
    if (!(event && event.shiftKey) && !/^(Arrow|Left|Right|Up|Down)/.test(String(key || ''))) return;
    if (event && event.key === 'Escape') return;
    handleSelection();
  }

  function onMouseDown(event) {
    if (!state.attached || state.disposed) return;
    if (eventInOwnUI(event)) return;
    var target = event.target;
    var element = target && target.nodeType === 1 ? target : (target && target.parentElement);
    var onMark = false;
    try { onMark = !!(element && element.closest && element.closest('.' + MARK_CLASS + ', .' + NOTE_CLASS)); } catch (ignored) {}
    if (onMark) return;
    closeSelectionPopover();
    if (state.editor) {
      if (typeof state.editor.saveIfDirty === 'function') state.editor.saveIfDirty();
      else closeEditor();
    }
  }

  function onDocumentClick(event) {
    if (!state.attached || state.disposed || !highlighterEnabled()) return;
    if (eventInOwnUI(event)) return;
    var target = event.target;
    var element = target && target.nodeType === 1 ? target : (target && target.parentElement);
    if (!element || !element.closest) return;
    var mark = null;
    try { mark = element.closest('.' + MARK_CLASS + ', .' + NOTE_CLASS); } catch (ignored) {}
    if (!mark) return;
    var id = mark.getAttribute('data-cs-hl-id');
    if (!id || !state.byId[id]) return;
    try { if (event.preventDefault) event.preventDefault(); } catch (ignored) {}
    try { if (event.stopPropagation) event.stopPropagation(); } catch (ignored) {}
    openEditor(id, rectFromElement(mark));
  }

  function onDocumentKeyDown(event) {
    if (!state.attached || state.disposed) return;
    if (event && event.key === 'Escape') {
      closeSelectionPopover();
      closeEditor();
      closeCardPopover();
    }
  }

  function onPopState() {
    if (!state.attached || state.disposed) return;
    var href = typeof location !== 'undefined' ? location.href : state.url;
    if (href !== state.url) moduleApi.onRouteChange(href, true);
  }

  // ── Public lifecycle ────────────────────────────────────────────────

  function attach(adapter) {
    state.disposed = false;
    state.attached = true;
    state.adapter = adapter || null;
    state.routeActive = true;
    state.url = typeof location !== 'undefined' ? location.href : '';
    state.urlHash = hashUrlFor(state.url);
    state.records = [];
    state.byId = {};
    state.pendingSelection = null;
    unwrapId(null);
    closeAllPopovers();
    bindGlobalListeners();
    if (state.adapter) loadRecords();
    return getStatus();
  }

  function dispose() {
    if (state.disposed && !state.attached) {
      unbindGlobalListeners();
      closeAllPopovers();
      unwrapId(null);
      removeStyle();
      return;
    }
    state.disposed = true;
    state.attached = false;
    disconnectRestoreObserver();
    closeToast();
    unbindGlobalListeners();
    closeAllPopovers();
    unwrapId(null);
    removeStyle();
    state.adapter = null;
    state.records = [];
    state.byId = {};
    state.pendingSelection = null;
    state.editor = null;
    state.cardPopover = null;
    state.selectionPopover = null;
    state.url = '';
    state.urlHash = '';
  }

  function onRouteChange(href, active) {
    if (!state.attached || state.disposed) return;
    if (active === false) {
      state.routeActive = false;
      disconnectRestoreObserver();
      closeAllPopovers();
      unwrapId(null);
      state.pendingSelection = null;
      return;
    }
    var nextHref = typeof href === 'string' && href ? href : (typeof location !== 'undefined' ? location.href : state.url);
    var wasActive = state.routeActive !== false;
    if (nextHref !== state.url) {
      disconnectRestoreObserver();
      closeAllPopovers();
      unwrapId(null);
      state.records = [];
      state.byId = {};
      state.pendingSelection = null;
      state.url = nextHref;
      state.urlHash = hashUrlFor(nextHref);
      state.routeActive = true;
      loadRecords();
      return;
    }
    state.routeActive = true;
    if (!wasActive) {
      restoreRecords();
      if (state.records.length) {
        ensureRestoreObserver();
        notifyChanged('restore', null);
      }
    }
  }

  function refresh() {
    if (!state.attached || state.disposed) return 0;
    if (state.routeActive === false) return 0;
    var restored = restoreRecords();
    notifyChanged('refresh', null);
    return restored;
  }

  function getSummary() {
    return {
      url: state.url,
      urlHash: state.urlHash,
      count: state.records.length,
      countsByTurn: countsByTurn(),
      records: state.records.map(cloneRecord),
    };
  }

  function getRecords() {
    return state.records.map(cloneRecord);
  }

  function getStatus() {
    return {
      attached: state.attached,
      enabled: highlighterEnabled(),
      urlHash: state.urlHash,
      highlighterCount: state.records.length,
      countsByTurn: countsByTurn(),
      popoverOpen: !!state.selectionPopover,
      editorOpen: !!state.editor,
    };
  }

  var moduleApi = {
    attach: attach,
    dispose: dispose,
    onRouteChange: onRouteChange,
    refresh: refresh,
    reload: loadRecords,
    restore: restoreRecords,
    handleSelection: handleSelection,
    buildDigestMarkdown: buildDigestMarkdown,
    exportDigest: exportDigest,
    exportAnki: exportAnki,
    getSummary: getSummary,
    getRecords: getRecords,
    getState: getStatus,
    status: getStatus,
    update: updateRecord,
    remove: removeRecord,
    openEditor: openEditor,
    createHighlightFromSelection: createHighlightFromSelection,
    openQuoteCard: openQuoteCard,
    closePopovers: closeAllPopovers,
    _internals: {
      getLogicalText: getLogicalText,
      locateQuote: locateQuote,
    },
  };

  if (root) root.ChatSavorHighlighter = moduleApi;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorHighlighter = moduleApi;
})();
