// Restore already-open supported tabs after install/reload; never reload the web page.
if (typeof importScripts === 'function') importScripts('connection.js', 'lib/fs-vault.js', 'lib/basket-store.js', 'lib/highlight-store.js');
(function() {
  'use strict';
  var manifest = chrome.runtime.getManifest();
  var connection = ChatSavorConnection(chrome);
  var pending = new Map();
  var reports = new Map();
  // Single source of truth for supported hosts: the manifest content-script matches.
  var matches = (manifest.content_scripts && manifest.content_scripts[0] && manifest.content_scripts[0].matches) || [];

  function matchPatternToHost(pattern) {
    // Supports *://host/*, https://host/*, https://*.host/* patterns used by the manifest.
    try {
      var m = /^[a-z*]+:\/\/(\*\.|)([^/]+)\/\*$/i.exec(pattern);
      if (!m) return null;
      return { wildcard: m[1] === '*.', host: m[2].toLowerCase() };
    } catch (ignored) { return null; }
  }

  function isSupportedUrl(url) {
    try {
      var parsed = new URL(url);
      if (!/^https?:$/.test(parsed.protocol)) return false;
      var hostname = parsed.hostname.toLowerCase();
      return matches.some(function(pattern) {
        var rule = matchPatternToHost(pattern);
        if (!rule) return false;
        return rule.wildcard ? (hostname === rule.host || hostname.slice(-(rule.host.length + 1)) === '.' + rule.host) : hostname === rule.host;
      });
    } catch (ignored) { return false; }
  }

  function saveReport(tabId, report) {
    reports.set(tabId, report);
    try {
      if (chrome.storage && chrome.storage.session) {
        var key = 'report_' + tabId;
        var payload = {};
        payload[key] = report;
        chrome.storage.session.set(payload);
      }
    } catch (ignored) {}
  }

  function getReport(tabId, callback) {
    if (reports.has(tabId)) { callback(reports.get(tabId)); return; }
    try {
      if (chrome.storage && chrome.storage.session && chrome.storage.session.get) {
        var key = 'report_' + tabId;
        var payload = {};
        payload[key] = null;
        chrome.storage.session.get(payload, function(result) { callback(result && result[key] || null); });
        return;
      }
    } catch (ignored) {}
    callback(null);
  }

  function connectTab(tabId, force) {
    if (pending.has(tabId)) return pending.get(tabId);
    var job = (async function() {
      try {
        var response = await connection.connect(tabId, { force: force === true });
        saveReport(tabId, { ok: true, version: manifest.version, frameId: response.frameId, frames: response.frames });
      } catch (error) {
        var message = String(error.message || error).replace(/https?:\/\/[^\s"'<>]+/gi, function(url) {
          try { return new URL(url).origin + '/[redacted]'; } catch (ignored) { return '[redacted URL]'; }
        });
        saveReport(tabId, { ok: false, error: message });
      } finally { pending.delete(tabId); }
    })();
    pending.set(tabId, job);
    return job;
  }

  async function restoreOpenTabs(force) {
    try {
      var query = matches.length ? { url: matches } : {};
      var tabs = await chrome.tabs.query(query);
      await Promise.all(tabs.filter(function(tab) { return isSupportedUrl(tab.url) && !tab.discarded; }).map(function(tab) { return connectTab(tab.id, force === true); }));
    } catch (error) { console.warn('[ChatSavor] Could not restore open tabs:', error.message); }
  }

  chrome.runtime.onInstalled.addListener(function() {
    // Rebuild the selection menu on every install/update so ids never duplicate.
    ensureSelectionMenu();
    syncSidePanelBehavior();
    return restoreOpenTabs(true);
  });
  chrome.runtime.onStartup.addListener(function() {
    ensureSelectionMenu();
    syncSidePanelBehavior();
    return restoreOpenTabs(false);
  });
  chrome.tabs.onUpdated.addListener(function(tabId, change, tab) {
    if (change.status === 'complete' && isSupportedUrl(tab.url)) connectTab(tabId);
  });
  chrome.tabs.onRemoved.addListener(function(tabId) {
    reports.delete(tabId);
    try {
      if (chrome.storage && chrome.storage.session && chrome.storage.session.remove) chrome.storage.session.remove('report_' + tabId);
    } catch (ignored) {}
  });
  function toBase64(buffer) {
    var bytes = new Uint8Array(buffer);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  }

  function looksLikeImage(bytes, contentType) {
    if (/^image\//i.test(contentType || '')) return true;
    if (!bytes || bytes.length < 12) return false;
    // PNG / JPEG / GIF / WEBP / SVG (text) magic numbers.
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return true;
    if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return true;
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return true;
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return true;
    return false;
  }

  function fetchRemoteImage(url, sendResponse) {
    try {
      var parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        sendResponse({ ok: false, error: 'unsupported protocol' });
        return;
      }
      if (typeof fetch !== 'function') { sendResponse({ ok: false, error: 'fetch unavailable' }); return; }
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller ? setTimeout(function() { controller.abort(); }, 8000) : null;
      fetch(parsed.href, {
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined,
      }).then(function(response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        var contentType = ((response.headers && response.headers.get('content-type')) || '').split(';')[0].trim().toLowerCase();
        var len = parseInt(((response.headers && response.headers.get('content-length')) || '0'), 10) || 0;
        if (len > 15 * 1024 * 1024) throw new Error('image too large');
        return response.arrayBuffer().then(function(buffer) { return { buffer: buffer, contentType: contentType }; });
      }).then(function(result) {
        if (timer) clearTimeout(timer);
        if (!result.buffer || result.buffer.byteLength > 15 * 1024 * 1024) throw new Error('image too large');
        var bytes = new Uint8Array(result.buffer);
        if (!looksLikeImage(bytes, result.contentType)) throw new Error('not an image');
        var contentType = result.contentType;
        if (!/^image\//i.test(contentType)) {
          // Infer from magic bytes when the server sent a generic/wrong MIME.
          contentType = bytes[0] === 0x89 ? 'image/png' : (bytes[0] === 0xFF ? 'image/jpeg' :
            (bytes[0] === 0x47 ? 'image/gif' : (bytes[8] === 0x57 ? 'image/webp' : 'image/png')));
        }
        sendResponse({ ok: true, base64: toBase64(result.buffer), contentType: contentType });
      }).catch(function(error) {
        if (timer) clearTimeout(timer);
        sendResponse({ ok: false, error: String(error && error.message || error) });
      });
    } catch (error) {
      sendResponse({ ok: false, error: String(error && error.message || error) });
    }
  }

  function toBytes(b64) {
    if (!b64) return new Uint8Array(0);
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Shared permission gate for every vault write: silent when granted, else writer.html.
  // `vaultId` selects one of the multi-vault profiles; empty keeps the legacy root.
  function withVaultHandle(onGranted, onPrompt, vaultId) {
    var vault = globalThis.ChatSavorFsVault;
    if (!vault || typeof vault.getDirectoryHandle !== 'function') { onPrompt(); return; }
    var lookup = (vaultId && typeof vault.getVaultHandleById === 'function')
      ? vault.getVaultHandleById(vaultId)
      : vault.getDirectoryHandle();
    lookup.then(function(handle) {
      if (!handle || !handle.queryPermission) return null;
      return handle.queryPermission({ mode: 'readwrite' }).then(function(perm) {
        return perm === 'granted' ? handle : null;
      });
    }).then(function(handle) {
      if (!handle) { onPrompt(); return; }
      onGranted(handle);
    }).catch(function() { onPrompt(); });
  }

  function writeBatchToVault(message, sendResponse) {
    var vault = globalThis.ChatSavorFsVault;
    function promptUser() {
      var token = 'vault_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      try {
        if (chrome.storage && chrome.storage.session && chrome.storage.session.set) {
          var payload = {};
          payload[token] = {
            mode: 'batch', vaultId: message.vaultId || undefined, subDir: message.subDir || '',
            files: message.files || [],
          };
          chrome.storage.session.set(payload, function() {
            if (chrome.runtime && chrome.runtime.lastError) {
              sendResponse({ ok: false, error: chrome.runtime.lastError.message || 'storage quota exceeded' });
              return;
            }
            chrome.tabs.create({ url: chrome.runtime.getURL('src/export/writer.html?id=' + encodeURIComponent(token)) });
            sendResponse({ ok: true, mode: 'prompt', token: token });
          });
          return;
        }
      } catch (ignored) {}
      chrome.tabs.create({ url: chrome.runtime.getURL('src/export/writer.html?id=' + encodeURIComponent(token)) });
      sendResponse({ ok: true, mode: 'prompt', token: token });
    }
    withVaultHandle(function(handle) {
      var files = (message.files || []).map(function(file) {
        // Text payloads travel as data; binary payloads travel as base64.
        return { relativePath: file.relativePath, data: file.data !== undefined ? file.data : toBytes(file.base64) };
      });
      vault.writeBatchToDirectory(handle, message.subDir || '', files).then(function(result) {
        sendResponse({ ok: true, mode: 'silent', written: result.written, files: result.files });
      }).catch(function(error) { sendResponse({ ok: false, error: String(error && error.message || error) }); });
    }, promptUser, message.vaultId);
  }

  function saveToVault(message, sendResponse) {
    var vault = globalThis.ChatSavorFsVault;
    var writeMode = message.writeMode || 'create';
    function promptUser() {
      var token = 'vault_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      try {
        if (chrome.storage && chrome.storage.session && chrome.storage.session.set) {
          var payload = {};
          payload[token] = {
            vaultId: message.vaultId || undefined,
            subDir: message.subDir || '', filename: message.filename || 'note.md',
            markdown: message.markdown || '', assets: message.assets || [],
            writeMode: writeMode, dailySubDir: message.dailySubDir ? message.dailySubDir : undefined,
            appendFilename: message.appendFilename || '',
          };
          chrome.storage.session.set(payload, function() {
            if (chrome.runtime && chrome.runtime.lastError) {
              sendResponse({ ok: false, error: chrome.runtime.lastError.message || 'storage quota exceeded' });
              return;
            }
            chrome.tabs.create({ url: chrome.runtime.getURL('src/export/writer.html?id=' + encodeURIComponent(token)) });
            sendResponse({ ok: true, mode: 'prompt', token: token });
          });
          return;
        }
      } catch (ignored) {}
      chrome.tabs.create({ url: chrome.runtime.getURL('src/export/writer.html?id=' + encodeURIComponent(token)) });
      sendResponse({ ok: true, mode: 'prompt', token: token });
    }
    withVaultHandle(function(handle) {
      var assets = (message.assets || []).map(function(a) {
        return { name: a.name, bytes: toBytes(a.base64), mimeType: a.mimeType, originalPath: a.path };
      });
      var write = typeof vault.writeNoteToDirectory === 'function'
        ? vault.writeNoteToDirectory(handle, {
          subDir: message.subDir || '', filename: message.filename || 'note.md',
          markdown: message.markdown || '', assets: assets,
          writeMode: writeMode, dailySubDir: message.dailySubDir ? message.dailySubDir : undefined,
          appendFilename: message.appendFilename || '',
        })
        : vault.writeBundleToDirectory(handle, message.subDir || '', message.filename || 'note.md',
          message.markdown || '', assets, message.filename);
      write.then(function(result) {
        sendResponse({
          ok: true, mode: 'silent', filename: result.filename, assets: result.assets,
          appended: result.appended === true, created: result.created !== false,
        });
      }).catch(function(error) { sendResponse({ ok: false, error: String(error && error.message || error) }); });
    }, promptUser, message.vaultId);
  }

  chrome.runtime.onMessage.addListener(function(message, sender, sendResponse) {
    if (message && message.type === 'CHATSAVOR_SAVE_TO_VAULT') {
      saveToVault(message, sendResponse);
      return true;
    }
    if (message && message.type === 'CHATSAVOR_WRITE_VAULT_BATCH') {
      writeBatchToVault(message, sendResponse);
      return true;
    }
    if (message && message.type === 'CHATSAVOR_FETCH_IMAGE') {
      fetchRemoteImage(message.url, sendResponse);
      return true; // async channel
    }
    if (message && message.type === 'CHATSAVOR_OPEN_PRINT') {
      var token = 'print_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      function openPrintPage() {
        chrome.tabs.create({ url: chrome.runtime.getURL('src/export/print.html?id=' + encodeURIComponent(token)) });
        sendResponse({ ok: true, token: token });
      }
      try {
        if (chrome.storage && chrome.storage.session && chrome.storage.session.set) {
          var payload = {};
          payload[token] = message.payload || {};
          chrome.storage.session.set(payload, function() {
            if (chrome.runtime && chrome.runtime.lastError) {
              sendResponse({ ok: false, error: chrome.runtime.lastError.message || 'storage quota exceeded' });
              return;
            }
            openPrintPage();
          });
          return true; // channel stays open until the payload is persisted
        }
      } catch (ignored) {}
      openPrintPage();
      return true;
    }
    if (message && message.type === 'CHATSAVOR_CONNECTION_REPORT') {
      getReport(message.tabId, sendResponse);
      return true; // keep the message channel open for async storage.session reads
    }
    if (message && message.type === 'CHATSAVOR_HIGHLIGHTS_OP') {
      var hlStore = globalThis.ChatSavorHighlightStore;
      if (!hlStore) {
        sendResponse({ ok: false, handled: true, error: 'highlight store unavailable' });
        return true;
      }
      var op = String(message.op || '');
      var hpPayload = message.payload || {};
      var opPromise;
      if (op === 'add') {
        opPromise = hlStore.add(hpPayload.record);
      } else if (op === 'update') {
        opPromise = hlStore.update(hpPayload.id, hpPayload.patch);
      } else if (op === 'remove') {
        opPromise = hlStore.remove(hpPayload.id);
      } else if (op === 'clearByUrl') {
        opPromise = hlStore.clearByUrl(hpPayload.urlHash);
      } else if (op === 'importRecords') {
        opPromise = hlStore.importRecords(hpPayload.incoming, hpPayload.mode);
      } else {
        sendResponse({ ok: false, handled: true, error: 'unknown highlight op: ' + op });
        return true;
      }
      Promise.resolve(opPromise).then(function(result) {
        sendResponse({ ok: true, handled: true, result: result });
      }).catch(function(err) {
        sendResponse({
          ok: false,
          handled: true,
          error: String((err && err.message) || err),
          code: err && err.code ? String(err.code) : undefined,
        });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_BASKET_ADD') {
      var store = globalThis.ChatSavorBasketStore;
      if (!store || typeof store.addItem !== 'function') {
        sendResponse({ ok: false, error: 'basket store unavailable' });
        return true;
      }
      var item = Object.assign({}, message.item || {});
      if (sender && sender.tab) {
        if (!item.tabId && typeof sender.tab.id === 'number') item.tabId = sender.tab.id;
        if (!item.sourceUrl && sender.tab.url) item.sourceUrl = sender.tab.url;
        if (!item.title && sender.tab.title) item.title = sender.tab.title;
      }
      store.addItem(item, message.basketId).then(function(res) {
        sendResponse(res);
      }).catch(function(err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_BASKET_CAPTURE_ACTIVE') {
      captureTabToBasket(message.tabId, message.captureMode || 'latest', message.basketId).then(function(res) {
        sendResponse(res);
      }).catch(function(err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_BASKET_CAPTURE_ALL') {
      (async function() {
        var tabs = await chrome.tabs.query({ currentWindow: true });
        var captured = 0;
        var skipped = 0;
        for (var i = 0; i < (tabs || []).length; i++) {
          var t = tabs[i];
          if (!t || !t.id || !/^https?:\/\//.test(t.url || '')) { skipped += 1; continue; }
          try {
            var res = await captureTabToBasket(t.id, 'latest', message.basketId);
            if (res && res.ok) captured += 1;
            else skipped += 1;
          } catch (ignored) {
            skipped += 1;
          }
        }
        return { ok: true, capturedCount: captured, skippedCount: skipped };
      })().then(sendResponse).catch(function(err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_OPEN_OPTIONS') {
      try {
        var tabHash = message.tab ? ('#' + String(message.tab).replace(/[^a-z0-9_-]/gi, '')) : '';
        if (chrome.tabs && typeof chrome.tabs.create === 'function' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
          chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html' + tabHash) });
          sendResponse({ ok: true });
          return false;
        }
        if (chrome.runtime && typeof chrome.runtime.openOptionsPage === 'function') {
          chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          return false;
        }
      } catch (err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
        return false;
      }
      sendResponse({ ok: false, error: 'OPTIONS_UNAVAILABLE' });
      return false;
    }
    if (message && message.type === 'CHATSAVOR_OPEN_SIDEPANEL') {
      openSidePanelForWindow(message.windowId, message.tabId).then(function(res) {
        sendResponse(res);
      }).catch(function(err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_SET_SIDEPANEL_BEHAVIOR') {
      applySidePanelBehavior(message.openOnActionClick === true).then(function(ok) {
        sendResponse({ ok: ok });
      });
      return true;
    }
    if (message && message.type === 'CHATSAVOR_START_HANDOFF') {
      var hp = message.payload || {};
      var targetUrl = String(hp.targetUrl || '');
      if (!/^https:\/\//i.test(targetUrl)) {
        sendResponse({ ok: false, error: 'Invalid target URL' });
        return true;
      }
      var token = 'handoff_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
      var expiresAt = Date.now() + 120000;
      var targetHost = '';
      try { targetHost = new URL(targetUrl).hostname.toLowerCase(); } catch (ignored) {}
      var aliasHosts = [];
      if (Array.isArray(hp.targetHosts)) {
        hp.targetHosts.forEach(function(h) {
          var clean = String(h || '').trim().toLowerCase();
          if (clean && aliasHosts.indexOf(clean) === -1) aliasHosts.push(clean);
        });
      }
      if (targetHost && aliasHosts.indexOf(targetHost) === -1) aliasHosts.push(targetHost);
      var record = {
        token: token,
        targetPlatform: String(hp.targetPlatform || ''),
        targetLabel: String(hp.targetLabel || ''),
        targetHost: targetHost,
        targetHosts: aliasHosts,
        sourcePlatform: String(hp.sourcePlatform || 'AI'),
        turnCount: Number(hp.turnCount || 0),
        title: String(hp.title || ''),
        promptText: String(hp.promptText || ''),
        mode: hp.mode === 'file' ? 'file' : 'text',
        filename: String(hp.filename || ''),
        fileInstruction: String(hp.fileInstruction || ''),
        expiresAt: expiresAt,
      };
      var storeArea = (chrome.storage && chrome.storage.session) ? chrome.storage.session : null;
      if (!storeArea) {
        sendResponse({ ok: false, error: 'storage.session unavailable' });
        return true;
      }
      var createTab = function(tab) {
        if (chrome.runtime && chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        if (!tab || typeof tab.id !== 'number') {
          sendResponse({ ok: false, error: 'Failed to open target tab' });
          return;
        }
        var tabKey = 'cs_handoff_tab_' + tab.id;
        var obj = {};
        obj[tabKey] = record;
        // Write session token BEFORE navigating away from about:blank to avoid receiver race.
        storeArea.set(obj, function() {
          if (chrome.runtime && chrome.runtime.lastError) {
            sendResponse({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          if (typeof chrome.tabs.update === 'function') {
            chrome.tabs.update(tab.id, { url: targetUrl }, function() {
              if (chrome.runtime && chrome.runtime.lastError) {
                sendResponse({ ok: false, error: chrome.runtime.lastError.message });
                return;
              }
              sendResponse({ ok: true, tabId: tab.id, token: token, expiresAt: expiresAt });
            });
          } else {
            sendResponse({ ok: true, tabId: tab.id, token: token, expiresAt: expiresAt });
          }
        });
      };
      try {
        chrome.tabs.create({ url: typeof chrome.tabs.update === 'function' ? 'about:blank' : targetUrl }, createTab);
      } catch (err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      }
      return true;
    }
    if (message && message.type === 'CHATSAVOR_CONSUME_HANDOFF') {
      var senderTabId = (sender && sender.tab && typeof sender.tab.id === 'number') ? sender.tab.id : null;
      var sessionArea = (chrome.storage && chrome.storage.session) ? chrome.storage.session : null;
      if (senderTabId === null || !sessionArea) {
        sendResponse({ ok: false, payload: null });
        return true;
      }
      var consumeKey = 'cs_handoff_tab_' + senderTabId;
      var reqHost = String((message && message.host) || '').toLowerCase();
      sessionArea.get([consumeKey], function(items) {
        var rec = items && items[consumeKey];
        if (!rec || (rec.expiresAt && Date.now() > rec.expiresAt)) {
          sessionArea.remove([consumeKey], function() {
            sendResponse({ ok: false, expired: !!rec, payload: null });
          });
          return;
        }
        // Keep token alive during SSO/login redirects until tab lands on target host (or any configured alias host).
        if (reqHost && (rec.targetHost || (Array.isArray(rec.targetHosts) && rec.targetHosts.length))) {
          var allowedHosts = Array.isArray(rec.targetHosts) && rec.targetHosts.length ? rec.targetHosts.slice() : [];
          if (rec.targetHost && allowedHosts.indexOf(rec.targetHost) === -1) allowedHosts.push(rec.targetHost);
          var hostMatch = allowedHosts.some(function(h) {
            var targetH = String(h || '').toLowerCase();
            if (!targetH) return false;
            var baseHost = targetH.replace(/^www\./, '');
            return reqHost === targetH || reqHost === baseHost || reqHost.endsWith('.' + baseHost);
          });
          if (!hostMatch) {
            sendResponse({ ok: false, waitingForTarget: true, payload: null });
            return;
          }
        }
        sessionArea.remove([consumeKey], function() {
          sendResponse({ ok: true, payload: rec });
        });
      });
      return true;
    }
    if (message.type === 'CHATSAVOR_INJECT_MODULES') {
      var allowed = {
        'src/lib/zip.js': true,
        'src/lib/omml.js': true,
        'src/lib/docx-builder.js': true,
        'src/lib/pptx-builder.js': true,
        'src/lib/epub-builder.js': true,
        'src/lib/slides-builder.js': true,
        'src/lib/latex-builder.js': true,
        'src/lib/syntax-highlight.js': true,
        'src/lib/wechat-formatter.js': true,
        'src/lib/social-formatter.js': true,
        'src/lib/anki-builder.js': true,
        'src/lib/digest-report.js': true,
        'src/lib/card-image.js': true,
        'src/lib/knowledge-graph.js': true,
        'src/lib/local-rag.js': true,
        'src/lib/eco-pack.js': true,
        'src/lib/local-ai.js': true,
        'src/lib/scholar-tools.js': true,
        'src/lib/dev-hub.js': true,
        'src/lib/logseq-builder.js': true,
        'src/lib/research-enhancer.js': true,
        'src/lib/platform-health.js': true,
        'src/lib/workflow-engine.js': true,
        'src/lib/unified-search.js': true,
        'src/lib/rule-share.js': true,
        'src/lib/smart-collections.js': true,
        'src/lib/srs-review.js': true,
        'src/lib/prompt-library.js': true,
        'src/lib/kb-health.js': true,
        'src/lib/ai-pptx.js': true,
        'src/content/modal-ai-pptx.js': true
      };
      var requested = Array.isArray(message.files) ? message.files.filter(function(f) { return allowed[f]; }) : [];
      var targetTabId = sender && sender.tab && sender.tab.id;
      if (!targetTabId || !requested.length || !chrome.scripting || typeof chrome.scripting.executeScript !== 'function') {
        sendResponse({ ok: false, error: 'INVALID_INJECT_REQUEST' });
        return false;
      }
      var target = { tabId: targetTabId };
      if (sender && sender.frameId != null) target.frameIds = [sender.frameId];
      chrome.scripting.executeScript({ target: target, files: requested }).then(function() {
        sendResponse({ ok: true, injected: requested });
      }).catch(function(err) {
        sendResponse({ ok: false, error: String(err && err.message || err) });
      });
      return true;
    }
  });

  // ── Phase 6: global shortcuts + selection context menu + Side Panel ──
  // Both surfaces dispatch the very same content-script commands the popup uses, so
  // there is exactly one conversion path and one error path.
  var COMMAND_MAP = { 'convert-latest': 'LATEST', 'open-multi-qa': 'OPEN_MULTI_QA', 'toggle-minimap': 'TOGGLE_MINIMAP' };
  var SELECTION_MENU_ID = 'chatsavor-convert-selection';
  var SELECTION_COPY_MD_MENU_ID = 'chatsavor-copy-selection-md';
  var BASKET_MENU_ID = 'chatsavor-add-to-basket';
  var AI_PPTX_MENU_ID = 'chatsavor-ai-pptx-selection';

  function applySidePanelBehavior(openOnActionClick) {
    try {
      if (chrome.sidePanel && typeof chrome.sidePanel.setPanelBehavior === 'function') {
        return Promise.resolve(chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: openOnActionClick === true }))
          .then(function() { return true; })
          .catch(function() { return false; });
      }
    } catch (ignored) {}
    return Promise.resolve(false);
  }

  function syncSidePanelBehavior() {
    try {
      if (!chrome.storage || !chrome.storage.local || !chrome.storage.local.get) return;
      chrome.storage.local.get('prefs', function(res) {
        var parsed = {};
        try { parsed = typeof res.prefs === 'string' ? (JSON.parse(res.prefs || '{}') || {}) : (res.prefs || {}); } catch (ignored) {}
        applySidePanelBehavior(parsed.sidePanelActionClick === true);
      });
    } catch (ignored) {}
  }

  async function openSidePanelForWindow(windowId, tabId) {
    if (!chrome.sidePanel || typeof chrome.sidePanel.open !== 'function') {
      return { ok: false, error: '当前浏览器版本不支持 Chrome Side Panel API。' };
    }
    var targetWin = windowId;
    if (!targetWin) {
      var tab = await activeTab();
      targetWin = tab && tab.windowId;
      if (!tabId && tab) tabId = tab.id;
    }
    if (!targetWin && !tabId) return { ok: false, error: '未找到可打开侧边栏的窗口。' };
    await chrome.sidePanel.open(targetWin ? { windowId: targetWin } : { tabId: tabId });
    return { ok: true };
  }

  async function captureTabToBasket(explicitTabId, captureMode, basketId) {
    var store = globalThis.ChatSavorBasketStore;
    if (!store || typeof store.addItem !== 'function') return { ok: false, error: '知识篮模块未加载。' };
    var tab = null;
    if (explicitTabId && chrome.tabs && typeof chrome.tabs.get === 'function') {
      try { tab = await chrome.tabs.get(explicitTabId); } catch (ignored) {}
    }
    if (!tab) tab = await activeTab();
    if (!tab || !tab.id || !/^https?:\/\//.test(tab.url || '')) {
      return { ok: false, error: '请先切换到支持的 AI 对话网页再抓取。' };
    }
    var cmd = captureMode === 'selection'
      ? 'CAPTURE_SELECTION_FOR_BASKET'
      : (captureMode === 'digest' ? 'CAPTURE_DIGEST_FOR_BASKET' : 'CAPTURE_LATEST_FOR_BASKET');
    var response = await connection.connect(tab.id, { command: cmd, force: captureMode === 'selection' });
    if (!response || !response.ok || !response.captured || !response.captured.markdown) {
      return { ok: false, error: (response && response.error) || '未提取到可收入知识篮的内容。' };
    }
    var item = Object.assign({}, response.captured, {
      tabId: tab.id,
      sourceUrl: response.captured.sourceUrl || tab.url || '',
      title: response.captured.title || tab.title || '未命名回答',
    });
    return store.addItem(item, basketId);
  }

  function activeTab() {
    return chrome.tabs.query({ active: true, currentWindow: true }).then(function(tabs) {
      return (tabs && tabs[0]) || null;
    });
  }

  // Runs one command against a tab; resolves a compact report instead of throwing so
  // the service worker never surfaces an unhandled rejection.
  async function dispatchCommand(tabId, command, options) {
    var opts = options || {};
    if (!tabId) return { ok: false, error: 'no active tab' };
    try {
      var response = await connection.connect(tabId, { command: command, force: opts.force === true });
      saveReport(tabId, { ok: true, version: manifest.version, command: command, frameId: response.frameId, frames: response.frames });
      return { ok: true, command: command, response: response };
    } catch (error) {
      var message = String(error && error.message || error);
      // Same URL redaction rule as connectTab(): never leak full page URLs into storage.
      message = message.replace(/https?:\/\/[^\s"'<>]+/gi, function(url) {
        try { return new URL(url).origin + '/[redacted]'; } catch (ignored) { return '[redacted URL]'; }
      });
      saveReport(tabId, { ok: false, error: message, command: command });
      return { ok: false, command: command, error: message };
    }
  }

  function ensureSelectionMenu() {
    if (!chrome.contextMenus || typeof chrome.contextMenus.create !== 'function') return;
    // removeAll first so reloads never accumulate duplicate menu entries.
    if (typeof chrome.contextMenus.removeAll === 'function') {
      try { chrome.contextMenus.removeAll(function() { createSelectionMenu(); }); return; } catch (ignored) {}
    }
    createSelectionMenu();
  }

  function parsePrefsValue(raw) {
    if (!raw) return {};
    if (typeof raw === 'object') return raw;
    try { return JSON.parse(String(raw)) || {}; } catch (ignored) { return {}; }
  }

  function createSelectionMenu() {
    try {
      chrome.contextMenus.create({
        id: SELECTION_COPY_MD_MENU_ID,
        title: '复制选中内容为 Markdown',
        contexts: ['selection'],
      }, function() { void chrome.runtime.lastError; });
      chrome.contextMenus.create({
        id: SELECTION_MENU_ID,
        title: '使用 ChatSavor 转换选中内容',
        contexts: ['selection'],
      }, function() { void chrome.runtime.lastError; });
      chrome.contextMenus.create({
        id: BASKET_MENU_ID,
        title: '将选中内容收入 ChatSavor 知识篮',
        contexts: ['selection'],
      }, function() { void chrome.runtime.lastError; });
      chrome.contextMenus.create({
        id: AI_PPTX_MENU_ID,
        title: '使用 ChatSavor AI 生成 PPT',
        contexts: ['selection'],
      }, function() { void chrome.runtime.lastError; });
      if (chrome.storage && chrome.storage.local && typeof chrome.storage.local.get === 'function') {
        chrome.storage.local.get(['prefs'], function(res) {
          var parsedPrefs = parsePrefsValue(res && res.prefs);
          var workflows = Array.isArray(parsedPrefs.customWorkflows) ? parsedPrefs.customWorkflows.slice(0, 3) : [];
          workflows.forEach(function(wf, idx) {
            if (!wf || !wf.name) return;
            try {
              chrome.contextMenus.create({
                id: 'chatsavor-wf-' + idx,
                title: '工作流：' + String(wf.name).slice(0, 30),
                contexts: ['page', 'selection'],
              }, function() { void chrome.runtime.lastError; });
            } catch (ignored) {}
          });
        });
      }
    } catch (ignored) {}
  }

  if (chrome.commands && chrome.commands.onCommand && chrome.commands.onCommand.addListener) {
    chrome.commands.onCommand.addListener(function(command) {
      if (command === 'open-sidepanel') {
        openSidePanelForWindow().catch(function(error) {
          console.warn('[ChatSavor] open-sidepanel failed:', String(error && error.message || error));
        });
        return;
      }
      var mapped = COMMAND_MAP[command];
      if (!mapped) return;
      if (command === 'convert-latest' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
        chrome.storage.local.get('prefs', function(res) {
          var parsed = {};
          try { parsed = typeof res.prefs === 'string' ? (JSON.parse(res.prefs || '{}') || {}) : (res.prefs || {}); } catch (ignored) {}
          var action = parsed.quickHotkeyAction || 'preview';
          activeTab().then(function(tab) {
            if (!tab) return null;
            if (action === 'basket') return captureTabToBasket(tab.id, 'latest');
            if (action === 'clean-copy') return dispatchCommand(tab.id, 'LATEST_CLEAN_COPY', { force: false });
            if (action === 'save-vault') return dispatchCommand(tab.id, 'LATEST_SAVE_VAULT', { force: false });
            return dispatchCommand(tab.id, 'LATEST', { force: false });
          }).catch(function(error) { console.warn('[ChatSavor] shortcut failed:', String(error && error.message || error)); });
        });
        return;
      }
      activeTab().then(function(tab) {
        if (!tab) return null;
        return dispatchCommand(tab.id, mapped, { force: mapped === 'OPEN_MULTI_QA' });
      }).catch(function(error) { console.warn('[ChatSavor] shortcut failed:', String(error && error.message || error)); });
    });
  }

  if (chrome.contextMenus && chrome.contextMenus.onClicked && chrome.contextMenus.onClicked.addListener) {
    chrome.contextMenus.onClicked.addListener(function(info, tab) {
      if (!info) return;
      var tabId = tab && tab.id;
      if (typeof info.menuItemId === 'string' && info.menuItemId.indexOf('chatsavor-wf-') === 0) {
        var cmd = (info.selectionText && String(info.selectionText).trim()) ? 'SELECTION' : 'LATEST';
        dispatchCommand(tabId, cmd, { force: true }).catch(function(error) {
          console.warn('[ChatSavor] workflow context menu failed:', String(error && error.message || error));
        });
        return;
      }
      if (info.menuItemId === AI_PPTX_MENU_ID) {
        var selectedText = String(info.selectionText || '').trim();
        if (!tabId || !selectedText || !chrome.scripting || typeof chrome.scripting.executeScript !== 'function') return;
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          files: [
            'src/lib/zip.js',
            'src/lib/pptx-builder.js',
            'src/lib/slides-builder.js',
            'src/lib/local-ai.js',
            'src/lib/ai-pptx.js',
            'src/content/modal-ai-pptx.js'
          ]
        }).then(function() {
          return new Promise(function(resolve) {
            if (chrome.storage && chrome.storage.local && typeof chrome.storage.local.get === 'function') {
              chrome.storage.local.get(['prefs'], function(res) {
                var parsedPrefs = parsePrefsValue(res && res.prefs);
                resolve(parsedPrefs.localAi || { enabled: false });
              });
            } else {
              resolve({ enabled: false });
            }
          });
        }).then(function(aiCfg) {
          return chrome.scripting.executeScript({
            target: { tabId: tabId },
            func: function(text, title, cfg) {
              if (window.ChatSavorAiPptxModal && typeof window.ChatSavorAiPptxModal.open === 'function') {
                window.ChatSavorAiPptxModal.open(text, { title: title || '选中内容演示文稿', aiConfig: cfg || { enabled: false } });
              }
            },
            args: [selectedText, (tab && tab.title) || '选中内容演示文稿', aiCfg]
          });
        }).catch(function(error) {
          console.warn('[ChatSavor] AI PPT context menu failed:', String(error && error.message || error));
        });
        return;
      }
      if (info.menuItemId === BASKET_MENU_ID) {
        captureTabToBasket(tabId, 'selection').then(function(res) {
          if (res && res.ok) return;
          var fallbackText = info.selectionText && String(info.selectionText).trim();
          var store = globalThis.ChatSavorBasketStore;
          if (fallbackText && store && typeof store.addItem === 'function') {
            var host = 'Web';
            try { host = new URL(tab && tab.url || '').hostname || 'Web'; } catch (ignored) {}
            return store.addItem({
              platform: host,
              title: (tab && tab.title) || '选中片段',
              sourceUrl: (tab && tab.url) || '',
              tabId: tabId || null,
              markdown: fallbackText,
              captureType: 'selection',
            });
          }
        }).catch(function(error) {
          console.warn('[ChatSavor] basket context menu failed:', String(error && error.message || error));
        });
        return;
      }
      if (info.menuItemId === SELECTION_COPY_MD_MENU_ID) {
        dispatchCommand(tabId, 'SELECTION_COPY_MD', { force: true }).catch(function(error) {
          console.warn('[ChatSavor] copy selection md failed:', String(error && error.message || error));
        });
        return;
      }
      if (info.menuItemId !== SELECTION_MENU_ID) return;
      // The click itself grants activeTab, so force-inject the content scripts on pages
      // outside the static match list before dispatching the selection conversion.
      dispatchCommand(tabId, 'SELECTION', { force: true }).catch(function(error) {
        console.warn('[ChatSavor] context menu failed:', String(error && error.message || error));
      });
    });
  }

  if (chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
    chrome.storage.onChanged.addListener(function(changes, area) {
      if (area !== 'local' || !changes || !changes.prefs) return;
      var next = changes.prefs.newValue;
      var parsed = {};
      try { parsed = typeof next === 'string' ? (JSON.parse(next || '{}') || {}) : (next || {}); } catch (ignored) {}
      applySidePanelBehavior(parsed.sidePanelActionClick === true);
    });
  }
})();
