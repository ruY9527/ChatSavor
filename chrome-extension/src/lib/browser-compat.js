// Cross-browser MV3 compatibility helpers (Chrome / Edge / Arc / Brave / Firefox).
// Zero-dependency, offline-first, safe to load in content scripts, extension pages, and JSDOM.
(function (root) {
  'use strict';

  function getRuntimeApi() {
    if (typeof root !== 'undefined' && root.chrome && root.chrome.runtime) return root.chrome;
    if (typeof root !== 'undefined' && root.browser && root.browser.runtime) return root.browser;
    if (typeof globalThis !== 'undefined' && globalThis.chrome && globalThis.chrome.runtime) return globalThis.chrome;
    if (typeof globalThis !== 'undefined' && globalThis.browser && globalThis.browser.runtime) return globalThis.browser;
    return null;
  }

  function detectBrowser(uaInput) {
    var ua = '';
    if (typeof uaInput === 'string') {
      ua = uaInput;
    } else if (root && root.navigator && typeof root.navigator.userAgent === 'string') {
      ua = root.navigator.userAgent;
    } else if (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string') {
      ua = navigator.userAgent;
    }
    var lower = ua.toLowerCase();
    if (lower.includes('firefox/')) return 'firefox';
    if (lower.includes('edg/')) return 'edge';
    if (lower.includes('brave/')) return 'brave';
    if (lower.includes('opr/') || lower.includes('opera/')) return 'opera';
    if (lower.includes('chrome/') || lower.includes('chromium/')) return 'chrome';
    return 'unknown';
  }

  function hasSidePanel(apiInput) {
    var api = apiInput || getRuntimeApi();
    return Boolean(api && api.sidePanel && typeof api.sidePanel.open === 'function');
  }

  function hasSidebarAction(apiInput) {
    var api = apiInput || getRuntimeApi();
    return Boolean(api && api.sidebarAction && typeof api.sidebarAction.open === 'function');
  }

  function hasFileSystemAccess(winInput) {
    var win = winInput || root;
    return Boolean(win && typeof win.showDirectoryPicker === 'function');
  }

  function hasDownloads(apiInput) {
    var api = apiInput || getRuntimeApi();
    return Boolean(api && api.downloads && typeof api.downloads.download === 'function');
  }

  function hasClipboardImage(winInput) {
    var win = winInput || root;
    return Boolean(
      win &&
      win.navigator &&
      win.navigator.clipboard &&
      typeof win.navigator.clipboard.write === 'function' &&
      typeof win.ClipboardItem === 'function'
    );
  }

  function getCapabilities(options) {
    var opts = options || {};
    var api = opts.api || getRuntimeApi();
    var win = opts.win || root;
    var browser = detectBrowser(opts.userAgent);
    var fsAccess = hasFileSystemAccess(win);
    var sidePanel = hasSidePanel(api);
    var sidebarAction = hasSidebarAction(api);
    var downloads = hasDownloads(api);
    var clipboardImage = hasClipboardImage(win);

    return {
      browser: browser,
      sidePanel: sidePanel,
      sidebarAction: sidebarAction,
      hasAnySideBar: sidePanel || sidebarAction,
      fileSystemAccess: fsAccess,
      vaultFallback: fsAccess ? 'native' : (downloads ? 'downloads' : 'zip'),
      downloads: downloads,
      clipboardImage: clipboardImage
    };
  }

  function getVaultCapabilityHint(capsInput) {
    var caps = capsInput || getCapabilities();
    if (caps.fileSystemAccess) {
      return '当前浏览器支持原生本地目录授权（File System Access API），可直接静默写入 Obsidian / Logseq 本地库。';
    }
    if (caps.downloads) {
      return '当前浏览器不支持 showDirectoryPicker，本地库写入将自动降级为浏览器下载目录归档或离线 ZIP 打包。';
    }
    return '当前环境不支持本地目录直写，请使用 Markdown 或离线 ZIP 打包下载。';
  }

  function openSidePanel(tabId, apiInput) {
    var api = apiInput || getRuntimeApi();
    if (hasSidePanel(api)) {
      return Promise.resolve().then(function () {
        return api.sidePanel.open(tabId != null ? { tabId: tabId } : {});
      }).then(function () {
        return { ok: true, mode: 'sidePanel' };
      }).catch(function (err) {
        return { ok: false, mode: 'sidePanel', error: String(err && err.message || err) };
      });
    }
    if (hasSidebarAction(api)) {
      return Promise.resolve().then(function () {
        return api.sidebarAction.open();
      }).then(function () {
        return { ok: true, mode: 'sidebarAction' };
      }).catch(function (err) {
        return { ok: false, mode: 'sidebarAction', error: String(err && err.message || err) };
      });
    }
    return Promise.resolve({ ok: false, mode: 'unsupported', error: 'SIDE_PANEL_UNSUPPORTED' });
  }

  function sanitizeRelativeDownloadPath(filename) {
    var raw = String(filename || 'chatsavor-export.md').replace(/\\/g, '/');
    var parts = raw.split('/').map(function (seg) {
      var clean = seg.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
      if (!clean || clean === '.' || clean === '..') return '';
      return clean;
    }).filter(Boolean);
    return parts.length ? parts.join('/') : 'chatsavor-export.md';
  }

  function fallbackDownload(data, filename, mimeType, apiInput) {
    var api = apiInput || getRuntimeApi();
    var safeName = sanitizeRelativeDownloadPath(filename);
    var mime = mimeType || 'application/octet-stream';
    var blob = null;
    if (typeof Blob !== 'undefined') {
      blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    }

    if (hasDownloads(api) && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && blob) {
      var url = URL.createObjectURL(blob);
      return Promise.resolve().then(function () {
        return api.downloads.download({ url: url, filename: safeName, saveAs: false });
      }).then(function (downloadId) {
        setTimeout(function () {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }, 10000);
        return { ok: true, mode: 'downloads', filename: safeName, downloadId: downloadId };
      }).catch(function (err) {
        try { URL.revokeObjectURL(url); } catch (_) {}
        return { ok: false, mode: 'downloads', error: String(err && err.message || err) };
      });
    }

    if (root && root.document && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' && blob) {
      var anchorUrl = URL.createObjectURL(blob);
      var a = root.document.createElement('a');
      a.href = anchorUrl;
      a.download = safeName.split('/').pop() || 'chatsavor-export.md';
      a.style.display = 'none';
      (root.document.body || root.document.documentElement).appendChild(a);
      a.click();
      setTimeout(function () {
        try { a.remove(); } catch (_) {}
        try { URL.revokeObjectURL(anchorUrl); } catch (_) {}
      }, 1500);
      return Promise.resolve({ ok: true, mode: 'anchor', filename: a.download });
    }

    return Promise.resolve({ ok: false, mode: 'unsupported', error: 'DOWNLOAD_UNSUPPORTED' });
  }

  root.ChatSavorBrowserCompat = {
    getRuntimeApi: getRuntimeApi,
    detectBrowser: detectBrowser,
    hasSidePanel: hasSidePanel,
    hasSidebarAction: hasSidebarAction,
    hasFileSystemAccess: hasFileSystemAccess,
    hasDownloads: hasDownloads,
    hasClipboardImage: hasClipboardImage,
    getCapabilities: getCapabilities,
    getVaultCapabilityHint: getVaultCapabilityHint,
    openSidePanel: openSidePanel,
    sanitizeRelativeDownloadPath: sanitizeRelativeDownloadPath,
    fallbackDownload: fallbackDownload
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
