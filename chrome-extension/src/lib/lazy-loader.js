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
    wechat: { global: 'ChatSavorWechat', files: ['src/lib/syntax-highlight.js', 'src/lib/wechat-formatter.js'] },
    social: { global: 'ChatSavorSocial', files: ['src/lib/social-formatter.js'] },
    anki: { global: 'ChatSavorAnki', files: ['src/lib/anki-builder.js'] },
    digest: { global: 'ChatSavorDigest', files: ['src/lib/digest-report.js'] },
    card: { global: 'ChatSavorCardImage', files: ['src/lib/card-image.js'] },
    'knowledge-graph': { global: 'ChatSavorKnowledgeGraph', files: ['src/lib/knowledge-graph.js'] },
    'local-rag': { global: 'ChatSavorLocalRag', files: ['src/lib/local-rag.js'] },
    'eco-pack': { global: 'ChatSavorEcoPack', files: ['src/lib/eco-pack.js'] },
    'local-ai': { global: 'ChatSavorLocalAI', files: ['src/lib/local-ai.js'] },
    scholar: { global: 'ChatSavorScholar', files: ['src/lib/scholar-tools.js'] },
    'dev-hub': { global: 'ChatSavorDevHub', files: ['src/lib/dev-hub.js'] },
    logseq: { global: 'ChatSavorLogseq', files: ['src/lib/logseq-builder.js'] },
    research: { global: 'ChatSavorResearch', files: ['src/lib/research-enhancer.js'] },
    'platform-health': { global: 'ChatSavorPlatformHealth', files: ['src/lib/platform-health.js'] },
    workflow: { global: 'ChatSavorWorkflow', files: ['src/lib/workflow-engine.js'] },
    'unified-search': { global: 'ChatSavorUnifiedSearch', files: ['src/lib/unified-search.js'] },
    'rule-share': { global: 'ChatSavorRuleShare', files: ['src/lib/rule-share.js'] },
    'smart-collections': { global: 'ChatSavorSmartCollections', files: ['src/lib/smart-collections.js'] },
    'srs-review': { global: 'ChatSavorSrsReview', files: ['src/lib/srs-review.js'] },
    'prompt-library': { global: 'ChatSavorPromptLibrary', files: ['src/lib/prompt-library.js'] },
    'kb-health': { global: 'ChatSavorKbHealth', files: ['src/lib/kb-health.js'] },
    'ai-pptx': { global: 'ChatSavorAiPptx', files: ['src/lib/zip.js', 'src/lib/pptx-builder.js', 'src/lib/local-ai.js', 'src/lib/ai-pptx.js', 'src/content/modal-ai-pptx.js'] }
  };

  // Cache successful file injections as well as the public globals. The file cache
  // also makes callback-based test/background mocks idempotent when they do not
  // actually evaluate the injected source.
  var loadedFiles = Object.create(null);
  var pendingFiles = Object.create(null);

  function getAllowedFiles() {
    var set = Object.create(null);
    Object.keys(MODULE_MAP).forEach(function (k) {
      MODULE_MAP[k].files.forEach(function (f) { set[f] = true; });
    });
    return Object.keys(set);
  }

  function resolveFiles(moduleKeys) {
    var keys = Array.isArray(moduleKeys) ? moduleKeys : [moduleKeys];
    var seen = Object.create(null);
    var files = [];
    keys.forEach(function (key) {
      var spec = MODULE_MAP[key];
      if (!spec) return;
      if ((spec.global && root && root[spec.global]) || spec.files.every(function (file) { return loadedFiles[file]; })) return;
      spec.files.forEach(function (file) {
        if (seen[file] || loadedFiles[file]) return;
        seen[file] = true;
        files.push(file);
      });
    });
    return files;
  }

  function defaultSender() {
    var api = (root && root.chrome && root.chrome.runtime) ? root.chrome.runtime : null;
    if (!api || typeof api.sendMessage !== 'function') return null;
    return function (msg) {
      return new Promise(function (resolve) {
        try {
          api.sendMessage(msg, function (res) {
            var lastError = api.lastError;
            if (lastError) resolve({ ok: false, error: lastError.message || String(lastError) });
            else resolve(res);
          });
        } catch (error) {
          resolve({ ok: false, error: String(error && error.message || error) });
        }
      });
    };
  }

  function ensureLoaded(moduleKeys, sender) {
    var files = resolveFiles(moduleKeys);
    if (!files.length) return Promise.resolve({ ok: true, injected: [] });

    var jobs = [];
    var newFiles = [];
    files.forEach(function (file) {
      if (pendingFiles[file]) {
        if (jobs.indexOf(pendingFiles[file]) === -1) jobs.push(pendingFiles[file]);
      } else {
        newFiles.push(file);
      }
    });

    if (newFiles.length) {
      var sendFn = typeof sender === 'function' ? sender : defaultSender();
      if (!sendFn) return Promise.resolve({ ok: false, injected: [], error: 'RUNTIME_UNAVAILABLE' });
      var job = Promise.resolve().then(function () {
        return sendFn({ type: 'CHATSAVOR_INJECT_MODULES', files: newFiles });
      }).then(function (res) {
        if (!res || !res.ok) return { ok: false, injected: [], error: (res && res.error) || 'INJECT_FAILED' };
        newFiles.forEach(function (file) { loadedFiles[file] = true; });
        return { ok: true, injected: newFiles.slice() };
      }).catch(function (err) {
        return { ok: false, injected: [], error: String(err && err.message || err) };
      });
      newFiles.forEach(function (file) { pendingFiles[file] = job; });
      jobs.push(job);
      job.then(function () {
        newFiles.forEach(function (file) {
          if (pendingFiles[file] === job) delete pendingFiles[file];
        });
      });
    }

    return Promise.all(jobs).then(function (results) {
      for (var i = 0; i < results.length; i++) {
        if (!results[i] || !results[i].ok) return results[i] || { ok: false, injected: [], error: 'INJECT_FAILED' };
      }
      return { ok: true, injected: files };
    });
  }

  root.ChatSavorLazyLoader = {
    MODULE_MAP: MODULE_MAP,
    getAllowedFiles: getAllowedFiles,
    resolveFiles: resolveFiles,
    ensureLoaded: ensureLoaded
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
