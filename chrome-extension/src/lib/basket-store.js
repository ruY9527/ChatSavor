/**
 * ChatSavor Knowledge Basket Store
 * ------------------------------------------------------------------
 * Cross-tab persistent store for Chrome Side Panel companion basket
 * and multi-model horizontal comparison.
 *
 * Syncs via chrome.storage.local (`chatsavor_baskets_v1`) so content scripts,
 * background service worker, popup, and side panel share one reactive source
 * of truth. Falls back to in-memory state when chrome.storage is unavailable.
 *
 * Zero-build IIFE, compatible with both window and Service Worker globalThis.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'chatsavor_baskets_v1';
  var DEFAULT_BASKET_ID = 'basket_default';
  var LIMITS = {
    maxBaskets: 20,
    maxItemsPerBasket: 30,
    maxTotalItems: 150,
    maxMarkdownChars: 100000,
    maxNoteChars: 4000,
    maxTitleChars: 200,
    maxPromptChars: 8000,
  };
  var VERDICT_TAGS = ['best', 'accurate', 'creative', 'concise', 'hallucination'];
  var VALID_MODES = { compare: true, collection: true };
  var VALID_CAPTURE_TYPES = { reply: true, selection: true, highlight: true, conversation: true, 'daily-review': true };

  var memoryState = null;
  var localListeners = [];
  var opQueue = Promise.resolve();

  function enqueue(task) {
    var run = opQueue.then(task, task);
    opQueue = run.catch(function () {});
    return run;
  }

  function now() {
    return Date.now();
  }

  function randomId(prefix) {
    return prefix + '_' + now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function clampString(val, maxLen) {
    var s = typeof val === 'string' ? val : (val == null ? '' : String(val));
    if (maxLen && s.length > maxLen) return s.slice(0, maxLen);
    return s;
  }

  function contentHash(text) {
    var str = String(text || '').replace(/\r\n/g, '\n').trim();
    var hash = 2166136261;
    for (var i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
    }
    return 'h_' + hash.toString(36) + '_' + str.length;
  }

  function dedupKey(sourceUrl, markdown) {
    var urlPart = String(sourceUrl || '').split('#')[0].trim().toLowerCase();
    return urlPart + '::' + contentHash(markdown);
  }

  /**
   * Compute structural metrics from Markdown without being fooled by fenced code blocks.
   */
  function computeMetrics(markdown, citations) {
    var text = String(markdown || '').replace(/\r\n/g, '\n');
    var trimmed = text.trim();
    var lines = text.split('\n');

    var inFence = false;
    var fenceChar = '';
    var fenceLen = 0;
    var codeBlocks = 0;
    var codeLangs = [];
    var codeLangSeen = Object.create(null);
    var headings = 0;
    var tables = 0;
    var outsideLines = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var fenceMatch = /^\s*(`{3,}|~{3,})(.*)$/.exec(line);
      if (fenceMatch) {
        var marker = fenceMatch[1];
        var rest = (fenceMatch[2] || '').trim();
        if (!inFence) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
          codeBlocks++;
          var lang = rest.split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9_+#.-]/g, '');
          if (lang && !codeLangSeen[lang]) {
            codeLangSeen[lang] = true;
            codeLangs.push(lang);
          }
          continue;
        } else if (marker[0] === fenceChar && marker.length >= fenceLen && !rest) {
          inFence = false;
          fenceChar = '';
          fenceLen = 0;
          continue;
        }
      }
      if (inFence) continue;
      outsideLines.push(line);
      if (/^\s*#{1,6}\s+\S/.test(line)) headings++;
    }

    // Count GFM tables outside fences (header line with | followed by separator row).
    for (var j = 0; j < outsideLines.length - 1; j++) {
      var cur = outsideLines[j].trim();
      var nxt = outsideLines[j + 1].trim();
      if (cur.indexOf('|') !== -1 && /^\|?[\s:-]+\|[\s|:-]*$/.test(nxt) && /-/.test(nxt)) {
        tables++;
        // Advance past table body rows
        j += 1;
        while (j + 1 < outsideLines.length && outsideLines[j + 1].trim().indexOf('|') !== -1) {
          j++;
        }
      }
    }

    var outsideText = outsideLines.join('\n');
    // Strip inline code spans before counting formulas and links.
    var noInlineCode = outsideText.replace(/`[^`\n]+`/g, ' ');

    // Count formulas: block $$...$$, \[...\], inline \(...\), and inline $...$ (avoiding $100 currency).
    var formulas = 0;
    var afterBlockMath = noInlineCode
      .replace(/\$\$[\s\S]+?\$\$/g, function () { formulas++; return ' '; })
      .replace(/\\\[[\s\S]+?\\\]/g, function () { formulas++; return ' '; })
      .replace(/\\\([^\n]+?\\\)/g, function () { formulas++; return ' '; });
    afterBlockMath.replace(/(^|[^\\$])\$([^\s$][^$\n]*?[^\s$\\]|[^\s$\\])\$(?!\d)/g, function (m) {
      // Reject pure currency-like matches such as "$100"
      if (/^\$[\d,.]+\$$/.test(m.trim())) return m;
      formulas++;
      return ' ';
    });

    // Count citations: prefer explicit citations array, else unique http(s) markdown links.
    var citationCount = 0;
    if (Array.isArray(citations) && citations.length > 0) {
      citationCount = citations.length;
    } else {
      var linkSet = Object.create(null);
      noInlineCode.replace(/\[[^\]]+\]\((https?:\/\/[^\s)]+)\)/g, function (_, url) {
        if (!linkSet[url]) {
          linkSet[url] = true;
          citationCount++;
        }
        return '';
      });
    }

    // Paragraphs outside code fences.
    var paragraphs = outsideText
      .split(/\n{2,}/)
      .map(function (b) { return b.trim(); })
      .filter(Boolean).length;

    // Words: CJK chars + Latin words
    var cjkMatches = trimmed.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g);
    var latinMatches = trimmed.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_]+/g);
    var words = (cjkMatches ? cjkMatches.length : 0) + (latinMatches ? latinMatches.length : 0);

    return {
      chars: trimmed.length,
      words: words,
      paragraphs: paragraphs,
      codeBlocks: codeBlocks,
      codeLanguages: codeLangs,
      formulas: formulas,
      tables: tables,
      headings: headings,
      citations: citationCount,
    };
  }

  function defaultBasket(name) {
    var ts = now();
    return {
      id: DEFAULT_BASKET_ID,
      name: clampString(name || '默认知识篮', 60) || '默认知识篮',
      topicPrompt: '',
      overallConclusion: '',
      mode: 'compare',
      createdAt: ts,
      updatedAt: ts,
      items: [],
    };
  }

  function normalizeItem(raw, basketId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawMd = clampString(src.markdown || '', LIMITS.maxMarkdownChars);
    var citations = Array.isArray(src.citations) ? src.citations.slice(0, 100) : [];
    var rating = parseInt(src.rating, 10);
    if (!isFinite(rating) || rating < 0) rating = 0;
    if (rating > 5) rating = 5;
    var verdictTag = VERDICT_TAGS.indexOf(src.verdictTag) !== -1 ? src.verdictTag : '';
    var captureType = VALID_CAPTURE_TYPES[src.captureType] ? src.captureType : 'reply';
    var capturedAt = typeof src.capturedAt === 'number' && isFinite(src.capturedAt) ? src.capturedAt : now();
    return {
      id: typeof src.id === 'string' && src.id ? src.id : randomId('bi'),
      basketId: basketId || src.basketId || DEFAULT_BASKET_ID,
      platform: clampString(src.platform || 'AI', 60) || 'AI',
      platformId: clampString(src.platformId || '', 40),
      modelHint: clampString(src.modelHint || '', 80),
      sourceUrl: clampString(src.sourceUrl || '', 1000),
      tabId: typeof src.tabId === 'number' ? src.tabId : null,
      title: clampString(src.title || '', LIMITS.maxTitleChars) || '未命名回答',
      sectionTitle: clampString(src.sectionTitle || '', LIMITS.maxTitleChars),
      question: clampString(src.question || '', LIMITS.maxPromptChars),
      markdown: rawMd,
      thinking: clampString(src.thinking || '', LIMITS.maxMarkdownChars),
      citations: citations,
      metrics: src.metrics && typeof src.metrics === 'object' && typeof src.metrics.chars === 'number'
        ? src.metrics
        : computeMetrics(rawMd, citations),
      rating: rating,
      verdictTag: verdictTag,
      note: clampString(src.note || '', LIMITS.maxNoteChars),
      captureType: captureType,
      dedupKey: typeof src.dedupKey === 'string' && src.dedupKey ? src.dedupKey : dedupKey(src.sourceUrl, rawMd),
      capturedAt: capturedAt,
    };
  }

  function normalizeBasket(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var id = typeof src.id === 'string' && src.id ? src.id : randomId('basket');
    var ts = now();
    var items = Array.isArray(src.items)
      ? src.items.slice(0, LIMITS.maxItemsPerBasket).map(function (it) { return normalizeItem(it, id); })
      : [];
    return {
      id: id,
      name: clampString(src.name || '未命名篮子', 60) || '未命名篮子',
      topicPrompt: clampString(src.topicPrompt || '', LIMITS.maxPromptChars),
      overallConclusion: clampString(src.overallConclusion || '', LIMITS.maxNoteChars),
      mode: VALID_MODES[src.mode] ? src.mode : 'compare',
      createdAt: typeof src.createdAt === 'number' && isFinite(src.createdAt) ? src.createdAt : ts,
      updatedAt: typeof src.updatedAt === 'number' && isFinite(src.updatedAt) ? src.updatedAt : ts,
      items: items,
    };
  }

  function normalizeState(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var baskets = Array.isArray(src.baskets) && src.baskets.length
      ? src.baskets.slice(0, LIMITS.maxBaskets).map(normalizeBasket)
      : [defaultBasket()];
    var activeId = typeof src.activeBasketId === 'string' && baskets.some(function (b) { return b.id === src.activeBasketId; })
      ? src.activeBasketId
      : baskets[0].id;
    return {
      version: 1,
      activeBasketId: activeId,
      baskets: baskets,
    };
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  function storageLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.local) {
        return chrome.storage.local;
      }
    } catch (ignored) {}
    return null;
  }

  function emitLocal(state) {
    var snap = cloneState(state);
    localListeners.slice().forEach(function (fn) {
      try { fn(snap); } catch (ignored) {}
    });
  }

  function loadState() {
    var local = storageLocal();
    if (!local) {
      if (!memoryState) memoryState = normalizeState(null);
      return Promise.resolve(cloneState(memoryState));
    }
    return new Promise(function (resolve) {
      try {
        local.get(STORAGE_KEY, function (res) {
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
            resolve(normalizeState(memoryState));
            return;
          }
          var raw = res ? res[STORAGE_KEY] : null;
          if (typeof raw === 'string') {
            try { raw = JSON.parse(raw); } catch (ignored) { raw = null; }
          }
          var normalized = normalizeState(raw);
          memoryState = normalized;
          resolve(cloneState(normalized));
        });
      } catch (ignored) {
        resolve(normalizeState(memoryState));
      }
    });
  }

  function saveState(state) {
    var normalized = normalizeState(state);
    memoryState = normalized;
    var local = storageLocal();
    if (!local) {
      emitLocal(normalized);
      return Promise.resolve({ ok: true, state: cloneState(normalized) });
    }
    return new Promise(function (resolve) {
      try {
        var payload = {};
        payload[STORAGE_KEY] = normalized;
        local.set(payload, function () {
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message || 'storage quota exceeded' });
            return;
          }
          emitLocal(normalized);
          resolve({ ok: true, state: cloneState(normalized) });
        });
      } catch (err) {
        resolve({ ok: false, error: String(err && err.message || err) });
      }
    });
  }

  function totalItemCount(state) {
    return state.baskets.reduce(function (sum, b) { return sum + (b.items ? b.items.length : 0); }, 0);
  }

  function findBasket(state, basketId) {
    var id = basketId || state.activeBasketId;
    for (var i = 0; i < state.baskets.length; i++) {
      if (state.baskets[i].id === id) return state.baskets[i];
    }
    return state.baskets[0] || null;
  }

  function getActiveBasket() {
    return loadState().then(function (state) {
      return findBasket(state, state.activeBasketId);
    });
  }

  function createBasket(name, options) {
    var opts = options || {};
    return enqueue(function () {
    return loadState().then(function (state) {
      if (state.baskets.length >= LIMITS.maxBaskets) {
        return { ok: false, error: '知识篮数量已达上限（' + LIMITS.maxBaskets + ' 个），请先清理旧篮子。' };
      }
      var ts = now();
      var basket = {
        id: randomId('basket'),
        name: clampString(String(name || '').trim() || ('知识篮 ' + (state.baskets.length + 1)), 60),
        topicPrompt: clampString(opts.topicPrompt || '', LIMITS.maxPromptChars),
        overallConclusion: '',
        mode: VALID_MODES[opts.mode] ? opts.mode : 'compare',
        createdAt: ts,
        updatedAt: ts,
        items: [],
      };
      state.baskets.unshift(basket);
      state.activeBasketId = basket.id;
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function setActiveBasket(basketId) {
    return enqueue(function () {
    return loadState().then(function (state) {
      var target = findBasket(state, basketId);
      if (!target) return { ok: false, error: '未找到目标知识篮。' };
      state.activeBasketId = target.id;
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, target.id), state: res.state };
      });
    });
    });
  }

  function renameBasket(basketId, name) {
    var trimmed = clampString(String(name || '').trim(), 60);
    if (!trimmed) return Promise.resolve({ ok: false, error: '篮子名称不能为空。' });
    return updateBasketMeta(basketId, { name: trimmed });
  }

  function updateBasketMeta(basketId, patch) {
    var p = patch && typeof patch === 'object' ? patch : {};
    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };
      if (typeof p.name === 'string' && p.name.trim()) basket.name = clampString(p.name.trim(), 60);
      if (typeof p.topicPrompt === 'string') basket.topicPrompt = clampString(p.topicPrompt, LIMITS.maxPromptChars);
      if (typeof p.overallConclusion === 'string') basket.overallConclusion = clampString(p.overallConclusion, LIMITS.maxNoteChars);
      if (VALID_MODES[p.mode]) basket.mode = p.mode;
      basket.updatedAt = now();
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function deleteBasket(basketId) {
    return enqueue(function () {
    return loadState().then(function (state) {
      var idx = -1;
      for (var i = 0; i < state.baskets.length; i++) {
        if (state.baskets[i].id === basketId) { idx = i; break; }
      }
      if (idx === -1) return { ok: false, error: '未找到目标知识篮。' };
      state.baskets.splice(idx, 1);
      if (!state.baskets.length) {
        state.baskets.push(defaultBasket());
      }
      if (!state.baskets.some(function (b) { return b.id === state.activeBasketId; })) {
        state.activeBasketId = state.baskets[0].id;
      }
      return saveState(state);
    });
    });
  }

  function clearBasket(basketId) {
    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };
      basket.items = [];
      basket.updatedAt = now();
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function addItem(rawItem, basketId) {
    var src = rawItem && typeof rawItem === 'object' ? rawItem : {};
    var rawMd = typeof src.markdown === 'string' ? src.markdown.trim() : '';
    if (!rawMd) return Promise.resolve({ ok: false, error: '待收入内容为空。' });
    var truncated = rawMd.length > LIMITS.maxMarkdownChars;

    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };

      var key = dedupKey(src.sourceUrl, truncated ? rawMd.slice(0, LIMITS.maxMarkdownChars) : rawMd);
      for (var i = 0; i < basket.items.length; i++) {
        if (basket.items[i].dedupKey === key) {
          return {
            ok: true,
            duplicate: true,
            item: basket.items[i],
            basket: basket,
            totalInBasket: basket.items.length,
            state: state,
          };
        }
      }

      if (basket.items.length >= LIMITS.maxItemsPerBasket) {
        return { ok: false, error: '当前知识篮条目已达上限（' + LIMITS.maxItemsPerBasket + ' 条），请新建或清理篮子。' };
      }
      if (totalItemCount(state) >= LIMITS.maxTotalItems) {
        return { ok: false, error: '知识篮总条目已达上限（' + LIMITS.maxTotalItems + ' 条），请先清理旧内容。' };
      }

      var item = normalizeItem(Object.assign({}, src, {
        markdown: truncated ? rawMd.slice(0, LIMITS.maxMarkdownChars) : rawMd,
        dedupKey: key,
      }), basket.id);

      basket.items.push(item);
      if (!basket.topicPrompt && item.question) {
        basket.topicPrompt = clampString(item.question, LIMITS.maxPromptChars);
      }
      basket.updatedAt = now();

      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        var savedBasket = findBasket(res.state, basket.id);
        return {
          ok: true,
          duplicate: false,
          truncated: truncated,
          item: item,
          basket: savedBasket,
          totalInBasket: savedBasket ? savedBasket.items.length : 0,
          state: res.state,
        };
      });
    });
    });
  }

  function updateItem(basketId, itemId, patch) {
    var p = patch && typeof patch === 'object' ? patch : {};
    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };
      var target = null;
      for (var i = 0; i < basket.items.length; i++) {
        if (basket.items[i].id === itemId) { target = basket.items[i]; break; }
      }
      if (!target) return { ok: false, error: '未找到目标条目。' };

      if (p.rating !== undefined) {
        var r = parseInt(p.rating, 10);
        if (!isFinite(r) || r < 0) r = 0;
        if (r > 5) r = 5;
        target.rating = r;
      }
      if (p.verdictTag !== undefined) {
        target.verdictTag = VERDICT_TAGS.indexOf(p.verdictTag) !== -1 ? p.verdictTag : '';
      }
      if (typeof p.note === 'string') target.note = clampString(p.note, LIMITS.maxNoteChars);
      if (typeof p.sectionTitle === 'string') target.sectionTitle = clampString(p.sectionTitle, LIMITS.maxTitleChars);
      if (typeof p.modelHint === 'string') target.modelHint = clampString(p.modelHint, 80);
      if (typeof p.platform === 'string' && p.platform.trim()) target.platform = clampString(p.platform.trim(), 60);
      basket.updatedAt = now();

      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, item: target, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function removeItem(basketId, itemId) {
    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };
      var before = basket.items.length;
      basket.items = basket.items.filter(function (it) { return it.id !== itemId; });
      if (basket.items.length === before) return { ok: false, error: '未找到目标条目。' };
      basket.updatedAt = now();
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function moveItem(basketId, itemId, directionOrIndex) {
    return enqueue(function () {
    return loadState().then(function (state) {
      var basket = findBasket(state, basketId);
      if (!basket) return { ok: false, error: '未找到目标知识篮。' };
      var from = -1;
      for (var i = 0; i < basket.items.length; i++) {
        if (basket.items[i].id === itemId) { from = i; break; }
      }
      if (from === -1) return { ok: false, error: '未找到目标条目。' };
      var to = from;
      if (directionOrIndex === 'up') to = Math.max(0, from - 1);
      else if (directionOrIndex === 'down') to = Math.min(basket.items.length - 1, from + 1);
      else if (typeof directionOrIndex === 'number' && isFinite(directionOrIndex)) {
        to = Math.max(0, Math.min(basket.items.length - 1, Math.floor(directionOrIndex)));
      }
      if (to === from) return { ok: true, basket: basket, state: state };
      var moved = basket.items.splice(from, 1)[0];
      basket.items.splice(to, 0, moved);
      basket.updatedAt = now();
      return saveState(state).then(function (res) {
        if (!res.ok) return res;
        return { ok: true, basket: findBasket(res.state, basket.id), state: res.state };
      });
    });
    });
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return function () {};
    localListeners.push(listener);
    var chromeListener = null;
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
        chromeListener = function (changes, area) {
          if (area !== 'local' || !changes || !changes[STORAGE_KEY]) return;
          var rawNext = changes[STORAGE_KEY].newValue;
          if (typeof rawNext === 'string') {
            try { rawNext = JSON.parse(rawNext); } catch (ignored) { rawNext = null; }
          }
          var next = normalizeState(rawNext);
          memoryState = next;
          try { listener(cloneState(next)); } catch (ignored) {}
        };
        chrome.storage.onChanged.addListener(chromeListener);
      }
    } catch (ignored) {}
    return function unsubscribe() {
      var idx = localListeners.indexOf(listener);
      if (idx !== -1) localListeners.splice(idx, 1);
      if (chromeListener) {
        try { chrome.storage.onChanged.removeListener(chromeListener); } catch (ignored) {}
      }
    };
  }

  function _resetMemoryForTests() {
    memoryState = null;
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    DEFAULT_BASKET_ID: DEFAULT_BASKET_ID,
    LIMITS: LIMITS,
    VERDICT_TAGS: VERDICT_TAGS,
    computeMetrics: computeMetrics,
    contentHash: contentHash,
    dedupKey: dedupKey,
    loadState: loadState,
    saveState: saveState,
    getActiveBasket: getActiveBasket,
    createBasket: createBasket,
    setActiveBasket: setActiveBasket,
    renameBasket: renameBasket,
    updateBasketMeta: updateBasketMeta,
    deleteBasket: deleteBasket,
    clearBasket: clearBasket,
    addItem: addItem,
    updateItem: updateItem,
    removeItem: removeItem,
    moveItem: moveItem,
    subscribe: subscribe,
    _resetMemoryForTests: _resetMemoryForTests,
  };

  root.ChatSavorBasketStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
