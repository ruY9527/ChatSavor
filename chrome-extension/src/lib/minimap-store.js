// ChatSavor — lightweight conversation state store for the in-page Chat Minimap.
// Persists ONLY url hash -> { starred: [turnHash], dockTop, pinned } (zero conversation prose).
// Exposed as window.ChatSavorMinimapStore.
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  var STORAGE_KEY = 'minimapState';
  var LOCAL_KEY = 'chatsavor_' + STORAGE_KEY;
  var MAX_ENTRIES = 200;

  function normalizeUrl(url) {
    try {
      var u = new URL(String(url || (typeof location !== 'undefined' ? location.href : '')));
      return u.origin + u.pathname.replace(/\/+$/, '');
    } catch (ignored) {
      return String(url || '').split(/[?#]/)[0].replace(/\/+$/, '');
    }
  }

  // Stable DJB2 hash rendered as short hex; irreversible and safe to persist.
  function hashText(text) {
    var s = String(text || '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(16);
  }

  function hashUrl(url) {
    return hashText(normalizeUrl(url));
  }

  function fingerprint(text) {
    var normalized = String(text || '').replace(/\s+/g, ' ').trim();
    return hashText(normalized);
  }

  function turnFingerprint(item) {
    if (typeof item === 'string') return item;
    var source = item || {};
    var question = source.questionPreview || '';
    var answer = source.answerPreview || '';
    var length = source.charCount || 0;
    return 't:' + fingerprint(question + '|' + answer) + ':' + length;
  }

  function normalizeConversation(value) {
    var conv = value && typeof value === 'object' ? value : {};
    var starred = [];
    var seen = {};
    if (Array.isArray(conv.starred)) {
      conv.starred.forEach(function (hash) {
        var key = typeof hash === 'string' ? hash : '';
        if (!key || seen[key]) return;
        seen[key] = true;
        starred.push(key);
      });
    }
    var dockTop = (typeof conv.dockTop === 'number' && isFinite(conv.dockTop)) ? Math.round(conv.dockTop) : null;
    return {
      starred: starred,
      dockTop: dockTop,
      pinned: conv.pinned === true,
      updatedAt: typeof conv.updatedAt === 'number' && isFinite(conv.updatedAt) ? conv.updatedAt : 0,
    };
  }

  function normalizeMap(value) {
    var map = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    var clean = {};
    Object.keys(map).forEach(function (key) {
      if (!key || typeof key !== 'string') return;
      if (Array.isArray(map[key])) {
        // Legacy shape from early drafts: key -> starred array.
        clean[key] = normalizeConversation({ starred: map[key], updatedAt: 0 });
        return;
      }
      clean[key] = normalizeConversation(map[key]);
    });
    return clean;
  }

  function prune(map) {
    var keys = Object.keys(map || {});
    if (keys.length <= MAX_ENTRIES) return map;
    keys.sort(function (a, b) { return ((map[b] && map[b].updatedAt) || 0) - ((map[a] && map[a].updatedAt) || 0); });
    var trimmed = {};
    keys.slice(0, MAX_ENTRIES).forEach(function (key) { trimmed[key] = map[key]; });
    return trimmed;
  }

  function readLocal() {
    try {
      var raw = root.localStorage && root.localStorage.getItem(LOCAL_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (ignored) { return {}; }
  }

  function writeLocal(map) {
    try { if (root.localStorage) root.localStorage.setItem(LOCAL_KEY, JSON.stringify(map)); } catch (ignored) {}
  }

  function loadAll(cb) {
    try {
      var chromeApi = typeof chrome !== 'undefined' ? chrome : null;
      if (chromeApi && chromeApi.storage && chromeApi.storage.local && chromeApi.storage.local.get) {
        chromeApi.storage.local.get(STORAGE_KEY, function (res) {
          if (chromeApi.runtime && chromeApi.runtime.lastError) {
            cb(normalizeMap(readLocal()));
            return;
          }
          var raw = res && res[STORAGE_KEY];
          var parsed = null;
          try { parsed = typeof raw === 'string' ? JSON.parse(raw || '{}') : raw; } catch (ignored) {}
          if (!parsed) parsed = readLocal();
          cb(normalizeMap(parsed));
        });
        return;
      }
    } catch (ignored) {}
    cb(normalizeMap(readLocal()));
  }

  function saveAll(map, cb) {
    var trimmed = prune(normalizeMap(map));
    var serialized = JSON.stringify(trimmed);
    writeLocal(trimmed);
    try {
      var chromeApi = typeof chrome !== 'undefined' ? chrome : null;
      if (chromeApi && chromeApi.storage && chromeApi.storage.local && chromeApi.storage.local.set) {
        var payload = {};
        payload[STORAGE_KEY] = serialized;
        chromeApi.storage.local.set(payload, function () {
          if (cb) cb(trimmed);
        });
        return;
      }
    } catch (ignored) {}
    if (cb) cb(trimmed);
  }

  function getConversation(url, cb) {
    var key = hashUrl(url);
    loadAll(function (map) {
      var conv = map[key] ? normalizeConversation(map[key]) : normalizeConversation(null);
      if (cb) cb(conv);
    });
  }

  function updateConversation(url, mutator, cb) {
    var key = hashUrl(url);
    loadAll(function (map) {
      var conv = normalizeConversation(map[key]);
      if (typeof mutator === 'function') mutator(conv);
      conv.updatedAt = Date.now();
      map[key] = normalizeConversation(conv);
      saveAll(map, function (trimmed) {
        var saved = trimmed && trimmed[key] ? normalizeConversation(trimmed[key]) : conv;
        if (cb) cb(saved, trimmed);
      });
    });
  }

  function setStarred(url, starred, cb) {
    return updateConversation(url, function (conv) {
      conv.starred = Array.isArray(starred) ? starred.slice() : [];
    }, cb);
  }

  function toggleStar(url, turnHash, cb) {
    var hash = String(turnHash || '');
    if (!hash) { getConversation(url, cb); return; }
    var key = hashUrl(url);
    loadAll(function (map) {
      var conv = normalizeConversation(map[key]);
      var idx = conv.starred.indexOf(hash);
      if (idx === -1) conv.starred.push(hash); else conv.starred.splice(idx, 1);
      conv.updatedAt = Date.now();
      map[key] = conv;
      saveAll(map, function (trimmed) {
        var saved = trimmed && trimmed[key] ? normalizeConversation(trimmed[key]) : conv;
        if (cb) cb(saved, trimmed);
      });
    });
  }

  function setDockTop(url, top, cb) {
    return updateConversation(url, function (conv) {
      conv.dockTop = (typeof top === 'number' && isFinite(top)) ? Math.round(top) : null;
    }, cb);
  }

  function setPinned(url, pinned, cb) {
    return updateConversation(url, function (conv) { conv.pinned = pinned === true; }, cb);
  }

  function clearConversation(url, cb) {
    var key = hashUrl(url);
    loadAll(function (map) {
      delete map[key];
      saveAll(map, cb);
    });
  }

  function clearAll(cb) {
    saveAll({}, cb);
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    MAX_ENTRIES: MAX_ENTRIES,
    normalizeUrl: normalizeUrl,
    hashUrl: hashUrl,
    fingerprint: fingerprint,
    turnFingerprint: turnFingerprint,
    loadAll: loadAll,
    saveAll: saveAll,
    getConversation: getConversation,
    setStarred: setStarred,
    toggleStar: toggleStar,
    setDockTop: setDockTop,
    setPinned: setPinned,
    clearConversation: clearConversation,
    clearAll: clearAll,
  };

  if (root) root.ChatSavorMinimapStore = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorMinimapStore = api;
})();
