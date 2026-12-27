// ChatSavor — local persistence for text highlights & annotations (v2.3-A / v4.1).
// Primary store: chrome.storage.local (single source of truth shared across content
// scripts, sidepanel, options and popup), serialized through the background service
// worker when available so concurrent tabs never overwrite each other.
// Falls back to localStorage ONLY outside extension contexts.
// Exposed as window.ChatSavorHighlightStore.
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  var DB_NAME = 'chatsavor_highlights';
  var DB_VERSION = 1;
  var STORE_NAME = 'highlights';
  var STORAGE_KEY = 'chatsavor_highlights';
  var MIGRATED_KEY = 'chatsavor_highlights_idb_migrated';
  var MIGRATED_ORIGINS_KEY = 'chatsavor_highlights_idb_migrated_origins';
  var BG_OP_MSG = 'CHATSAVOR_HIGHLIGHTS_OP';
  var VALID_COLORS = { yellow: true, green: true, blue: true };
  var MAX_QUOTE = 2000;
  var MAX_NOTE = 4000;
  var MAX_URL = 1000;
  var MAX_TITLE = 200;
  var MAX_PLATFORM = 64;
  var CONTEXT = 32;

  var opQueue = Promise.resolve();
  var migrationPromise = null;

  function now() { return Date.now(); }

  function createId() {
    return 'hl_' + now() + '_' + Math.random().toString(36).slice(2, 6);
  }

  function clampText(value, max) {
    var s = String(value == null ? '' : value);
    return s.length > max ? s.slice(0, max) : s;
  }

  function normalizeColor(value) {
    var c = String(value || '').toLowerCase();
    return VALID_COLORS[c] ? c : 'yellow';
  }

  function normalize(record) {
    var src = record && typeof record === 'object' ? record : {};
    var created = typeof src.createdAt === 'number' && isFinite(src.createdAt) ? src.createdAt : now();
    var updated = typeof src.updatedAt === 'number' && isFinite(src.updatedAt) ? src.updatedAt : created;
    var id = typeof src.id === 'string' && src.id ? src.id : createId();
    return {
      id: id,
      urlHash: String(src.urlHash || ''),
      turnHash: String(src.turnHash || ''),
      color: normalizeColor(src.color),
      quote: clampText(src.quote || '', MAX_QUOTE),
      prefix: clampText(src.prefix || '', CONTEXT),
      suffix: clampText(src.suffix || '', CONTEXT),
      note: clampText(src.note || '', MAX_NOTE),
      sourceUrl: clampText(src.sourceUrl || '', MAX_URL),
      title: clampText(src.title || '', MAX_TITLE),
      platform: clampText(src.platform || '', MAX_PLATFORM),
      createdAt: created,
      updatedAt: updated,
    };
  }

  function compareRecords(a, b) {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return String(a.id).localeCompare(String(b.id));
  }

  // ── Storage backend (chrome.storage.local primary, localStorage fallback) ──

  function storageApi() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && typeof chrome.storage.local.get === 'function') {
        return chrome.storage.local;
      }
    } catch (ignored) {}
    return null;
  }

  function isInvalidatedError(err) {
    var msg = String((err && err.message) || err || '');
    return /context invalidated|extension context/i.test(msg);
  }

  function makeInvalidatedError(message) {
    var err = new Error(message || 'Extension context invalidated');
    err.code = 'EXTENSION_CONTEXT_INVALIDATED';
    return err;
  }

  function isServiceWorkerContext() {
    return typeof window === 'undefined' && typeof self !== 'undefined';
  }

  function canUseBackgroundProxy() {
    if (isServiceWorkerContext()) return false;
    try {
      return typeof chrome !== 'undefined' &&
        chrome.runtime &&
        typeof chrome.runtime.sendMessage === 'function' &&
        !!chrome.runtime.id;
    } catch (ignored) {
      return false;
    }
  }

  function sendBackgroundOp(op, payload) {
    if (!canUseBackgroundProxy()) return Promise.resolve({ fallback: true });
    return new Promise(function (resolve, reject) {
      var settled = false;
      function done(fn, val) { if (!settled) { settled = true; fn(val); } }
      try {
        chrome.runtime.sendMessage({ type: BG_OP_MSG, op: op, payload: payload || {} }, function (response) {
          var lastErr = null;
          try { lastErr = chrome && chrome.runtime && chrome.runtime.lastError; } catch (ignored) {}
          if (lastErr) {
            if (isInvalidatedError(lastErr.message)) {
              done(reject, makeInvalidatedError(lastErr.message));
              return;
            }
            // Background worker temporarily unavailable or older build without handler -> fall back.
            done(resolve, { fallback: true });
            return;
          }
          if (response && response.handled === true) {
            if (response.ok) {
              done(resolve, { handled: true, result: response.result });
            } else {
              var err = new Error(response.error || 'highlight op failed');
              if (response.code) err.code = response.code;
              done(reject, err);
            }
            return;
          }
          // Mock or non-handling listener -> fall back to direct chrome.storage.local.
          done(resolve, { fallback: true });
        });
      } catch (error) {
        if (isInvalidatedError(error)) {
          done(reject, makeInvalidatedError(error && error.message));
          return;
        }
        done(resolve, { fallback: true });
      }
    });
  }

  function getOriginKey() {
    try {
      if (typeof location !== 'undefined' && location.origin && /^https?:\/\//i.test(location.origin)) {
        return location.origin;
      }
    } catch (ignored) {}
    return 'extension';
  }

  function parseList(raw) {
    var value = raw;
    if (typeof raw === 'string') {
      try { value = JSON.parse(raw); } catch (ignored) { value = []; }
    }
    if (!Array.isArray(value)) return [];
    return value.map(normalize);
  }

  function readLocalStorage() {
    try {
      if (root.localStorage) return root.localStorage.getItem(STORAGE_KEY);
    } catch (ignored) {}
    return null;
  }

  function readRaw() {
    var api = storageApi();
    if (api && typeof api.set === 'function') {
      return new Promise(function (resolve, reject) {
        try {
          if (typeof chrome !== 'undefined' && chrome.runtime && 'id' in chrome.runtime && !chrome.runtime.id) {
            reject(makeInvalidatedError('Extension context invalidated'));
            return;
          }
        } catch (ignored) {}
        try {
          api.get(STORAGE_KEY, function (result) {
            var lastErr = null;
            try { lastErr = chrome && chrome.runtime && chrome.runtime.lastError; } catch (ignored) {}
            if (lastErr) {
              var msg = lastErr.message || 'storage.local.get failed';
              reject(isInvalidatedError(msg) ? makeInvalidatedError(msg) : new Error(msg));
              return;
            }
            // In extension contexts, chrome.storage.local is the sole source of truth.
            // Never fall back to per-origin webpage localStorage (which can clobber shared data).
            resolve(result && result[STORAGE_KEY] != null ? result[STORAGE_KEY] : null);
          });
        } catch (error) {
          reject(isInvalidatedError(error) ? makeInvalidatedError(error && error.message) : error);
        }
      });
    }
    return Promise.resolve(readLocalStorage());
  }

  function writeList(list) {
    var clean = (Array.isArray(list) ? list : []).map(normalize).sort(compareRecords);
    var serialized = JSON.stringify(clean);
    var api = storageApi();
    if (api && typeof api.set === 'function') {
      return new Promise(function (resolve, reject) {
        try {
          if (typeof chrome !== 'undefined' && chrome.runtime && 'id' in chrome.runtime && !chrome.runtime.id) {
            reject(makeInvalidatedError('Extension context invalidated'));
            return;
          }
        } catch (ignored) {}
        try {
          var payload = {};
          payload[STORAGE_KEY] = serialized;
          api.set(payload, function () {
            var lastErr = null;
            try { lastErr = chrome && chrome.runtime && chrome.runtime.lastError; } catch (ignored) {}
            if (lastErr) {
              var msg = lastErr.message || 'storage.local.set failed';
              reject(isInvalidatedError(msg) ? makeInvalidatedError(msg) : new Error(msg));
              return;
            }
            // Do NOT mirror into webpage localStorage inside extension contexts.
            resolve(clean);
          });
        } catch (error) {
          reject(isInvalidatedError(error) ? makeInvalidatedError(error && error.message) : error);
        }
      });
    }
    try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, serialized); } catch (ignored) {}
    return Promise.resolve(clean);
  }

  function readList() {
    return readRaw().then(function (raw) { return parseList(raw); });
  }

  // ── One-time legacy IndexedDB migration ─────────────────────────────

  function hasIndexedDB() {
    try {
      return typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function';
    } catch (ignored) { return false; }
  }

  function readMigratedOrigins() {
    var api = storageApi();
    if (!api) return Promise.resolve({});
    return new Promise(function (resolve) {
      try {
        api.get(MIGRATED_ORIGINS_KEY, function (result) {
          try {
            if (chrome && chrome.runtime && chrome.runtime.lastError) { resolve({}); return; }
          } catch (ignored) {}
          var map = result && result[MIGRATED_ORIGINS_KEY];
          if (map && typeof map === 'object' && !Array.isArray(map)) { resolve(Object.assign({}, map)); return; }
          resolve({});
        });
      } catch (ignored) { resolve({}); }
    });
  }

  function isMigratedForOrigin() {
    var origin = getOriginKey();
    if (!storageApi()) {
      try { return !!(root.localStorage && root.localStorage.getItem(MIGRATED_KEY) === '1'); }
      catch (ignored) { return false; }
    }
    return readMigratedOrigins().then(function (map) { return map[origin] === true; });
  }

  function setMigratedFlag() {
    var origin = getOriginKey();
    var api = storageApi();
    if (!api || typeof api.set !== 'function') {
      try { if (root.localStorage) root.localStorage.setItem(MIGRATED_KEY, '1'); }
      catch (ignored) {}
      return Promise.resolve();
    }
    return readMigratedOrigins().then(function (map) {
      map[origin] = true;
      var payload = {};
      payload[MIGRATED_ORIGINS_KEY] = map;
      return new Promise(function (resolve) {
        try { api.set(payload, function () { resolve(); }); }
        catch (ignored) { resolve(); }
      });
    });
  }

  function readLegacyIndexedDB() {
    if (!hasIndexedDB()) return Promise.resolve({ ok: true, rows: [] });
    return new Promise(function (resolve) {
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) { settled = true; resolve({ ok: false, rows: [] }); }
      }, 800);
      function finish(ok, rows) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok: ok, rows: Array.isArray(rows) ? rows : [] });
      }
      var request;
      try { request = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (ignored) { finish(false, []); return; }
      var createdFresh = false;
      request.onupgradeneeded = function () {
        createdFresh = true;
        try {
          var db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        } catch (ignored) {}
      };
      request.onerror = function () { finish(false, []); };
      request.onblocked = function () { finish(false, []); };
      request.onsuccess = function () {
        var db = request.result;
        if (createdFresh || !db.objectStoreNames.contains(STORE_NAME)) {
          try { db.close(); } catch (ignored) {}
          finish(true, []);
          return;
        }
        try {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            var rows = Array.isArray(req.result) ? req.result : [];
            try { db.close(); } catch (ignored) {}
            finish(true, rows);
          };
          req.onerror = function () {
            try { db.close(); } catch (ignored) {}
            finish(false, []);
          };
        } catch (ignored) {
          try { db.close(); } catch (e) {}
          finish(false, []);
        }
      };
    });
  }

  function migrateLegacyFromIndexedDB(force) {
    if (!storageApi() || !hasIndexedDB()) return Promise.resolve({ migrated: 0 });
    return readLegacyIndexedDB().then(function (res) {
      if (!res || !res.ok) return { migrated: 0, skipped: true };
      var legacyRows = res.rows || [];
      if (!legacyRows.length) {
        if (!force) setMigratedFlag();
        return { migrated: 0 };
      }
      return readList().then(function (existing) {
        var byId = {};
        existing.forEach(function (r, idx) { byId[r.id] = idx; });
        var added = 0;
        legacyRows.forEach(function (row) {
          var norm = normalize(row);
          if (!norm.quote) return;
          // Backfill sourceUrl/title/platform when migrating from the current webpage origin.
          if (!norm.sourceUrl && typeof location !== 'undefined' && /^https?:\/\//i.test(location.href || '')) {
            norm.sourceUrl = clampText(location.href, MAX_URL);
          }
          if (!norm.title && typeof document !== 'undefined' && document.title) {
            norm.title = clampText(document.title, MAX_TITLE);
          }
          if (!norm.platform && typeof location !== 'undefined' && location.hostname) {
            norm.platform = clampText(location.hostname, MAX_PLATFORM);
          }
          if (byId[norm.id] === undefined) {
            byId[norm.id] = existing.length;
            existing.push(norm);
            added++;
          }
        });
        if (!added) {
          setMigratedFlag();
          return { migrated: 0 };
        }
        return writeList(existing).then(function () {
          setMigratedFlag();
          return { migrated: added };
        });
      });
    }).catch(function () { return { migrated: 0, skipped: true }; });
  }

  function ensureLegacyMigrated() {
    if (migrationPromise) return migrationPromise;
    if (!storageApi() || !hasIndexedDB() || isServiceWorkerContext()) {
      migrationPromise = Promise.resolve();
      return migrationPromise;
    }
    migrationPromise = Promise.resolve(isMigratedForOrigin()).then(function (done) {
      if (done) return;
      return migrateLegacyFromIndexedDB(false).then(function () {});
    }).catch(function () {});
    return migrationPromise;
  }

  // Serialize all read-modify-write operations so rapid add -> update never races.
  function enqueue(task) {
    var run = opQueue.then(function () {
      return ensureLegacyMigrated().then(task);
    }, function () {
      return ensureLegacyMigrated().then(task);
    });
    opQueue = run.catch(function () {});
    return run;
  }

  function withCallback(promise, callback) {
    if (typeof callback === 'function') {
      promise.then(function (value) { callback(value); }, function () { callback(null); });
    }
    return promise;
  }

  // ── Public operations ───────────────────────────────────────────────

  function listAll(callback) {
    var task = enqueue(function () {
      return readList().then(function (records) { return records.sort(compareRecords); });
    });
    return withCallback(task, callback);
  }

  function listByUrl(urlHash, callback) {
    var hash = String(urlHash || '');
    var task = enqueue(function () {
      return readList().then(function (records) {
        return records.filter(function (r) { return r.urlHash === hash; }).sort(compareRecords);
      });
    });
    return withCallback(task, callback);
  }

  function add(record, callback) {
    var clean = normalize(record);
    var task = sendBackgroundOp('add', { record: clean }).then(function (bg) {
      if (bg && bg.handled) return bg.result;
      return enqueue(function () {
        return readList().then(function (records) {
          var idx = -1;
          for (var i = 0; i < records.length; i++) if (records[i].id === clean.id) { idx = i; break; }
          if (idx === -1) records.push(clean); else records[idx] = clean;
          return writeList(records).then(function () { return clean; });
        });
      });
    });
    return withCallback(task, callback);
  }

  function update(id, patch, callback) {
    var key = String(id || '');
    var changes = patch && typeof patch === 'object' ? patch : {};
    var task = sendBackgroundOp('update', { id: key, patch: changes }).then(function (bg) {
      if (bg && bg.handled) return bg.result;
      return enqueue(function () {
        return readList().then(function (records) {
          var idx = -1;
          for (var i = 0; i < records.length; i++) if (records[i].id === key) { idx = i; break; }
          if (idx === -1) return null;
          var merged = normalize(Object.assign({}, records[idx], changes, {
            id: records[idx].id,
            urlHash: records[idx].urlHash,
            createdAt: records[idx].createdAt,
            updatedAt: now(),
          }));
          records[idx] = merged;
          return writeList(records).then(function () { return merged; });
        });
      });
    });
    return withCallback(task, callback);
  }

  function remove(id, callback) {
    var key = String(id || '');
    var task = sendBackgroundOp('remove', { id: key }).then(function (bg) {
      if (bg && bg.handled) return bg.result;
      return enqueue(function () {
        return readList().then(function (records) {
          var next = records.filter(function (r) { return r.id !== key; });
          return writeList(next).then(function () { return true; });
        });
      });
    });
    return withCallback(task, callback);
  }

  function clearByUrl(urlHash, callback) {
    var hash = String(urlHash || '');
    var task = sendBackgroundOp('clearByUrl', { urlHash: hash }).then(function (bg) {
      if (bg && bg.handled) return bg.result;
      return enqueue(function () {
        return readList().then(function (records) {
          var next = records.filter(function (r) { return r.urlHash !== hash; });
          return writeList(next).then(function () { return true; });
        });
      });
    });
    return withCallback(task, callback);
  }

  function importRecords(incoming, mode, callback) {
    var list = Array.isArray(incoming) ? incoming.map(normalize) : [];
    var strategy = mode === 'overwrite' ? 'overwrite' : 'merge';
    var task = sendBackgroundOp('importRecords', { incoming: list, mode: strategy }).then(function (bg) {
      if (bg && bg.handled) return bg.result;
      return enqueue(function () {
        return readList().then(function (existing) {
          var next;
          var imported = 0;
          if (strategy === 'overwrite') {
            var dedup = {};
            next = [];
            list.forEach(function (item) {
              if (!dedup[item.id]) {
                dedup[item.id] = true;
                next.push(item);
              }
            });
            imported = next.length;
          } else {
            var byId = {};
            next = existing.slice();
            next.forEach(function (item, idx) { byId[item.id] = idx; });
            list.forEach(function (item) {
              if (byId[item.id] === undefined) {
                byId[item.id] = next.length;
                next.push(item);
                imported++;
              } else if ((item.updatedAt || 0) > (next[byId[item.id]].updatedAt || 0)) {
                next[byId[item.id]] = item;
                imported++;
              }
            });
          }
          return writeList(next).then(function (saved) {
            return { imported: imported, total: saved.length, mode: strategy };
          });
        });
      });
    });
    return withCallback(task, callback);
  }

  function countByTurn(urlHash, callback) {
    var promise = listByUrl(urlHash).then(function (records) {
      var counts = {};
      records.forEach(function (record) {
        var key = record.turnHash || '';
        if (!key) return;
        counts[key] = (counts[key] || 0) + 1;
      });
      return counts;
    });
    return withCallback(promise, callback);
  }

  function close() {
    migrationPromise = null;
  }

  var api = {
    DB_NAME: DB_NAME,
    STORE_NAME: STORE_NAME,
    STORAGE_KEY: STORAGE_KEY,
    MAX_QUOTE: MAX_QUOTE,
    VALID_COLORS: ['yellow', 'green', 'blue'],
    createId: createId,
    normalize: normalize,
    listByUrl: listByUrl,
    listAll: listAll,
    add: add,
    update: update,
    remove: remove,
    clearByUrl: clearByUrl,
    importRecords: importRecords,
    migrateLegacyFromIndexedDB: migrateLegacyFromIndexedDB,
    isInvalidatedError: isInvalidatedError,
    countByTurn: countByTurn,
    close: close,
  };

  if (root) root.ChatSavorHighlightStore = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorHighlightStore = api;
})();
