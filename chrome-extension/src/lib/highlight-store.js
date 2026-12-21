// ChatSavor — local persistence for text highlights & annotations (v2.3-A).
// Primary store: IndexedDB (chatsavor_highlights / highlights), automatic
// fallback to chrome.storage.local (then localStorage) when IDB is unavailable.
// Exposed as window.ChatSavorHighlightStore.
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  var DB_NAME = 'chatsavor_highlights';
  var DB_VERSION = 1;
  var STORE_NAME = 'highlights';
  var STORAGE_KEY = 'chatsavor_highlights';
  var VALID_COLORS = { yellow: true, green: true, blue: true };
  var MAX_QUOTE = 2000;
  var MAX_NOTE = 4000;
  var CONTEXT = 32;

  var dbPromise = null;
  var idbDisabled = false;
  var fallbackQueue = Promise.resolve();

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
      createdAt: created,
      updatedAt: updated,
    };
  }

  function compareRecords(a, b) {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return String(a.id).localeCompare(String(b.id));
  }

  // ── IndexedDB backend ───────────────────────────────────────────────

  function hasIndexedDB() {
    try {
      return typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function';
    } catch (ignored) { return false; }
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    if (idbDisabled || !hasIndexedDB()) return Promise.reject(new Error('indexedDB unavailable'));
    dbPromise = new Promise(function (resolve, reject) {
      var request;
      try { request = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (error) { reject(error); return; }
      request.onupgradeneeded = function () {
        try {
          var db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            var store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            try { store.createIndex('urlHash', 'urlHash', { unique: false }); } catch (ignored) {}
          }
        } catch (ignored) {}
      };
      request.onsuccess = function () {
        var db = request.result;
        try {
          db.onversionchange = function () {
            try { db.close(); } catch (ignored) {}
            dbPromise = null;
          };
        } catch (ignored) {}
        resolve(db);
      };
      request.onerror = function () {
        reject(request.error || new Error('indexedDB open failed'));
      };
      request.onblocked = function () {
        reject(new Error('indexedDB open blocked'));
      };
    });
    dbPromise.catch(function () {
      dbPromise = null;
      idbDisabled = true;
    });
    return dbPromise;
  }

  function runTransaction(mode, executor) {
    return openDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(STORE_NAME, mode); }
        catch (error) { reject(error); return; }
        var settled = false;
        function fail(error) {
          if (settled) return;
          settled = true;
          reject(error || new Error('indexedDB transaction failed'));
        }
        tx.onabort = function () {
          fail(tx.error || new Error('indexedDB transaction aborted'));
        };
        tx.onerror = function () {
          fail(tx.error || new Error('indexedDB transaction error'));
        };
        tx.oncomplete = function () {
          if (settled) return;
          settled = true;
          resolve(result);
        };
        var result;
        try {
          var store = tx.objectStore(STORE_NAME);
          var outcome = executor(store, function (value) { result = value; });
          if (outcome && typeof outcome.then === 'function') {
            outcome.catch(function (error) {
              try { tx.abort(); } catch (ignored) {}
              fail(error);
            });
          }
        } catch (error) {
          try { tx.abort(); } catch (ignored) {}
          fail(error);
        }
      });
    });
  }

  function dbList() {
    return runTransaction('readonly', function (store, setResult) {
      var req = store.getAll();
      req.onsuccess = function () { setResult(req.result || []); };
    });
  }

  function dbGet(id) {
    return runTransaction('readonly', function (store, setResult) {
      var req = store.get(id);
      req.onsuccess = function () { setResult(req.result || null); };
    });
  }

  function dbPut(record) {
    return runTransaction('readwrite', function (store, setResult) {
      store.put(record);
      setResult(record);
    });
  }

  function dbDelete(id) {
    return runTransaction('readwrite', function (store, setResult) {
      store.delete(id);
      setResult(true);
    });
  }

  // ── Fallback backend (chrome.storage.local / localStorage) ─────────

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

  function readFallbackRaw() {
    var api = storageApi();
    if (api && typeof api.set === 'function') {
      return new Promise(function (resolve) {
        try {
          api.get(STORAGE_KEY, function (result) {
            try {
              if (chrome && chrome.runtime && chrome.runtime.lastError) { resolve(readLocalStorage()); return; }
            } catch (ignored) {}
            resolve(result && result[STORAGE_KEY] != null ? result[STORAGE_KEY] : readLocalStorage());
          });
        } catch (ignored) { resolve(readLocalStorage()); }
      });
    }
    return Promise.resolve(readLocalStorage());
  }

  function readLocalStorage() {
    try {
      if (root.localStorage) return root.localStorage.getItem(STORAGE_KEY);
    } catch (ignored) {}
    return null;
  }

  function writeFallback(list) {
    var clean = (Array.isArray(list) ? list : []).map(normalize).sort(compareRecords);
    var serialized = JSON.stringify(clean);
    try { if (root.localStorage) root.localStorage.setItem(STORAGE_KEY, serialized); } catch (ignored) {}
    var api = storageApi();
    if (api && typeof api.set === 'function') {
      return new Promise(function (resolve) {
        try {
          var payload = {};
          payload[STORAGE_KEY] = serialized;
          api.set(payload, function () { resolve(clean); });
        } catch (ignored) { resolve(clean); }
      });
    }
    return Promise.resolve(clean);
  }

  function fallbackList() {
    return readFallbackRaw().then(function (raw) { return parseList(raw); });
  }

  function enqueueFallback(task) {
    var run = fallbackQueue.then(task, task);
    fallbackQueue = run.catch(function () {});
    return run;
  }

  // Route an operation to IndexedDB and transparently fall back on failure.
  function route(idbTask, fallbackTask) {
    if (idbDisabled || !hasIndexedDB()) return Promise.resolve().then(fallbackTask);
    return idbTask().catch(function () {
      idbDisabled = true;
      return fallbackTask();
    });
  }

  function withCallback(promise, callback) {
    if (typeof callback === 'function') {
      promise.then(function (value) { callback(value); }, function () { callback(null); });
    }
    return promise;
  }

  // ── Public operations ───────────────────────────────────────────────

  function listByUrl(urlHash, callback) {
    var hash = String(urlHash || '');
    var task = route(
      function () {
        return dbList().then(function (records) {
          return records.map(normalize).filter(function (r) { return r.urlHash === hash; }).sort(compareRecords);
        });
      },
      function () {
        return enqueueFallback(function () {
          return fallbackList().then(function (records) {
            return records.filter(function (r) { return r.urlHash === hash; }).sort(compareRecords);
          });
        });
      }
    );
    return withCallback(task, callback);
  }

  function add(record, callback) {
    var clean = normalize(record);
    var task = route(
      function () {
        return dbPut(clean).then(function (saved) {
          return normalize(saved);
        });
      },
      function () {
        return enqueueFallback(function () {
          return fallbackList().then(function (records) {
            var idx = -1;
            for (var i = 0; i < records.length; i++) if (records[i].id === clean.id) { idx = i; break; }
            if (idx === -1) records.push(clean); else records[idx] = clean;
            return writeFallback(records).then(function () { return clean; });
          });
        });
      }
    );
    return withCallback(task, callback);
  }

  function update(id, patch, callback) {
    var key = String(id || '');
    var changes = patch && typeof patch === 'object' ? patch : {};
    var task = route(
      function () {
        return dbGet(key).then(function (existing) {
          if (!existing) return null;
          var merged = normalize(Object.assign({}, existing, changes, {
            id: existing.id,
            urlHash: existing.urlHash,
            createdAt: existing.createdAt,
            updatedAt: now(),
          }));
          return dbPut(merged).then(function () { return merged; });
        });
      },
      function () {
        return enqueueFallback(function () {
          return fallbackList().then(function (records) {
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
            return writeFallback(records).then(function () { return merged; });
          });
        });
      }
    );
    return withCallback(task, callback);
  }

  function remove(id, callback) {
    var key = String(id || '');
    var task = route(
      function () { return dbDelete(key).then(function () { return true; }); },
      function () {
        return enqueueFallback(function () {
          return fallbackList().then(function (records) {
            var next = records.filter(function (r) { return r.id !== key; });
            return writeFallback(next).then(function () { return true; });
          });
        });
      }
    );
    return withCallback(task, callback);
  }

  function clearByUrl(urlHash, callback) {
    var hash = String(urlHash || '');
    var task = route(
      function () {
        return dbList().then(function (records) {
          var targets = records.filter(function (r) { return normalize(r).urlHash === hash; });
          if (!targets.length) return true;
          return Promise.all(targets.map(function (r) { return dbDelete(r.id); })).then(function () { return true; });
        });
      },
      function () {
        return enqueueFallback(function () {
          return fallbackList().then(function (records) {
            var next = records.filter(function (r) { return r.urlHash !== hash; });
            return writeFallback(next).then(function () { return true; });
          });
        });
      }
    );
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
    if (!dbPromise) return;
    dbPromise.then(function (db) { try { db.close(); } catch (ignored) {} }).catch(function () {});
    dbPromise = null;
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
    listAll: function (callback) {
      var task = route(
        function () { return dbList().then(function (records) { return records.map(normalize).sort(compareRecords); }); },
        function () { return enqueueFallback(function () { return fallbackList().then(function (records) { return records.sort(compareRecords); }); }); }
      );
      return withCallback(task, callback);
    },
    add: add,
    update: update,
    remove: remove,
    clearByUrl: clearByUrl,
    countByTurn: countByTurn,
    close: close,
  };

  if (root) root.ChatSavorHighlightStore = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorHighlightStore = api;
})();
