// On-demand module loader for heavy ChatSavor exporters.
// Validates module keys against a strict static whitelist before requesting injection.
(function (root) {
  'use strict';

  var MODULE_MAP = {
    docx: { global: 'ChatSavorDocx', files: ['src/lib/zip.js', 'src/lib/omml.js', 'src/lib/docx-builder.js'] },
    pptx: { global: 'ChatSavorPptx', files: ['src/lib/zip.js', 'src/lib/pptx-builder.js'] },
    epub: { global: 'ChatSavorEpub', files: ['src/lib/zip.js', 'src/lib/epub-builder.js'] },
    slides: { global: 'ChatSavorSlides', files: ['src/lib/slides-builder.js'] },
    latex: { global: 'ChatSavorLatex', files: ['src/lib/latex-builder.js'] },
    wechat: { global: 'ChatSavorWeChat', files: ['src/lib/syntax-highlight.js', 'src/lib/wechat-formatter.js'] },
    card: { global: 'ChatSavorCardImage', files: ['src/lib/card-image.js'] }
  };

  function getAllowedFiles() {
    var set = {};
    Object.keys(MODULE_MAP).forEach(function (k) {
      MODULE_MAP[k].files.forEach(function (f) { set[f] = true; });
    });
    return Object.keys(set);
  }

  function resolveFiles(moduleKeys) {
    var keys = Array.isArray(moduleKeys) ? moduleKeys : [moduleKeys];
    var seen = {};
    var files = [];
    keys.forEach(function (key) {
      var spec = MODULE_MAP[key];
      if (!spec) return;
      if (spec.global && root && root[spec.global]) return;
      spec.files.forEach(function (file) {
        if (seen[file]) return;
        seen[file] = true;
        files.push(file);
      });
    });
    return files;
  }

  function ensureLoaded(moduleKeys, sender) {
    var files = resolveFiles(moduleKeys);
    if (!files.length) {
      return Promise.resolve({ ok: true, injected: [] });
    }
    var sendFn = sender;
    if (typeof sendFn !== 'function') {
      var api = (root && root.chrome && root.chrome.runtime) ? root.chrome.runtime : null;
      if (!api || typeof api.sendMessage !== 'function') {
        return Promise.resolve({ ok: false, injected: [], error: 'RUNTIME_UNAVAILABLE' });
      }
      sendFn = function (msg) {
        return new Promise(function (resolve) {
          api.sendMessage(msg, function (res) { resolve(res); });
        });
      };
    }
    return Promise.resolve(sendFn({ type: 'CHATSAVOR_INJECT_MODULES', files: files })).then(function (res) {
      return res && res.ok ? { ok: true, injected: files } : { ok: false, injected: [], error: (res && res.error) || 'INJECT_FAILED' };
    }).catch(function (err) {
      return { ok: false, injected: [], error: String(err && err.message || err) };
    });
  }

  root.ChatSavorLazyLoader = {
    MODULE_MAP: MODULE_MAP,
    getAllowedFiles: getAllowedFiles,
    resolveFiles: resolveFiles,
    ensureLoaded: ensureLoaded
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
