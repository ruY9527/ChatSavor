// ChatSavor — Incremental Export Tracker for long conversations (offline, privacy-safe).
// Stores ONLY normalized URL key + item count + DJB2 hash (never conversation prose).
// Exposed as window.ChatSavorIncremental.
(function() {
  'use strict';

  var STORAGE_KEY = 'exportCursors';
  var MAX_CURSORS = 200;

  function normalizeConversationKey(url) {
    try {
      var u = new URL(String(url || (typeof location !== 'undefined' ? location.href : '')));
      return u.origin + u.pathname.replace(/\/+$/, '');
    } catch (ignored) {
      return String(url || '').split(/[?#]/)[0];
    }
  }

  function fingerprint(text) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(16);
  }

  function itemSignature(item) {
    if (!item) return '';
    return fingerprint((item.questionPreview || '') + '|' + (item.answerPreview || '') + '|' + (item.answerLength || 0));
  }

  function loadAll(cb) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
        chrome.storage.local.get(STORAGE_KEY, function(res) {
          var map = {};
          try { map = JSON.parse(res && res[STORAGE_KEY] || '{}') || {}; } catch (ignored) {}
          cb(map);
        });
        return;
      }
    } catch (ignored) {}
    try {
      var raw = localStorage.getItem('chatsavor_' + STORAGE_KEY);
      cb(raw ? JSON.parse(raw) : {});
    } catch (ignored) { cb({}); }
  }

  function saveAll(map, cb) {
    var keys = Object.keys(map || {});
    if (keys.length > MAX_CURSORS) {
      keys.sort(function(a, b) { return ((map[b] && map[b].updatedAt) || 0) - ((map[a] && map[a].updatedAt) || 0); });
      var trimmed = {};
      keys.slice(0, MAX_CURSORS).forEach(function(k) { trimmed[k] = map[k]; });
      map = trimmed;
    }
    var serialized = JSON.stringify(map);
    try { localStorage.setItem('chatsavor_' + STORAGE_KEY, serialized); } catch (ignored) {}
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.set) {
        var payload = {};
        payload[STORAGE_KEY] = serialized;
        chrome.storage.local.set(payload, function() { if (cb) cb(); });
        return;
      }
    } catch (ignored) {}
    if (cb) cb();
  }

  function getCursor(url, cb) {
    var key = normalizeConversationKey(url);
    loadAll(function(map) { cb(map[key] || null); });
  }

  function saveCursor(url, items, cb) {
    var list = Array.isArray(items) ? items : [];
    if (!list.length) { if (cb) cb(); return; }
    var key = normalizeConversationKey(url);
    var last = list[list.length - 1];
    loadAll(function(map) {
      map[key] = {
        lastCount: list.length,
        lastFingerprint: itemSignature(last),
        updatedAt: Date.now(),
      };
      saveAll(map, cb);
    });
  }

  function markNewItems(items, cursor) {
    var list = Array.isArray(items) ? items : [];
    if (!cursor || !list.length) {
      list.forEach(function(it) { it.isNew = false; });
      return { hasHistory: false, newCount: 0 };
    }
    var pivot = -1;
    if (cursor.lastFingerprint) {
      for (var i = list.length - 1; i >= 0; i--) {
        if (itemSignature(list[i]) === cursor.lastFingerprint) { pivot = i; break; }
      }
    }
    var newCount = 0;
    list.forEach(function(it, idx) {
      var isNew = pivot >= 0 ? idx > pivot : idx >= (cursor.lastCount || 0);
      it.isNew = isNew;
      if (isNew) newCount += 1;
    });
    return { hasHistory: true, newCount: newCount };
  }

  var api = {
    normalizeConversationKey: normalizeConversationKey,
    fingerprint: fingerprint,
    itemSignature: itemSignature,
    getCursor: getCursor,
    saveCursor: saveCursor,
    markNewItems: markNewItems,
  };

  if (typeof window !== 'undefined') window.ChatSavorIncremental = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorIncremental = api;
})();
