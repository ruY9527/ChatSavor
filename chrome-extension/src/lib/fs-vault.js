// ChatSavor — shared FileSystemDirectoryHandle store & writer (MV3).
// Exposed as globalThis.ChatSavorFsVault. Uses IndexedDB 'chatsavor_fs'.
(function () {
  'use strict';

  var DB = 'chatsavor_fs';
  var STORE = 'handles';
  var KEY = 'vaultRoot';

  function openDb() {
    return new Promise(function(resolve, reject) {
      if (typeof indexedDB === 'undefined') { reject(new Error('indexedDB unavailable')); return; }
      var req = indexedDB.open(DB, 1);
      req.onupgradeneeded = function() {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function() { resolve(req.result); };
      req.onerror = function() { reject(req.error || new Error('indexedDB open failed')); };
    });
  }

  function getDirectoryHandle() {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readonly');
        var req = tx.objectStore(STORE).get(KEY);
        req.onsuccess = function() { try { db.close(); } catch (ignored) {} resolve(req.result || null); };
        req.onerror = function() { try { db.close(); } catch (ignored) {} reject(req.error || new Error('read failed')); };
        tx.onabort = function() { try { db.close(); } catch (ignored) {} reject(tx.error || new Error('read aborted')); };
      });
    });
  }

  function saveDirectoryHandle(handle) {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(handle, KEY);
        tx.oncomplete = function() { try { db.close(); } catch (ignored) {} resolve(true); };
        tx.onerror = function() { try { db.close(); } catch (ignored) {} reject(tx.error || new Error('write failed')); };
        tx.onabort = function() { try { db.close(); } catch (ignored) {} reject(tx.error || new Error('write aborted')); };
      });
    });
  }

  function clearDirectoryHandle() {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(KEY);
        tx.oncomplete = function() { try { db.close(); } catch (ignored) {} resolve(true); };
        tx.onerror = function() { try { db.close(); } catch (ignored) {} reject(tx.error || new Error('delete failed')); };
        tx.onabort = function() { try { db.close(); } catch (ignored) {} reject(tx.error || new Error('delete aborted')); };
      });
    });
  }

  function safeSegments(subDir) {
    return String(subDir || '').split('/').filter(function(seg) {
      return seg && seg !== '..' && seg !== '.' && seg.indexOf('\\') === -1;
    });
  }

  function writeBytes(handle, name, data) {
    return handle.getFileHandle(name, { create: true }).then(function(fileHandle) {
      return fileHandle.createWritable().then(function(writable) {
        return writable.write(data).then(function() { return writable.close(); });
      });
    });
  }

  // Shared slug so a note and its assets never collide across repeated exports.
  function slugName(name) {
    return String(name || 'note').replace(/\.[^.]+$/, '').replace(/[^\w\u4e00-\u9fa5-]/g, '_') || 'note';
  }

  function prefixedAssetName(asset, index, slug) {
    return slug + '_' + String(asset && asset.name || ('fig_' + (index + 1) + '.png')).replace(/^.*\//, '');
  }

  // Rewrites every reference of one asset to its prefixed vault path.
  // Kept in one place so bundle writes and append writes stay consistent.
  function rewriteAssetPath(markdown, originalPath, prefixed) {
    var cleanOrig = String(originalPath || '').replace(/^\.\//, '');
    if (!cleanOrig) return String(markdown || '');
    var out = String(markdown || '').split('./' + cleanOrig).join('./assets/' + prefixed);
    var escaped = cleanOrig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return out.replace(new RegExp('(^|[(" \'\\n])' + escaped, 'g'), '$1./assets/' + prefixed);
  }

  // assets: [{ name, bytes (Uint8Array|ArrayBuffer|string), slug? }]
  function writeBundleToDirectory(rootHandle, subDir, mdFilename, mdContent, assets, noteSlug) {
    if (!rootHandle || typeof rootHandle.getDirectoryHandle !== 'function') return Promise.reject(new Error('no root handle'));
    var target = rootHandle;
    var nameParts = safeSegments(mdFilename);
    var leafName = nameParts.length ? nameParts.pop() : 'note.md';
    var segments = safeSegments(subDir).concat(nameParts);
    var chain = Promise.resolve(target);
    segments.forEach(function(seg) {
      chain = chain.then(function(dir) { return dir.getDirectoryHandle(seg, { create: true }); });
    });
    return chain.then(function(dir) {
      var slug = slugName(noteSlug || leafName);
      var rewritten = String(mdContent || '');
      var jobs = [];
      var assetsReady = Promise.resolve();
      if (assets && assets.length) {
        assetsReady = dir.getDirectoryHandle('assets', { create: true }).then(function(assetsDir) {
          return Promise.all(assets.map(function(asset, idx) {
            var prefixed = prefixedAssetName(asset, idx, slug);
            if (asset.originalPath) rewritten = rewriteAssetPath(rewritten, asset.originalPath, prefixed);
            return writeBytes(assetsDir, prefixed, asset.bytes);
          }));
        });
      }
      // Write the markdown only after asset paths have been rewritten.
      jobs.push(assetsReady.then(function() { return writeBytes(dir, leafName, rewritten); }));
      return Promise.all(jobs).then(function() { return { filename: leafName, assets: (assets || []).length }; });
    });
  }

  // files: [{ relativePath: 'assets/qa01_fig_01.png', data: Uint8Array|string }]
  // Every path segment passes the same traversal filter as writeBundleToDirectory.
  function writeBatchToDirectory(rootHandle, subDir, files) {
    if (!rootHandle || typeof rootHandle.getDirectoryHandle !== 'function') return Promise.reject(new Error('no root handle'));
    var list = (files || []).map(function(item) {
      var raw = String((item && item.relativePath) || '').replace(/\\/g, '/');
      var segments = safeSegments(raw);
      if (!segments.length) return null;
      return { segments: segments, data: item.data };
    }).filter(Boolean);
    if (!list.length) return Promise.resolve({ written: 0, files: [] });
    var chain = Promise.resolve(rootHandle);
    safeSegments(subDir).forEach(function(seg) {
      chain = chain.then(function(dir) { return dir.getDirectoryHandle(seg, { create: true }); });
    });
    return chain.then(function(base) {
      var written = [];
      var sequence = Promise.resolve();
      list.forEach(function(item) {
        sequence = sequence.then(function() {
          var name = item.segments[item.segments.length - 1];
          var walk = Promise.resolve(base);
          item.segments.slice(0, -1).forEach(function(seg) {
            walk = walk.then(function(dir) { return dir.getDirectoryHandle(seg, { create: true }); });
          });
          return walk.then(function(dir) { return writeBytes(dir, name, item.data); })
            .then(function() { written.push(item.segments.join('/')); });
        });
      });
      return sequence.then(function() { return { written: written.length, files: written }; });
    });
  }

  function resolveDirectory(rootHandle, subDir) {
    if (!rootHandle || typeof rootHandle.getDirectoryHandle !== 'function') {
      return Promise.reject(new Error('no root handle'));
    }
    var chain = Promise.resolve(rootHandle);
    safeSegments(subDir).forEach(function(seg) {
      chain = chain.then(function(dir) { return dir.getDirectoryHandle(seg, { create: true }); });
    });
    return chain;
  }

  function readFileText(dir, filename) {
    return dir.getFileHandle(filename, { create: false }).then(function(fileHandle) {
      return fileHandle.getFile();
    }).then(function(file) {
      return typeof file.text === 'function' ? file.text() : String(file._text || '');
    });
  }

  // Reads an existing note inside the vault; resolves null when it does not exist yet.
  function readDirectoryFile(rootHandle, subDir, filename) {
    var name = safeSegments(filename).slice(-1)[0];
    if (!name) return Promise.resolve(null);
    return resolveDirectory(rootHandle, subDir).then(function(dir) {
      return dir.getFileHandle(name, { create: false }).then(function(fileHandle) {
        return fileHandle.getFile();
      }).then(function(file) {
        return typeof file.text === 'function' ? file.text() : String(file._text || '');
      });
    }).catch(function() { return null; });
  }

  var FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

  // Drops a leading YAML frontmatter block so re-appending into the same note never
  // stacks `---title---` headers.
  function stripFrontmatter(text) {
    return String(text || '').replace(FRONTMATTER, '');
  }

  // appendToDirectoryFile: create the note when missing, otherwise append.
  // A duplicated YAML frontmatter on the incoming chunk is skipped when the target
  // note already carries frontmatter (or when the chunk is not the first content).
  function appendToDirectoryFile(rootHandle, subDir, filename, markdownChunk, separator) {
    var segments = safeSegments(filename);
    if (!segments.length) return Promise.reject(new Error('invalid filename'));
    var name = segments[segments.length - 1];
    var nested = segments.slice(0, -1).join('/');
    var targetDir = nested ? (safeSegments(subDir).concat(safeSegments(nested)).join('/')) : subDir;
    var joiner = separator == null ? '\n\n---\n\n' : String(separator);
    return resolveDirectory(rootHandle, targetDir).then(function(dir) {
      return readFileText(dir, name).then(function(existing) {
        return { dir: dir, existing: existing };
      }, function() {
        return { dir: dir, existing: null };
      });
    }).then(function(state) {
      var chunk = String(markdownChunk == null ? '' : markdownChunk);
      var created = state.existing === null || state.existing === undefined;
      var body;
      if (created) {
        body = chunk;
      } else {
        var previous = String(state.existing);
        var hasFrontmatter = FRONTMATTER.test(previous);
        var addition = hasFrontmatter ? stripFrontmatter(chunk).replace(/^\r?\n+/, '') : chunk;
        if (!previous) body = addition;
        else if (!addition) body = previous;
        else body = previous.replace(/\s+$/, '') + joiner + addition;
      }
      return writeBytes(state.dir, name, body).then(function() {
        return { created: created, filename: segments.join('/'), length: body.length, text: body };
      });
    });
  }

  // ---- multi-vault profiles -------------------------------------------------
  // Handles live under `vaultProfile:<id>` in the same store; the display list is kept
  // in chrome.storage.local['vaultProfilesMeta'] as [{ id, name, subDir }].

  var PROFILES_META_KEY = 'vaultProfilesMeta';

  function profileKey(id) {
    return 'vaultProfile:' + String(id == null ? '' : id);
  }

  function storageLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.local) return chrome.storage.local;
    } catch (ignored) {}
    return null;
  }

  function readMetaList() {
    var store = storageLocal();
    if (!store) return Promise.resolve(profilesMetaFallback.slice());
    return new Promise(function(resolve) {
      try {
        store.get(PROFILES_META_KEY, function(result) {
          var value = result && result[PROFILES_META_KEY];
          resolve(Array.isArray(value) ? value : []);
        });
      } catch (ignored) { resolve([]); }
    });
  }

  var profilesMetaFallback = [];

  function writeMetaList(list) {
    profilesMetaFallback = (list || []).slice();
    var store = storageLocal();
    if (!store) return Promise.resolve(true);
    return new Promise(function(resolve, reject) {
      var payload = {};
      payload[PROFILES_META_KEY] = profilesMetaFallback.slice();
      try {
        store.set(payload, function() {
          if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message || 'storage write failed'));
            return;
          }
          resolve(true);
        });
      } catch (err) { reject(err); }
    });
  }

  function readHandle(key) {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readonly');
        var req = tx.objectStore(STORE).get(key);
        req.onsuccess = function() { resolve(req.result || null); };
        req.onerror = function() { reject(req.error || new Error('read failed')); };
      });
    });
  }

  function writeHandle(key, handle) {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(handle, key);
        tx.oncomplete = function() { resolve(true); };
        tx.onerror = function() { reject(tx.error || new Error('write failed')); };
      });
    });
  }

  function deleteHandle(key) {
    return openDb().then(function(db) {
      return new Promise(function(resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(key);
        tx.oncomplete = function() { resolve(true); };
        tx.onerror = function() { reject(tx.error || new Error('delete failed')); };
      });
    });
  }

  function getVaultHandleById(id) {
    if (id == null || id === '') return getDirectoryHandle();
    return readHandle(profileKey(id)).catch(function() { return null; });
  }

  function listVaultProfiles() {
    return readMetaList().then(function(list) {
      return Promise.all(list.map(function(entry) {
        return getVaultHandleById(entry.id).then(function(handle) {
          return { id: entry.id, name: entry.name, subDir: entry.subDir || '', bound: !!handle };
        });
      }));
    });
  }

  function saveVaultProfile(id, name, handle, subDir) {
    var key = profileKey(id);
    if (!handle || typeof handle.getDirectoryHandle !== 'function') return Promise.reject(new Error('no vault handle'));
    return writeHandle(key, handle).then(function() {
      return readMetaList();
    }).then(function(list) {
      var next = list.filter(function(entry) { return entry.id !== id; });
      next.push({ id: id, name: String(name == null ? id : name), subDir: String(subDir == null ? '' : subDir) });
      return writeMetaList(next);
    }).then(function() { return { id: id, name: String(name == null ? id : name), subDir: String(subDir == null ? '' : subDir) }; });
  }

  function deleteVaultProfile(id) {
    return deleteHandle(profileKey(id)).then(function() { return readMetaList(); })
      .then(function(list) {
        return writeMetaList(list.filter(function(entry) { return entry.id !== id; }));
      }).then(function() { return true; });
  }

  // ---- write modes: create / append-daily / append-file ----------------------
  // Kept here (not in core.js) so the background worker and writer.html share the
  // exact same append semantics.

  var WRITE_MODES = ['create', 'append-daily', 'append-file'];

  function normalizeWriteMode(mode) {
    var value = String(mode == null ? '' : mode).trim();
    return WRITE_MODES.indexOf(value) === -1 ? 'create' : value;
  }

  function dateStamp(date) {
    var value = String(date == null ? '' : date).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    var now = new Date();
    function pad(n) { return n < 10 ? '0' + n : String(n); }
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  // Expands the only placeholders that make sense for a target filename.
  function expandFilenameTemplate(template, meta) {
    var vars = {
      date: dateStamp(meta && meta.date),
      title: String(meta && meta.title || 'AI Response'),
      platform: String(meta && meta.platform || 'AI'),
      platformId: String(meta && meta.platformId || 'ai'),
    };
    return String(template == null ? '' : template).replace(/\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*\}\}/g, function(match, key) {
      return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match;
    });
  }

  function writeAssetFiles(dir, assets, slug) {
    if (!assets || !assets.length) return Promise.resolve(0);
    return dir.getDirectoryHandle('assets', { create: true }).then(function(assetsDir) {
      return Promise.all(assets.map(function(asset, idx) {
        return writeBytes(assetsDir, prefixedAssetName(asset, idx, slug), asset.bytes);
      })).then(function() { return assets.length; });
    });
  }

  function assetsInto(markdown, assets, slug) {
    var out = String(markdown || '');
    (assets || []).forEach(function(asset, idx) {
      if (asset && asset.originalPath) out = rewriteAssetPath(out, asset.originalPath, prefixedAssetName(asset, idx, slug));
    });
    return out;
  }

  // options: {
  //   subDir, filename, markdown, assets,
  //   writeMode: 'create' | 'append-daily' | 'append-file',
  //   dailyFilename, appendFilename, dailySubDir, separator, meta
  // }
  // create       → one new note per export (legacy behaviour)
  // append-daily → append into `<dailySubDir>/<dailyFilename || {{date}}.md>`
  // append-file  → append into `<subDir>/<appendFilename || AI-Inbox.md>`
  function writeNoteToDirectory(rootHandle, options) {
    if (!rootHandle || typeof rootHandle.getDirectoryHandle !== 'function') return Promise.reject(new Error('no root handle'));
    var opts = options || {};
    var mode = normalizeWriteMode(opts.writeMode);
    var assets = opts.assets || [];
    var baseDir = opts.subDir || '';

    if (mode === 'create') {
      var slug = slugName(opts.filename);
      return writeBundleToDirectory(rootHandle, baseDir, opts.filename || 'note.md', opts.markdown, assets, opts.filename)
        .then(function(result) {
          return { mode: mode, created: true, appended: false, filename: result.filename, assets: result.assets, dir: baseDir };
        });
    }

    var appendName;
    var appendDir;
    if (mode === 'append-daily') {
      var dailySub = opts.dailySubDir == null ? baseDir : String(opts.dailySubDir);
      appendDir = safeSegments(dailySub).join('/');
      appendName = expandFilenameTemplate(opts.dailyFilename || '{{date}}.md', opts.meta);
    } else {
      appendDir = safeSegments(baseDir).join('/');
      appendName = expandFilenameTemplate(opts.appendFilename || 'AI-Inbox.md', opts.meta);
    }
    if (!safeSegments(appendName).length) appendName = 'AI-Inbox.md';

    var appendParts = safeSegments(appendName);
    var appendLeaf = appendParts.length ? appendParts.pop() : 'AI-Inbox.md';
    var effectiveAppendDir = safeSegments(appendDir).concat(appendParts).join('/');
    var noteSlug = slugName(appendLeaf);
    return resolveDirectory(rootHandle, effectiveAppendDir).then(function(dir) {
      // Assets land next to the anchor note even when appendName includes subdirs.
      return writeAssetFiles(dir, assets, noteSlug).then(function(count) {
        var chunk = assetsInto(opts.markdown, assets, noteSlug);
        return appendToDirectoryFile(rootHandle, effectiveAppendDir, appendLeaf, chunk, opts.separator).then(function(result) {
          return {
            mode: mode, created: result.created === true, appended: result.created !== true,
            filename: result.filename, assets: count, dir: effectiveAppendDir, length: result.length,
          };
        });
      });
    });
  }

  globalThis.ChatSavorFsVault = {
    getDirectoryHandle: getDirectoryHandle,
    saveDirectoryHandle: saveDirectoryHandle,
    clearDirectoryHandle: clearDirectoryHandle,
    writeBundleToDirectory: writeBundleToDirectory,
    writeBatchToDirectory: writeBatchToDirectory,
    writeNoteToDirectory: writeNoteToDirectory,
    readDirectoryFile: readDirectoryFile,
    appendToDirectoryFile: appendToDirectoryFile,
    stripFrontmatter: stripFrontmatter,
    listVaultProfiles: listVaultProfiles,
    saveVaultProfile: saveVaultProfile,
    deleteVaultProfile: deleteVaultProfile,
    getVaultHandleById: getVaultHandleById,
    normalizeWriteMode: normalizeWriteMode,
    expandFilenameTemplate: expandFilenameTemplate,
    safeSegments: safeSegments,
  };
})();
