/**
 * ChatSavor 历史知识库（Phase 5）
 * ------------------------------------------------------------------
 * 优先使用 IndexedDB（库 chatsavor_history / store records / 索引 by_time、by_platform、by_starred），
 * 在 IndexedDB 不可用（受限页面、隐私模式、测试环境）时自动回退到 chrome.storage.local['history']（上限 50 条），
 * 保证既有 options.js / core.js 的历史读写行为与旧测试 100% 兼容。
 *
 * 零构建、纯浏览器原生 JS（IIFE + 'use strict'），无外部网络请求。
 */
(function () {
  'use strict';

  var DB_NAME = 'chatsavor_history';
  var DB_VERSION = 1;
  var STORE = 'records';
  var LEGACY_KEY = 'history';
  var LEGACY_LIMIT = 50;
  var MIGRATED_KEY = 'historyMigratedV1';
  var MEMORY_LIMIT = 500;

  var memory = [];
  var dbPromise = null;
  var fallbackMode = false;

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function nowParts(stamp) {
    var d = stamp ? new Date(stamp) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return {
      time: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()),
      timestamp: d.getTime(),
    };
  }

  function randomTag() {
    return Math.random().toString(36).slice(2, 8);
  }

  function newId(stamp) {
    return 'rec_' + (stamp || Date.now()) + '_' + randomTag();
  }

  function normalizeTags(tags) {
    if (!tags) return [];
    var list = Array.isArray(tags) ? tags : String(tags).split(/[,，\s]+/);
    var seen = {};
    var out = [];
    list.forEach(function (tag) {
      var value = String(tag == null ? '' : tag).replace(/^#+/, '').trim();
      if (!value) return;
      var key = value.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(value);
    });
    return out;
  }

  function normalizeRecord(input) {
    var source = input && typeof input === 'object' ? input : {};
    var markdown = typeof source.markdown === 'string' ? source.markdown : '';
    var parts = nowParts(source.timestamp);
    var timestamp = typeof source.timestamp === 'number' && isFinite(source.timestamp) ? source.timestamp : parts.timestamp;
    var time = typeof source.time === 'string' && source.time ? source.time : nowParts(timestamp).time;
    return {
      id: typeof source.id === 'string' && source.id ? source.id : newId(timestamp),
      title: typeof source.title === 'string' && source.title.trim() ? source.title.trim() : '未命名记录',
      platform: typeof source.platform === 'string' && source.platform ? source.platform : 'AI',
      platformId: typeof source.platformId === 'string' ? source.platformId : '',
      sourceUrl: typeof source.sourceUrl === 'string' ? source.sourceUrl : '',
      mode: typeof source.mode === 'string' && source.mode ? source.mode : 'single',
      markdown: markdown,
      charCount: typeof source.charCount === 'number' && isFinite(source.charCount) ? source.charCount : markdown.length,
      time: time,
      timestamp: timestamp,
      starred: source.starred === true || source.starred === 'true',
      tags: normalizeTags(source.tags),
    };
  }

  // ---------- storage.local helpers ----------
  function storageLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.local) return chrome.storage.local;
    } catch (ignored) {}
    return null;
  }

  function storageGet(key, fallback) {
    var local = storageLocal();
    if (!local) return Promise.resolve(fallback);
    return new Promise(function (resolve) {
      try {
        local.get(key, function (result) {
          if (chrome && chrome.runtime && chrome.runtime.lastError) return resolve(fallback);
          var value = result ? result[key] : undefined;
          resolve(value === undefined || value === null ? fallback : value);
        });
      } catch (ignored) {
        resolve(fallback);
      }
    });
  }

  function storageSet(values) {
    var local = storageLocal();
    if (!local) return Promise.resolve(false);
    return new Promise(function (resolve) {
      try {
        local.set(values, function () {
          resolve(!(chrome && chrome.runtime && chrome.runtime.lastError));
        });
      } catch (ignored) {
        resolve(false);
      }
    });
  }

  function parseLegacy(value) {
    var list = value;
    if (typeof list === 'string') {
      try {
        list = JSON.parse(list);
      } catch (ignored) {
        list = [];
      }
    }
    if (!Array.isArray(list)) return [];
    return list.map(function (item) {
      return normalizeRecord(item);
    });
  }

  // ---------- IndexedDB ----------
  function idbFactory() {
    try {
      if (typeof indexedDB !== 'undefined' && indexedDB) return indexedDB;
    } catch (ignored) {}
    try {
      if (typeof globalThis !== 'undefined' && globalThis.indexedDB) return globalThis.indexedDB;
    } catch (ignored) {}
    return null;
  }

  function openDb() {
    if (dbPromise) return dbPromise;
    var factory = idbFactory();
    if (!factory) {
      fallbackMode = true;
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise(function (resolve) {
      var request;
      try {
        request = factory.open(DB_NAME, DB_VERSION);
      } catch (ignored) {
        fallbackMode = true;
        return resolve(null);
      }
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          var store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('by_time', 'timestamp', { unique: false });
          store.createIndex('by_platform', 'platform', { unique: false });
          store.createIndex('by_starred', 'starred', { unique: false });
        }
      };
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        fallbackMode = true;
        resolve(null);
      };
      request.onblocked = function () {
        fallbackMode = true;
        resolve(null);
      };
    });
    return dbPromise;
  }

  function withStore(db, mode, work) {
    return new Promise(function (resolve, reject) {
      var tx;
      try {
        tx = db.transaction(STORE, mode);
      } catch (error) {
        return reject(error);
      }
      var store = tx.objectStore(STORE);
      var holder = { value: undefined };
      var settled = false;
      tx.oncomplete = function () {
        if (settled) return;
        settled = true;
        resolve(holder.value);
      };
      tx.onerror = function () {
        if (settled) return;
        settled = true;
        reject(tx.error || new Error('history transaction failed'));
      };
      tx.onabort = function () {
        if (settled) return;
        settled = true;
        reject(tx.error || new Error('history transaction aborted'));
      };
      try {
        work(store, holder);
      } catch (error) {
        if (!settled) {
          settled = true;
          reject(error);
        }
        return;
      }
      if (mode !== 'readwrite' && !settled) {
        settled = true;
        resolve(holder.value);
      }
    });
  }

  function readAll(db) {
    return new Promise(function (resolve, reject) {
      var tx;
      try {
        tx = db.transaction(STORE, 'readonly');
      } catch (error) {
        return reject(error);
      }
      var request;
      try {
        request = tx.objectStore(STORE).getAll();
      } catch (error) {
        return reject(error);
      }
      request.onsuccess = function () {
        resolve((request.result || []).map(normalizeRecord));
      };
      request.onerror = function () {
        reject(request.error || new Error('history read failed'));
      };
    });
  }

  function readOne(db, id) {
    return new Promise(function (resolve, reject) {
      var tx;
      try {
        tx = db.transaction(STORE, 'readonly');
      } catch (error) {
        return reject(error);
      }
      var request;
      try {
        request = tx.objectStore(STORE).get(id);
      } catch (error) {
        return reject(error);
      }
      request.onsuccess = function () {
        resolve(request.result ? normalizeRecord(request.result) : null);
      };
      request.onerror = function () {
        reject(request.error || new Error('history read failed'));
      };
    });
  }

  // ---------- migration ----------
  var migratePromise = null;
  var migrateResult = null;

  function migrateLegacy() {
    if (migrateResult) return Promise.resolve({ migrated: false, already: true });
    if (migratePromise) return migratePromise;
    migratePromise = openDb().then(function (db) {
      if (!db) return { migrated: false, fallback: true };
      return storageGet(MIGRATED_KEY, false).then(function (done) {
        if (done) return { migrated: false, already: true };
        return storageGet(LEGACY_KEY, []).then(function (legacy) {
          var records = parseLegacy(legacy);
          var finish = function () {
            return storageSet({ [MIGRATED_KEY]: true }).then(function () {
              return { migrated: true, imported: records.length };
            });
          };
          if (!records.length) return finish();
          return withStore(db, 'readwrite', function (store) {
            records.forEach(function (record) {
              store.put(record);
            });
          }).then(finish);
        });
      });
    }).then(function (result) {
      migrateResult = result;
      return result;
    }).catch(function (err) {
      migratePromise = null;
      throw err;
    });
    return migratePromise;
  }

  // ---------- fallback (storage.local) ----------
  function fallbackList() {
    return storageGet(LEGACY_KEY, []).then(function (value) {
      var list = parseLegacy(value);
      if (!list.length && memory.length) return memory.slice();
      return list;
    });
  }

  function fallbackWrite(list) {
    var trimmed = list.slice(0, LEGACY_LIMIT);
    memory = trimmed.slice();
    return storageSet({ [LEGACY_KEY]: JSON.stringify(trimmed) }).then(function () {
      return trimmed;
    });
  }

  // ---------- filtering ----------
  function matches(record, filter) {
    if (!filter) return true;
    if (filter.starredOnly && !record.starred) return false;
    if (filter.platform && record.platform !== filter.platform) return false;
    if (filter.tag) {
      var wanted = String(filter.tag).replace(/^#+/, '').toLowerCase();
      var has = record.tags.some(function (tag) {
        return tag.toLowerCase() === wanted;
      });
      if (!has) return false;
    }
    if (filter.mode && record.mode !== filter.mode) return false;
    if (filter.query) {
      var terms = String(filter.query).toLowerCase().split(/\s+/).filter(Boolean);
      if (terms.length) {
        var haystack = [record.title, record.platform, record.markdown, record.tags.join(' ')].join('\n').toLowerCase();
        var ok = terms.every(function (term) {
          return haystack.indexOf(term) !== -1;
        });
        if (!ok) return false;
      }
    }
    return true;
  }

  function sortByTimeDesc(a, b) {
    return (b.timestamp || 0) - (a.timestamp || 0);
  }

  function applyWindow(list, filter) {
    var ordered = filter && filter.order === 'asc' ? list.slice().sort(function (a, b) { return (a.timestamp || 0) - (b.timestamp || 0); }) : list.slice().sort(sortByTimeDesc);
    var offset = filter && typeof filter.offset === 'number' && filter.offset > 0 ? filter.offset : 0;
    var limit = filter && typeof filter.limit === 'number' && filter.limit > 0 ? filter.limit : 0;
    var sliced = limit ? ordered.slice(offset, offset + limit) : ordered.slice(offset);
    return sliced;
  }

  // ---------- public API ----------
  function addRecord(input) {
    var record = normalizeRecord(input);
    return openDb().then(function (db) {
      if (!db) {
        fallbackMode = true;
        return fallbackList().then(function (list) {
          var next = [record].concat(list.filter(function (item) { return item.id !== record.id; }));
          return fallbackWrite(next).then(function () { return record; });
        });
      }
      return withStore(db, 'readwrite', function (store) {
        store.put(record);
      }).then(function () {
        return record;
      });
    });
  }

  function listRecords(filter) {
    return openDb().then(function (db) {
      if (!db) {
        fallbackMode = true;
        return fallbackList().then(function (list) {
          return applyWindow(list.filter(function (record) { return matches(record, filter); }), filter);
        });
      }
      return readAll(db).then(function (records) {
        return applyWindow(records.filter(function (record) { return matches(record, filter); }), filter);
      });
    });
  }

  function getRecord(id) {
    return openDb().then(function (db) {
      if (!db) {
        return fallbackList().then(function (list) {
          var found = list.filter(function (item) { return item.id === id; })[0];
          return found || null;
        });
      }
      return readOne(db, id);
    });
  }

  function updateRecord(id, patch) {
    return openDb().then(function (db) {
      if (!db) {
        fallbackMode = true;
        return fallbackList().then(function (list) {
          var index = -1;
          list.forEach(function (item, i) {
            if (item.id === id) index = i;
          });
          if (index === -1) return null;
          var nextObj = Object.assign({}, list[index], patch || {}, { id: id });
          if (patch && patch.markdown !== undefined && patch.charCount === undefined) {
            nextObj.charCount = String(patch.markdown || '').length;
          }
          var merged = normalizeRecord(nextObj);
          list[index] = merged;
          return fallbackWrite(list).then(function () { return merged; });
        });
      }
      return withStore(db, 'readwrite', function (store, holder) {
        var request = store.get(id);
        request.onsuccess = function () {
          if (!request.result) return;
          var nextObj = Object.assign({}, request.result, patch || {}, { id: id });
          if (patch && patch.markdown !== undefined && patch.charCount === undefined) {
            nextObj.charCount = String(patch.markdown || '').length;
          }
          var merged = normalizeRecord(nextObj);
          holder.value = merged;
          store.put(merged);
        };
      });
    });
  }

  function deleteRecord(id) {
    return openDb().then(function (db) {
      if (!db) {
        fallbackMode = true;
        return fallbackList().then(function (list) {
          return fallbackWrite(list.filter(function (item) { return item.id !== id; })).then(function () { return true; });
        });
      }
      return withStore(db, 'readwrite', function (store) {
        store.delete(id);
      }).then(function () {
        return true;
      });
    });
  }

  function clearAll() {
    memory = [];
    return openDb().then(function (db) {
      var cleared = db
        ? withStore(db, 'readwrite', function (store) { store.clear(); })
        : Promise.resolve();
      return cleared.then(function () {
        return storageSet({ [LEGACY_KEY]: JSON.stringify([]) });
      }).then(function () {
        return true;
      });
    });
  }

  function exportAll() {
    return listRecords({}).then(function (records) {
      return records;
    });
  }

  function dedupeById(records, existing) {
    var seen = {};
    existing.forEach(function (record) {
      seen[record.id] = true;
    });
    var fresh = [];
    records.forEach(function (record) {
      if (seen[record.id]) return;
      seen[record.id] = true;
      fresh.push(record);
    });
    return fresh;
  }

  function importRecords(records, mode) {
    var list = Array.isArray(records) ? records.map(normalizeRecord) : [];
    var overwrite = mode === 'overwrite';
    return openDb().then(function (db) {
      if (!db) {
        fallbackMode = true;
        return fallbackList().then(function (existing) {
          var added = overwrite ? list : dedupeById(list, existing);
          var merged = overwrite ? list : added.concat(existing);
          return fallbackWrite(merged).then(function (out) {
            return { imported: overwrite ? out.length : Math.min(added.length, out.length), mode: overwrite ? 'overwrite' : 'merge' };
          });
        });
      }
      return readAll(db).then(function (before) {
        return withStore(db, 'readwrite', function (store) {
          if (overwrite) {
            store.clear();
            list.forEach(function (record) { store.put(record); });
            return;
          }
          list.forEach(function (record) {
            var check = store.get(record.id);
            check.onsuccess = function () {
              if (check.result) return;
              store.put(record);
            };
          });
        }).then(function () {
          return readAll(db).then(function (after) {
            return {
              imported: overwrite ? list.length : after.length - before.length,
              mode: overwrite ? 'overwrite' : 'merge',
              total: after.length,
            };
          });
        });
      });
    });
  }

  function stats() {
    return listRecords({}).then(function (records) {
      var platforms = {};
      var tags = {};
      records.forEach(function (record) {
        platforms[record.platform] = (platforms[record.platform] || 0) + 1;
        record.tags.forEach(function (tag) {
          tags[tag] = (tags[tag] || 0) + 1;
        });
      });
      return { total: records.length, starred: records.filter(function (r) { return r.starred; }).length, platforms: platforms, tags: tags };
    });
  }

  // ---------- 跨对话合集 ----------
  function collectionHeading(record, index) {
    return '## ' + (index + 1) + '. ' + record.title + '\n\n> 来源：' + record.platform + ' · ' + record.time + (record.sourceUrl ? ' · ' + record.sourceUrl : '') + '\n';
  }

  function composeCollectionMarkdown(records, options) {
    var list = Array.isArray(records) ? records : [];
    var opts = options || {};
    var title = opts.title || 'ChatSavor 跨对话合集';
    var lines = ['# ' + title, '', '- 记录数：' + list.length, '- 导出时间：' + nowParts().time, ''];
    list.forEach(function (record, index) {
      lines.push(collectionHeading(record, index));
      lines.push(String(record.markdown || '').trim());
      lines.push('');
      lines.push('---');
      lines.push('');
    });
    return lines.join('\n');
  }

  function collectionIndex(records) {
    var list = Array.isArray(records) ? records : [];
    var lines = ['# 合集目录索引', '', '共 ' + list.length + ' 条记录', ''];
    list.forEach(function (record, index) {
      var name = pad(index + 1) + '_' + String(record.title || 'record').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 60) + '.md';
      lines.push('- [' + (index + 1) + '. ' + record.title + '](' + './' + encodeURIComponent(name).replace(/[()']/g, function (ch) { return '%' + ch.charCodeAt(0).toString(16).toUpperCase(); }) + ')');
      lines.push('  - 平台：' + record.platform + ' · 时间：' + record.time);
    });
    lines.push('');
    return { markdown: lines.join('\n'), entries: list.map(function (record, index) {
      var name = pad(index + 1) + '_' + String(record.title || 'record').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 60) + '.md';
      return { name: name, markdown: String(record.markdown || '') };
    }) };
  }

  function composeCollectionHtml(records, options) {
    var list = Array.isArray(records) ? records : [];
    var opts = options || {};
    var title = opts.title || 'ChatSavor 跨对话合集';
    var esc = function (value) {
      return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    };
    var body = list.map(function (record, index) {
      return '<section class="record"><h2>' + (index + 1) + '. ' + esc(record.title) + '</h2>'
        + '<p class="meta">来源：' + esc(record.platform) + ' · ' + esc(record.time) + (record.sourceUrl ? ' · ' + esc(record.sourceUrl) : '') + '</p>'
        + '<pre class="md">' + esc(record.markdown) + '</pre></section>';
    }).join('\n');
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + esc(title) + '</title>'
      + '<style>body{font-family:-apple-system,"Segoe UI","PingFang SC",sans-serif;max-width:860px;margin:40px auto;padding:0 20px;color:#1f2328;line-height:1.7}'
      + 'h1{font-size:26px}.record{border-top:1px solid #e6e8eb;padding-top:18px;margin-top:26px}.meta{color:#57606a;font-size:13px}'
      + 'pre.md{white-space:pre-wrap;word-break:break-word;background:#f6f8fa;padding:14px;border-radius:8px;font-size:13px}</style></head><body>'
      + '<h1>' + esc(title) + '</h1><p class="meta">共 ' + list.length + ' 条记录 · 导出于 ' + esc(nowParts().time) + '</p>'
      + body + '</body></html>';
  }

  var api = {
    DB_NAME: DB_NAME,
    STORE: STORE,
    LEGACY_KEY: LEGACY_KEY,
    LEGACY_LIMIT: LEGACY_LIMIT,
    MIGRATED_KEY: MIGRATED_KEY,
    open: openDb,
    isFallback: function () { return fallbackMode; },
    normalizeRecord: normalizeRecord,
    normalizeTags: normalizeTags,
    migrateLegacy: migrateLegacy,
    addRecord: addRecord,
    listRecords: listRecords,
    listAll: function () { return listRecords({}); },
    getRecord: getRecord,
    updateRecord: updateRecord,
    deleteRecord: deleteRecord,
    clearAll: clearAll,
    exportAll: exportAll,
    importRecords: importRecords,
    stats: stats,
    composeCollectionMarkdown: composeCollectionMarkdown,
    composeCollectionHtml: composeCollectionHtml,
    collectionIndex: collectionIndex,
    nowParts: nowParts,
  };

  try {
    globalThis.ChatSavorHistoryDB = api;
  } catch (ignored) {}
  if (typeof window !== 'undefined' && window) {
    window.ChatSavorHistoryDB = api;
  }
})();
