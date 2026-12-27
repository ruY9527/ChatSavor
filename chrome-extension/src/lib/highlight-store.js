// ChatSavor — local persistence for text highlights & annotations (v2.3-A / v4.1).
// Primary store: chrome.storage.local (shared across content scripts, sidepanel,
// options and popup), with automatic one-time migration from legacy per-origin
// IndexedDB records and fallback to localStorage outside extension contexts.
// Exposed as window.ChatSavorHighlightStore.
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  var DB_NAME = 'chatsavor_highlights';
  var DB_VERSION = 1;
  var STORE_NAME = 'highlights';
  var STORAGE_KEY = 'chatsavor_highlights';
  var MIGRATED_KEY = 'chatsavor_highlights_idb_migrated';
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
          api.get(STORAGE_KEY, function (result) {
            try {
              if (chrome && chrome.runtime && chrome.runtime.lastError) {
                var fallback = readLocalStorage();
                if (fallback != null) { resolve(fallback); return; }
                reject(new Error(chrome.runtime.lastError.message || 'storage.local.get failed'));
                return;
              }
            } catch (ignored) {}
            if (result && result[STORAGE_KEY] != null) {
              resolve(result[STORAGE_KEY]);
              return;
            }
            resolve(readLocalStorage());
          });
        } catch (error) {
          var fallback = readLocalStorage();
          if (fallback != null) resolve(fallback);
          else reject(error);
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
          var payload = {};
          payload[STORAGE_KEY] = serialized;
          api.set(payload, function () {
            try {
              if (chrome && chrome.runtime && chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message || 'storage.local.set failed'));
                return;
              }
            } catch (ignored) {}
            try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, serialized); } catch (ignored) {}
            resolve(clean);
          });
        } catch (error) { reject(error); }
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

  function isMigratedFlagSet() {
    try { return !!(root.localStorage && root.localStorage.getItem(MIGRATED_KEY) === '1'); }
    catch (ignored) { return false; }
  }

  function setMigratedFlag() {
    try { if (root.localStorage) root.localStorage.setItem(MIGRATED_KEY, '1'); }
    catch (ignored) {}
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
    if (!storageApi() || !hasIndexedDB() || isMigratedFlagSet()) {
      migrationPromise = Promise.resolve();
      return migrationPromise;
    }
    migrationPromise = migrateLegacyFromIndexedDB(false).then(function () {});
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
    var task = enqueue(function () {
      return readList().then(function (records) {
        var idx = -1;
        for (var i = 0; i < records.length; i++) if (records[i].id === clean.id) { idx = i; break; }
        if (idx === -1) records.push(clean); else records[idx] = clean;
        return writeList(records).then(function () { return clean; });
      });
    });
    return withCallback(task, callback);
  }

  function update(id, patch, callback) {
    var key = String(id || '');
    var changes = patch && typeof patch === 'object' ? patch : {};
    var task = enqueue(function () {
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
    return withCallback(task, callback);
  }

  function remove(id, callback) {
    var key = String(id || '');
    var task = enqueue(function () {
      return readList().then(function (records) {
        var next = records.filter(function (r) { return r.id !== key; });
        return writeList(next).then(function () { return true; });
      });
    });
    return withCallback(task, callback);
  }

  function clearByUrl(urlHash, callback) {
    var hash = String(urlHash || '');
    var task = enqueue(function () {
      return readList().then(function (records) {
        var next = records.filter(function (r) { return r.urlHash !== hash; });
        return writeList(next).then(function () { return true; });
      });
    });
    return withCallback(task, callback);
  }

  function importRecords(incoming, mode, callback) {
    var list = Array.isArray(incoming) ? incoming.map(normalize) : [];
    var strategy = mode === 'overwrite' ? 'overwrite' : 'merge';
    var task = enqueue(function () {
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
    countByTurn: countByTurn,
    close: close,
  };

  if (root) root.ChatSavorHighlightStore = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorHighlightStore = api;
})();
