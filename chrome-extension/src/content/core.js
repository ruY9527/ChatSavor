// ChatSavor Core — shared utilities for all platform modules
// Exposed as window.ChatSavorCore

window.ChatSavorCore = (function() {
  'use strict';

  // Keep all platforms on the same source-preserving conversion path.
  function getTurndown() { return window.ChatSavorMarkdown.getTurndown(); }
  function getMarked() { return window.ChatSavorMarkdown.getMarked(); }
  function extractMarkdown(container) { return window.ChatSavorMarkdown.extract(container); }

  // ── Cross-origin preferences (delegated to ChatSavorPrefs when present) ──
  var prefsStore = window.ChatSavorPrefs || null;
  var PREFS_DEFAULTS = prefsStore ? prefsStore.DEFAULTS : {
    frontmatter: false, cotMode: 'omit', vault: '', vaultDir: '',
    includeQuestion: false, questionStyle: 'callout',
    theme: 'auto', historyEnabled: true,
    vaultWriteMode: 'create', vaultDailySubDir: '', vaultAppendFilename: '',
    filenameTemplate: '', frontmatterStyle: 'obsidian', customTags: '', customFrontmatterTemplate: '',
    cardLayout: 'standard', cardTheme: 'light', showPageNumber: true, footerSignature: '',
    redaction: false, redactMode: 'placeholder', redactWords: '',
    quickAction: 'copy-md', activeVaultProfile: '', lang: 'auto', wideModal: false,
    minimapEnabled: true, minimapMinTurns: 3, minimapDefaultExpanded: false,
    highlighterEnabled: true,
    localAi: null, autoRules: [], redactionPolicyRules: [], customWorkflows: [], researchDockCompact: false,
  };
  var cachedPrefs = prefsStore ? prefsStore.raw : Object.assign({}, PREFS_DEFAULTS);

  function legacyKey(key) { return key === 'vault' ? 'chatsavor_obsidian_vault' : 'chatsavor_' + key; }

  function applyPrefs(value) {
    if (prefsStore) { prefsStore.apply(value); return; }
    if (!value || typeof value !== 'object') return;
    Object.keys(PREFS_DEFAULTS).forEach(function(key) {
      if (value[key] !== undefined && value[key] !== null) cachedPrefs[key] = value[key];
    });
  }

  function syncPrefsFromStorage(callback) {
    if (prefsStore) { prefsStore.syncFromStorage(callback); return; }
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
        chrome.storage.local.get('prefs', function(result) {
          var parsed = null;
          try { parsed = JSON.parse(result && result.prefs || 'null'); } catch (ignored) {}
          applyPrefs(parsed);
          Object.keys(PREFS_DEFAULTS).forEach(function(key) {
            if (parsed && parsed[key] !== undefined) return;
            try {
              var legacy = localStorage.getItem(legacyKey(key));
              if (legacy !== null) cachedPrefs[key] = legacy;
            } catch (ignored) {}
          });
          if (callback) callback();
        });
        return;
      }
    } catch (ignored) {}
    Object.keys(PREFS_DEFAULTS).forEach(function(key) {
      try {
        var legacy = localStorage.getItem(legacyKey(key));
        if (legacy !== null) cachedPrefs[key] = legacy;
      } catch (ignored) {}
    });
    if (callback) callback();
  }

  if (!prefsStore) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener(function(changes, area) {
          if (area !== 'local' || !changes || !changes.prefs || !changes.prefs.newValue) return;
          try { applyPrefs(JSON.parse(changes.prefs.newValue)); } catch (ignored) {}
        });
      }
    } catch (ignored) {}
    syncPrefsFromStorage();
  }

  // ── Metadata helpers (T3.1) ──
  function metaApi() { return window.ChatSavorMeta || null; }
  function persistPref(key, value) {
    if (prefsStore) { prefsStore.persist(key, value); return; }
    cachedPrefs[key] = value;
    try { localStorage.setItem('chatsavor_' + key, String(value)); } catch (ignored) {}
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get('prefs', function(result) {
          var parsed = {};
          try { parsed = JSON.parse(result && result.prefs || '{}') || {}; } catch (ignored) {}
          parsed[key] = value;
          chrome.storage.local.set({ prefs: JSON.stringify(parsed) });
        });
      }
    } catch (ignored) {}
  }
  function persistPrefsPatch(patch) {
    if (prefsStore && typeof prefsStore.persistPatch === 'function') { prefsStore.persistPatch(patch); return; }
    if (!patch || typeof patch !== 'object') return;
    Object.keys(patch).forEach(function(k) { persistPref(k, patch[k]); });
  }
  function frontmatterEnabled() { return cachedPrefs.frontmatter === true || cachedPrefs.frontmatter === '1' || cachedPrefs.frontmatter === 'true'; }
  function setFrontmatterEnabled(enabled) { persistPref('frontmatter', !!enabled); }
  function savedCotMode() { return cachedPrefs.cotMode || 'omit'; }
  function includeQuestionEnabled() { return cachedPrefs.includeQuestion === true || cachedPrefs.includeQuestion === '1' || cachedPrefs.includeQuestion === 'true'; }
  function savedQuestionStyle() { return /^(callout|heading|quote)$/.test(cachedPrefs.questionStyle) ? cachedPrefs.questionStyle : 'callout'; }
  function savedTheme() { return cachedPrefs.theme || 'auto'; }
  function savedCardLayout() {
    var layout = String(cachedPrefs.cardLayout || '');
    if (!layout) { try { layout = localStorage.getItem('chatsavor_cardLayout') || ''; } catch (ignored) {} }
    return /^(standard|mobile|xhs-3x4)$/.test(layout) ? layout : 'standard';
  }
  function savedShowPageNumber() { return cachedPrefs.showPageNumber !== false && cachedPrefs.showPageNumber !== 'false'; }
  function savedFooterSignature() { return String(cachedPrefs.footerSignature || ''); }
  // ── Phase 6: local privacy redaction ──
  function redactorApi() { return window.ChatSavorRedactor || null; }
  function redactionEnabled() { return cachedPrefs.redaction === true || cachedPrefs.redaction === '1' || cachedPrefs.redaction === 'true'; }
  function savedRedactMode() { return cachedPrefs.redactMode === 'mask' ? 'mask' : 'placeholder'; }
  function savedRedactWords() {
    var raw = cachedPrefs.redactWords;
    if (Array.isArray(raw)) return raw;
    return String(raw || '').split(/[\n,，]+/).map(function(w) { return w.trim(); }).filter(Boolean);
  }
  function redactOptions() {
    var policy = Array.isArray(cachedPrefs.redactionPolicyRules) ? cachedPrefs.redactionPolicyRules : [];
    return { mode: savedRedactMode(), customWords: savedRedactWords(), policyRules: policy };
  }
  // Apply the local redactor when the user turned the toggle on. Everything that
  // leaves this modal (preview, copy, cards, PDF/Word/LaTeX/HTML/ZIP/EPUB/Slides)
  // routes through effectiveMd(), so enabling it is a single switch.
  function applyRedaction(text) {
    var api = redactorApi();
    if (!api || typeof api.redact !== 'function' || !redactionEnabled()) {
      return { text: String(text == null ? '' : text), count: 0, summary: null };
    }
    return api.redact(text, redactOptions());
  }
  function ensureModules(moduleKeys) {
    var loader = window.ChatSavorLazyLoader;
    if (!loader || typeof loader.ensureLoaded !== 'function') {
      return Promise.resolve({ ok: false, injected: [], error: 'LAZY_LOADER_UNAVAILABLE' });
    }
    return Promise.resolve(loader.ensureLoaded(moduleKeys)).catch(function(error) {
      return { ok: false, injected: [], error: String(error && error.message || error) };
    });
  }
  function moduleErrorText(result) {
    var detail = result && result.error ? '（' + String(result.error) + '）' : '';
    return '模块加载失败，请确认扩展有当前页面权限，然后点击“重新连接页面”后重试' + detail + '。';
  }
  function copyPlainText(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return Promise.resolve(navigator.clipboard.writeText(String(text || '')));
    }
    if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.copy === 'function') {
      return Promise.resolve(window.ChatSavorMarkdown.copy(String(text || ''), false));
    }
    return Promise.reject(new Error('CLIPBOARD_UNAVAILABLE'));
  }

  function redactionBadge(count) {
    var api = redactorApi();
    if (!api || typeof api.badgeText !== 'function') return count ? '已脱敏 ' + count + ' 处' : '未命中敏感信息';
    return api.badgeText(count);
  }
  function savedQuickAction() {
    var v = String(cachedPrefs.quickAction || 'copy-md');
    return /^(copy-md|save-vault|copy-card)$/.test(v) ? v : 'copy-md';
  }
  function savedActiveVaultProfile() { return String(cachedPrefs.activeVaultProfile || ''); }
  function savedVault() { return cachedPrefs.vault || ''; }
  function savedVaultDir() { return cachedPrefs.vaultDir || ''; }
  function savedWriteMode() {
    var mode = String(cachedPrefs.vaultWriteMode || 'create');
    return /^(create|append-daily|append-file)$/.test(mode) ? mode : 'create';
  }
  function savedDailySubDir() { return cachedPrefs.vaultDailySubDir || ''; }
  function savedAppendFilename() { return cachedPrefs.vaultAppendFilename || ''; }
  function savedFrontmatterStyle() {
    var style = String(cachedPrefs.frontmatterStyle || 'obsidian');
    return /^(obsidian|logseq|hugo|custom)$/.test(style) ? style : 'obsidian';
  }
  // Which target note an append export lands in; shared by vault writes and the
  // Obsidian URI so both surfaces agree on the destination.
  function appendTarget(meta, ext) {
    var m = meta || {};
    var mode = savedWriteMode();
    if (mode === 'append-daily') {
      var dailyName = m.date || '';
      if (!dailyName) {
        var now = new Date();
        function p2(n) { return n < 10 ? '0' + n : String(n); }
        dailyName = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
      }
      return { mode: mode, subDir: savedDailySubDir() || savedVaultDir(), filename: dailyName + '.md' };
    }
    if (mode === 'append-file') {
      return { mode: mode, subDir: savedVaultDir(), filename: savedAppendFilename() || 'AI-Inbox.md' };
    }
    return { mode: 'create', subDir: savedVaultDir(), filename: '' };
  }
  function buildObsidianUri(markdown, pageMeta) {
    var vault = savedVault();
    var vaultDir = savedVaultDir().replace(/^\/+|\/+$/g, '');
    var name = (pageMeta && pageMeta.title) || 'AI Response';
    var target = appendTarget(pageMeta);
    var append = target.mode !== 'create';
    if (append) {
      var dir = String(target.subDir || '').replace(/^\/+|\/+$/g, '');
      name = dir ? dir + '/' + target.filename.replace(/\.md$/, '') : target.filename.replace(/\.md$/, '');
    }
    var noteName = append ? name : (vaultDir ? vaultDir + '/' + name : name);
    return 'obsidian://new?name=' + encodeURIComponent(noteName) + '&content=' + encodeURIComponent(markdown) +
      (vault ? '&vault=' + encodeURIComponent(vault) : '') + (append ? '&append=true' : '');
  }

  function evaluateExportAutoRules(markdown, pageMeta) {
    var api = window.ChatSavorAutoRules;
    var rules = cachedPrefs && Array.isArray(cachedPrefs.autoRules) ? cachedPrefs.autoRules : [];
    if (!api || typeof api.matchRules !== 'function' || !rules.length) return null;
    try {
      var ctx = {
        platform: (pageMeta && (pageMeta.platformId || pageMeta.platform)) || '',
        markdown: String(markdown || ''),
        chars: String(markdown || '').length,
        tags: (pageMeta && Array.isArray(pageMeta.tags)) ? pageMeta.tags : []
      };
      var matched = api.matchRules(ctx, rules);
      if (!matched.length) return null;
      var actions = api.resolveActions(matched);
      if (pageMeta && actions.addTags && actions.addTags.length) {
        var mergedTags = Array.isArray(pageMeta.tags) ? pageMeta.tags.slice() : [];
        actions.addTags.forEach(function(t) { if (mergedTags.indexOf(t) === -1) mergedTags.push(t); });
        pageMeta.tags = mergedTags;
      }
      if (pageMeta && actions.subDir) pageMeta.autoSubDir = actions.subDir;
      return {
        matchedNames: matched.map(function(r) { return r.name; }),
        actions: actions
      };
    } catch (ignored) {
      return null;
    }
  }

  // For binary/document exports: never inject raw YAML into the rendered body.
  function exportPlain(markdown, ext) {
    var meta = metaApi();
    var pageMeta = meta ? meta.getPageMeta(null, markdown) : null;
    var autoResult = evaluateExportAutoRules(markdown, pageMeta);
    var effectiveMd = markdown;
    if (autoResult && autoResult.actions && autoResult.actions.forceRedaction && window.ChatSavorRedactor && typeof window.ChatSavorRedactor.redact === 'function') {
      effectiveMd = window.ChatSavorRedactor.redact(effectiveMd, {
        mode: cachedPrefs.redactMode || 'placeholder',
        customWords: cachedPrefs.redactWords || '',
        policyRules: Array.isArray(cachedPrefs.redactionPolicyRules) ? cachedPrefs.redactionPolicyRules : []
      }).text;
    }
    var filename = meta ? meta.buildFilename(pageMeta, ext || 'md') : 'ai-response.' + (ext || 'md');
    saveHistory(effectiveMd, pageMeta);
    return { text: effectiveMd, filename: filename, meta: pageMeta, autoRules: autoResult };
  }

  function exportText(markdown) {
    var meta = metaApi();
    if (!meta) return { text: markdown, filename: 'ai-response' };
    var pageMeta = meta.getPageMeta(null, markdown);
    var autoResult = evaluateExportAutoRules(markdown, pageMeta);
    return { text: meta.withFrontmatter(markdown, pageMeta, frontmatterEnabled()), filename: meta.buildFilename(pageMeta, 'md').replace(/\.md$/, ''), meta: pageMeta, autoRules: autoResult };
  }
  function downloadText(markdown, ext, mimeType) {
    var meta = metaApi();
    var pageMeta = meta ? meta.getPageMeta(null, markdown) : null;
    var autoResult = evaluateExportAutoRules(markdown, pageMeta);
    var body = markdown;
    if (autoResult && autoResult.actions && autoResult.actions.forceRedaction && window.ChatSavorRedactor && typeof window.ChatSavorRedactor.redact === 'function') {
      body = window.ChatSavorRedactor.redact(body, {
        mode: cachedPrefs.redactMode || 'placeholder',
        customWords: cachedPrefs.redactWords || '',
        policyRules: Array.isArray(cachedPrefs.redactionPolicyRules) ? cachedPrefs.redactionPolicyRules : []
      }).text;
    }
    var text = meta ? meta.withFrontmatter(body, pageMeta, frontmatterEnabled()) : body;
    var filename = meta ? meta.buildFilename(pageMeta, ext) : 'ai-response.' + ext;
    downloadBlob(text, filename, mimeType);
    setTimeout(function() { saveHistory(body, pageMeta); }, 0);
    return { text: text, filename: filename, autoRules: autoResult };
  }

  var historyQueue = Promise.resolve();
  var historyMode = 'single';
  function saveHistory(markdown, pageMeta) {
    if (cachedPrefs.historyEnabled === false || cachedPrefs.historyEnabled === 'false') return;
    try {
      var historyDb = window.ChatSavorHistoryDB;
      if (historyDb && typeof historyDb.addRecord === 'function') {
        var meta = pageMeta || {};
        historyQueue = historyQueue.then(function() {
          return historyDb.addRecord({
            title: meta.title || 'AI Response',
            platform: meta.platform || 'AI',
            platformId: meta.platformId || '',
            sourceUrl: meta.url || '',
            mode: meta.mode || historyMode || 'single',
            markdown: markdown,
            time: meta.datetime || '',
          }).catch(function() {});
        });
        return;
      }
      if (typeof chrome === 'undefined' || !chrome.storage || !chrome.storage.local) return;
      // Serialize read-modify-write so rapid exports don't overwrite each other.
      historyQueue = historyQueue.then(function() {
        return new Promise(function(resolve) {
          chrome.storage.local.get('history', function(result) {
            var list = [];
            try { list = JSON.parse(result && result.history || '[]'); } catch (ignored) {}
            list.unshift({ title: pageMeta && pageMeta.title || 'AI Response', platform: pageMeta && pageMeta.platform || '', time: pageMeta && pageMeta.datetime || '', markdown: markdown });
            chrome.storage.local.set({ history: JSON.stringify(list.slice(0, 50)) }, resolve);
          });
        });
      });
    } catch (ignored) {}
  }

  // ── Create save button (Shadow DOM isolated) ──
  function createSaveButton(onClick, quickCopyHandler, basketHandler) {
    var host = document.createElement('div');
    host.className = 'ai-saver-host';
    host.style.cssText = 'display:flex; justify-content:flex-end; padding:6px 0 2px; margin-top:6px;';

    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = [
      ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:block}',
      '.cs-action-pill{display:inline-flex;align-items:center;gap:2px;padding:2px;background:rgba(255,255,255,0.92);border:1px solid rgba(226,232,240,0.95);border-radius:999px;box-shadow:0 2px 8px rgba(15,23,42,0.06);backdrop-filter:blur(8px);}',
      '@media (prefers-color-scheme: dark){.cs-action-pill{background:rgba(30,41,59,0.88);border-color:rgba(71,85,105,0.7);box-shadow:0 2px 10px rgba(0,0,0,0.25);}}',
      '.save-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;background:transparent;border:none;border-radius:999px;cursor:pointer;font-size:12px;font-weight:500;color:#4f46e5;transition:all 140ms ease;user-select:none;white-space:nowrap;}',
      '@media (prefers-color-scheme: dark){.save-btn{color:#818cf8;}}',
      '.save-btn:hover{background:#4f46e5;color:#ffffff;}',
      '.quick-copy-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;background:transparent;border:none;border-radius:999px;cursor:pointer;font-size:12px;font-weight:500;color:#334155;transition:all 140ms ease;user-select:none;white-space:nowrap;}',
      '@media (prefers-color-scheme: dark){.quick-copy-btn{color:#cbd5e1;}}',
      '.quick-copy-btn:hover{background:rgba(15,23,42,0.06);}',
      '.quick-copy-btn.is-copied{color:#059669;}',
      '.pill-sep{width:1px;height:12px;background:rgba(226,232,240,0.95);flex:none;}',
      '.btn-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;}',
      '.btn-label{display:inline;}',
    ].join('\n');

    var pill = document.createElement('div');
    pill.className = 'cs-action-pill';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'save-btn';
    btn.setAttribute('title', '打开预览与导出工作台');
    var iconWrap = document.createElement('span');
    iconWrap.className = 'btn-icon';
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.innerHTML = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 2v12M4 6l4-4 4 4"/></svg>';
    var labelWrap = document.createElement('span');
    labelWrap.className = 'btn-label';
    labelWrap.textContent = '导出 / 预览';
    btn.appendChild(iconWrap);
    btn.appendChild(labelWrap);
    btn.addEventListener('click', function(e) { e.stopPropagation(); e.preventDefault(); onClick(); });
    pill.appendChild(btn);

    if (quickCopyHandler) {
      var sep = document.createElement('span');
      sep.className = 'pill-sep';
      sep.setAttribute('aria-hidden', 'true');
      pill.appendChild(sep);

      var quickMode = savedQuickAction();
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'quick-copy-btn';
      copyBtn.setAttribute('title', quickMode === 'save-vault' ? '一键保存到本地库' : (quickMode === 'copy-card' ? '一键复制高清长图' : '一键复制 Markdown'));
      var copyIcon = document.createElement('span');
      copyIcon.className = 'btn-icon';
      copyIcon.setAttribute('aria-hidden', 'true');
      copyIcon.innerHTML = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M11 5V3a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h2"/></svg>';
      var copyLabel = document.createElement('span');
      copyLabel.className = 'btn-label';
      copyLabel.textContent = quickMode === 'save-vault' ? '存本地库' : (quickMode === 'copy-card' ? '复制长图' : '复制 MD');
      copyBtn.appendChild(copyIcon);
      copyBtn.appendChild(copyLabel);
      copyBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        e.preventDefault();
        quickCopyHandler(copyBtn, copyLabel);
      });
      pill.appendChild(copyBtn);
    }

    if (basketHandler) {
      var bSep = document.createElement('span');
      bSep.className = 'pill-sep';
      bSep.setAttribute('aria-hidden', 'true');
      pill.appendChild(bSep);

      var basketBtn = document.createElement('button');
      basketBtn.type = 'button';
      basketBtn.className = 'quick-copy-btn basket-add-btn';
      basketBtn.setAttribute('title', '收入伴随式知识篮（支持多模型横向对比）');
      var bLabel = document.createElement('span');
      bLabel.className = 'btn-label';
      bLabel.textContent = '🧺 入篮';
      basketBtn.appendChild(bLabel);
      basketBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        e.preventDefault();
        basketHandler(basketBtn, bLabel);
      });
      pill.appendChild(basketBtn);
    }

    shadow.appendChild(style);
    shadow.appendChild(pill);
    return host;
  }

  // Share the same copy path with buttons mounted inside platform-specific layouts.
  function createQuickCopyHandler(container, options) {
    options = options || {};
    return function(btn, label) {
      syncPrefsFromStorage(function() {
        var result = options.getMarkdown ? options.getMarkdown() : extractMarkdown(container);
        var text = result && result.markdown || '';
        if (includeQuestionEnabled() && options.getQuestion && window.ChatSavorMarkdown.applyQuestionMode) {
          text = window.ChatSavorMarkdown.applyQuestionMode(text, options.getQuestion(), true, savedQuestionStyle());
        }
        text = applyRedaction(text).text;
        var historyText = text;
        var pageMeta = window.ChatSavorMeta ? window.ChatSavorMeta.getPageMeta(null, text) : { title: 'AI Response', platformId: 'generic' };
        var actionMode = savedQuickAction();
        var defaultLabel = actionMode === 'save-vault' ? '存本地库' : (actionMode === 'copy-card' ? '复制长图' : '复制 MD');
        if (actionMode === 'save-vault' && window.ChatSavorAssets && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          var finalMd = window.ChatSavorMeta ? window.ChatSavorMeta.withFrontmatter(text, pageMeta, frontmatterEnabled()) : text;
          label.textContent = '保存中…';
          window.ChatSavorAssets.collectAndFetchAssets(finalMd).then(function(res) {
            var assets = res.assets.map(function(a) {
              var bin = '';
              for (var i = 0; i < a.bytes.length; i++) bin += String.fromCharCode(a.bytes[i]);
              return { name: a.name, path: a.path, base64: btoa(bin), mimeType: a.mimeType };
            });
            chrome.runtime.sendMessage({
              type: 'CHATSAVOR_SAVE_TO_VAULT',
              vaultId: savedActiveVaultProfile() || undefined,
              subDir: savedVaultDir().replace(/^\/+|\/+$/g, ''),
              filename: window.ChatSavorMeta ? window.ChatSavorMeta.buildFilename(pageMeta, 'md') : 'ai-response.md',
              markdown: res.markdown, assets: assets,
              writeMode: savedWriteMode(), dailySubDir: savedDailySubDir(), appendFilename: savedAppendFilename(),
            }, function(resp) {
              if (chrome.runtime && chrome.runtime.lastError) {
                label.textContent = '保存失败';
                setTimeout(function() { label.textContent = '💾 入库'; }, 1800);
                return;
              }
              if (resp && resp.ok) {
                saveHistory(historyText, pageMeta);
                label.textContent = resp.mode === 'silent' ? '✓ 已入库' : '请授权…';
                btn.classList.add('is-copied');
              } else {
                label.textContent = '保存失败';
              }
              setTimeout(function() { label.textContent = defaultLabel; btn.classList.remove('is-copied'); }, 1600);
            });
          }).catch(function() { label.textContent = defaultLabel; });
          return;
        }
        if (actionMode === 'copy-card') {
          label.textContent = '生成中…';
          ensureModules('card').then(function(loaded) {
            if (!loaded.ok || !window.ChatSavorCardImage) throw new Error(loaded.error || 'CARD_MODULE_UNAVAILABLE');
            return window.ChatSavorCardImage.renderToBlobs(text, pageMeta, {
              theme: cachedPrefs.cardTheme || 'light',
              layoutPreset: savedCardLayout(),
              showPageNumber: savedShowPageNumber(),
              footerSignature: savedFooterSignature(),
              customTheme: cachedPrefs.customCardTheme || null,
            });
          }).then(function(res) {
            if (res.blobs.length && navigator.clipboard && typeof navigator.clipboard.write === 'function' && window.ClipboardItem) {
              return navigator.clipboard.write([new ClipboardItem({ 'image/png': res.blobs[0] })]).then(function() {
                saveHistory(historyText, pageMeta);
                label.textContent = '✓ 已复制长图';
                btn.classList.add('is-copied');
              });
            }
            label.textContent = '请用预览导出';
          }).catch(function(error) { label.textContent = /MODULE|RUNTIME|INJECT|权限|加载/i.test(String(error && error.message || error)) ? '模块加载失败' : '生成失败'; })
            .then(function() { setTimeout(function() { label.textContent = defaultLabel; btn.classList.remove('is-copied'); }, 1600); });
          return;
        }
        if (window.ChatSavorMeta) {
          text = window.ChatSavorMeta.withFrontmatter(text, pageMeta, frontmatterEnabled());
          saveHistory(historyText, pageMeta);
        }
        window.ChatSavorMarkdown.copy(text, false).then(function() {
          label.textContent = '✓ 已复制';
          btn.classList.add('is-copied');
          setTimeout(function() { label.textContent = defaultLabel; btn.classList.remove('is-copied'); }, 1400);
        }).catch(function() {});
      });
    };
  }

  function showBasketToast(message, isError, showOpenBtn) {
    try {
      var prev = document.getElementById('cs-basket-toast');
      if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
      var bar = document.createElement('div');
      bar.id = 'cs-basket-toast';
      bar.className = 'ai-saver-host';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483645;display:flex;align-items:center;gap:10px;padding:9px 14px;border-radius:10px;font:12.5px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;color:#fff;box-shadow:0 12px 28px rgba(2,6,23,.28);background:' + (isError ? '#dc2626' : 'rgba(15,23,42,.94)') + ';';
      var text = document.createElement('span');
      text.textContent = String(message || '');
      bar.appendChild(text);
      if (showOpenBtn && typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
        var openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.textContent = '打开知识篮';
        openBtn.style.cssText = 'padding:3px 9px;border:1px solid rgba(255,255,255,.32);background:rgba(99,102,241,.85);color:#fff;border-radius:6px;cursor:pointer;font-size:12px;font-weight:500;';
        openBtn.addEventListener('click', function() {
          try { chrome.runtime.sendMessage({ type: 'CHATSAVOR_OPEN_SIDEPANEL' }); } catch (ignored) {}
          if (bar.parentNode) bar.parentNode.removeChild(bar);
        });
        bar.appendChild(openBtn);
      }
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'border:0;background:transparent;color:#cbd5e1;cursor:pointer;font-size:15px;line-height:1;padding:0 2px;';
      var timer = setTimeout(function() { if (bar.parentNode) bar.parentNode.removeChild(bar); }, isError ? 4200 : 4500);
      closeBtn.addEventListener('click', function() {
        clearTimeout(timer);
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      });
      bar.appendChild(closeBtn);
      (document.body || document.documentElement).appendChild(bar);
    } catch (ignored) {}
  }

  function createBasketAddHandler(container, options) {
    options = options || {};
    var inFlight = false;
    return function(btn, label) {
      if (inFlight) return;
      var resetTimer = function(delay) {
        setTimeout(function() {
          label.textContent = '🧺 入篮';
          btn.classList.remove('is-copied');
          btn.setAttribute('title', '收入伴随式知识篮');
        }, delay || 1600);
      };
      syncPrefsFromStorage(function() {
        var result = options.getMarkdown ? options.getMarkdown() : extractMarkdown(container);
        var text = result && result.markdown ? result.markdown.trim() : '';
        if (!text) {
          label.textContent = '内容为空';
          btn.setAttribute('title', '未提取到可入篮的正文内容');
          showBasketToast('未提取到可入篮的正文内容', true, false);
          resetTimer(1500);
          return;
        }
        var question = options.getQuestion ? (options.getQuestion() || '') : '';
        var pageMeta = window.ChatSavorMeta ? window.ChatSavorMeta.getPageMeta(null, text) : { title: document.title || 'AI Response', platform: location.hostname || 'AI', platformId: 'generic' };
        var citations = [];
        if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.collectCitations === 'function') {
          try { citations = window.ChatSavorMarkdown.collectCitations(container) || []; } catch (ignored) {}
        }
        var payload = {
          platform: pageMeta.platform || location.hostname || 'AI',
          platformId: pageMeta.platformId || '',
          title: pageMeta.title || document.title || '未命名回答',
          sourceUrl: location.href,
          question: question,
          markdown: text,
          thinking: result.thinking || '',
          citations: citations,
          captureType: 'reply',
        };
        if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
          inFlight = true;
          label.textContent = '入篮中…';
          try {
            chrome.runtime.sendMessage({ type: 'CHATSAVOR_BASKET_ADD', item: payload }, function(resp) {
              inFlight = false;
              if (chrome.runtime && chrome.runtime.lastError) {
                var errMsg = chrome.runtime.lastError.message || '扩展连接已断开，请刷新页面';
                label.textContent = '入篮失败';
                btn.setAttribute('title', errMsg);
                showBasketToast('入篮失败：' + errMsg, true, false);
                resetTimer(2000);
                return;
              }
              if (resp && resp.ok) {
                var countPart = typeof resp.totalInBasket === 'number' ? (' (' + resp.totalInBasket + ')') : '';
                label.textContent = resp.duplicate ? ('已在篮中' + countPart) : ('✓ 已入篮' + countPart);
                btn.setAttribute('title', resp.duplicate ? '当前知识篮已包含此回答' : '已收入侧边栏知识篮');
                btn.classList.add('is-copied');
                showBasketToast(resp.duplicate ? ('该回答已在知识篮中' + countPart) : ('✓ 已收入知识篮' + countPart), false, true);
              } else {
                var failMsg = (resp && resp.error) || '未知错误';
                label.textContent = '入篮失败';
                btn.setAttribute('title', failMsg);
                showBasketToast('入篮失败：' + failMsg, true, false);
              }
              resetTimer(1800);
            });
          } catch (err) {
            inFlight = false;
            label.textContent = '入篮失败';
            var catchMsg = String(err && err.message || err);
            btn.setAttribute('title', catchMsg);
            showBasketToast('入篮失败：' + catchMsg, true, false);
            resetTimer(2000);
          }
        } else {
          label.textContent = '不可用';
          btn.setAttribute('title', '当前环境不支持收入知识篮');
          resetTimer(1600);
        }
      });
    };
  }

  // ── Inject button below a container ──
  function injectButtonAfter(container, onClick, options) {
    if (!container || !container.parentElement) return false;
    if (container.nextElementSibling && container.nextElementSibling.classList.contains('ai-saver-host')) return false;
    var btn = createSaveButton(onClick, createQuickCopyHandler(container, options), createBasketAddHandler(container, options));
    if (container.nextSibling) {
      container.parentElement.insertBefore(btn, container.nextSibling);
    } else {
      container.parentElement.appendChild(btn);
    }
    return true;
  }

  // ══════════════════════════════════════════════════════
  //  Preview Modal (Shadow DOM, in-page)
  // ══════════════════════════════════════════════════════

  var activeModalCleanup = null;

  // Open the modal with preferences freshly loaded from the extension origin.
  function showPreviewModal(markdown, options) {
    syncPrefsFromStorage(function() { renderPreviewModal(markdown, options); });
  }

  function renderPreviewModal(markdown, options) {
    if (activeModalCleanup) { activeModalCleanup(); activeModalCleanup = null; }
    document.querySelectorAll('.ai-saver-modal-host').forEach(function(node) { node.remove(); });
    options = options || {};
    historyMode = options.mode || 'single';
    var thinking = options.thinking || '';
    var thinkingMode = savedCotMode();
    var question = String(options.question || '').trim();
    var canToggleQuestion = !!question && options.mode !== 'conversation' && options.mode !== 'selection' && options.mode !== 'multi-qa';
    var includeQuestion = canToggleQuestion && includeQuestionEnabled();
    var questionStyle = savedQuestionStyle();
    var renderedQuestion = includeQuestion;
    var renderedThinkingMode = thinkingMode;
    var baseMarkdown = markdown;
    var originalBaseMarkdown = markdown;
    var userEdited = false;
    function stripThinkingBlock(md) {
      var text = String(md || '');
      // <details><summary>思考过程</summary> ... </details>
      text = text.replace(/^<details><summary>思考过程<\/summary>[\s\S]*?<\/details>\s*/, '');
      // > [!abstract]- 思考过程 ... consecutive quoted lines
      text = text.replace(/^> \[!abstract\]- 思考过程\s*\n(?:>[^\n]*\n?)+/, '');
      return text.replace(/^\s*\n/, '');
    }
    var effectiveMd = function() {
      if (userEdited) return baseMarkdown;
      var mdApi = window.ChatSavorMarkdown;
      var withCot = (thinking && mdApi && typeof mdApi.applyThinkingMode === 'function')
        ? mdApi.applyThinkingMode(baseMarkdown, thinking, thinkingMode) : baseMarkdown;
      return (includeQuestion && mdApi && typeof mdApi.applyQuestionMode === 'function')
        ? mdApi.applyQuestionMode(withCot, question, true, questionStyle) : withCot;
    };
    // Phase 6: the raw (un-redacted) document text drives the Markdown editor, so the
    // user can always flip the toggle off and get the original content back. The
    // `markdown` variable is the redacted view used by preview, copy and every export.
    var redactionState = { count: 0, summary: null };
    function rawMd() { return effectiveMd(); }
    function withRedaction(text) {
      var result = applyRedaction(text);
      redactionState.count = result.count;
      redactionState.summary = result.summary;
      return result.text;
    }
    markdown = withRedaction(effectiveMd());

    var host = document.createElement('div');
    host.className = 'ai-saver-modal-host';
    host.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:2147483640;pointer-events:auto;';
    var shadow = host.attachShadow({ mode: 'open' });

    var style = document.createElement('style');
    style.textContent = (window.ChatSavorModalStyles && typeof window.ChatSavorModalStyles.getModalCss === 'function')
      ? window.ChatSavorModalStyles.getModalCss()
      : '';
    shadow.appendChild(style);

    var overlay = document.createElement('div');
    overlay.className = 'overlay';
    var modal = document.createElement('div');
    modal.className = 'modal';
    var themePref = savedTheme();
    var prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = themePref === 'dark' || (themePref === 'auto' && prefersDark);
    if (isDark) modal.classList.add('dark');

    // Header
    var header = document.createElement('div');
    header.className = 'modal-header';
    var headerLeft = document.createElement('div');
    headerLeft.className = 'header-left';
    var brandIcon = document.createElement('span');
    brandIcon.className = 'brand-icon';
    brandIcon.setAttribute('aria-hidden', 'true');
    brandIcon.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 3h10v10H3z"/><path d="M6 6h4v4H6z"/></svg>';
    var title = document.createElement('h2');
    title.textContent = options.mode === 'multi-qa' ? '多问答预览与导出' : options.mode === 'conversation' ? '整场对话预览与导出' : options.mode === 'selection' ? '多选回复预览与导出' : options.mode === 'digest' ? '精华摘要预览与导出' : 'AI 回复预览';
    var docStats = document.createElement('span');
    docStats.className = 'doc-stats';
    docStats.textContent = String(markdown.length) + ' 字符' + (options.turnsCount ? ' · ' + options.turnsCount + ' 轮' : '');
    headerLeft.appendChild(brandIcon);
    headerLeft.appendChild(title);
    headerLeft.appendChild(docStats);

    var headerRight = document.createElement('div');
    headerRight.className = 'header-controls';
    var multiQaStatus = null;
    if (options.mode !== 'multi-qa' && window.ChatSavorMultiQAPicker && window.ChatSavorBridge) {
      try { multiQaStatus = window.ChatSavorBridge.status(); } catch (ignored) {}
    }
    if (multiQaStatus && multiQaStatus.adapter && multiQaStatus.responseCount >= 2) {
      var openMultiQaBtn = document.createElement('button');
      openMultiQaBtn.type = 'button';
      openMultiQaBtn.className = 'btn btn-secondary open-multiqa-btn';
      openMultiQaBtn.textContent = '多问答选择';
      openMultiQaBtn.addEventListener('click', function() { closeModal(); window.ChatSavorBridge.handle('OPEN_MULTI_QA'); });
      headerRight.appendChild(openMultiQaBtn);
    }
    if (options.mode === 'multi-qa' && typeof options.onBackToPicker === 'function') {
      var backPickerBtn = document.createElement('button');
      backPickerBtn.type = 'button';
      backPickerBtn.className = 'btn btn-secondary back-picker-btn';
      backPickerBtn.textContent = '← 重选问答';
      backPickerBtn.addEventListener('click', function() { closeModal(); options.onBackToPicker(); });
      headerRight.appendChild(backPickerBtn);
    }
    // Phase 6: privacy redaction toggle + hit badge. Non-destructive: turning it on
    // only changes what the modal previews/exports; the source text stays intact, so
    // flipping it back restores the original content verbatim (user edits included).
    var redactCheck = null;
    var redactBadge = null;
    if (redactorApi()) {
      var redactLabel = document.createElement('label');
      redactLabel.className = 'redaction-toggle';
      redactLabel.setAttribute('title', '本地正则脱敏：导出前隐藏密钥、邮箱、手机号、IP 与身份证号');
      redactCheck = document.createElement('input');
      redactCheck.type = 'checkbox';
      redactCheck.className = 'redact-check';
      redactCheck.checked = redactionEnabled();
      var redactText = document.createElement('span');
      redactText.className = 'redact-text';
      redactText.textContent = '隐私脱敏';
      redactBadge = document.createElement('span');
      redactBadge.className = 'redact-badge';
      redactBadge.setAttribute('role', 'status');
      redactBadge.setAttribute('aria-live', 'polite');
      redactLabel.appendChild(redactCheck);
      redactLabel.appendChild(redactText);
      redactLabel.appendChild(redactBadge);
      redactCheck.addEventListener('change', function() {
        cachedPrefs.redaction = redactCheck.checked;
        persistPref('redaction', redactCheck.checked);
        syncRenderedContent();
      });
      headerRight.appendChild(redactLabel);
    }
    var expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'expand-btn';
    expandBtn.setAttribute('title', '切换宽屏视图');
    expandBtn.setAttribute('aria-label', '切换宽屏视图');
    expandBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 3h4v4M3 3l6 6M13 3H9v4M13 3l-6 6M3 13h4v-4M3 13l6-6M13 13H9v-4M13 13l-6-6"/></svg>';
    if (cachedPrefs.wideModal === true || cachedPrefs.wideModal === 'true') modal.classList.add('expanded');
    expandBtn.addEventListener('click', function() {
      modal.classList.toggle('expanded');
      persistPref('wideModal', modal.classList.contains('expanded'));
    });
    var themeBtn = document.createElement('button');
    themeBtn.type = 'button';
    themeBtn.className = 'theme-btn';
    themeBtn.setAttribute('title', '切换浅色/深色主题');
    themeBtn.setAttribute('aria-label', '切换主题');
    themeBtn.innerHTML = isDark
      ? '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="4"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.42 1.42M11.53 11.53l1.42 1.42M3.05 12.95l1.42-1.42M11.53 4.47l1.42-1.42"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 3a5 5 0 1 0 5 5 4.5 4.5 0 0 1-5-5z"/></svg>';
    themeBtn.addEventListener('click', function() {
      isDark = !isDark;
      modal.classList.toggle('dark', isDark);
      themeBtn.innerHTML = isDark
        ? '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="4"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3.05 3.05l1.42 1.42M11.53 11.53l1.42 1.42M3.05 12.95l1.42-1.42M11.53 4.47l1.42-1.42"/></svg>'
        : '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M8 3a5 5 0 1 0 5 5 4.5 4.5 0 0 1-5-5z"/></svg>';
      persistPref('theme', isDark ? 'dark' : 'light');
    });
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close-btn';
    closeBtn.textContent = '✕';
    closeBtn.setAttribute('aria-label', '关闭');
    var presetSelect = null;
    if (window.ChatSavorPresets && typeof window.ChatSavorPresets.listProfiles === 'function') {
      presetSelect = document.createElement('select');
      presetSelect.className = 'workbench-select preset-quick-select';
      presetSelect.setAttribute('aria-label', '场景导出预设');
      presetSelect.setAttribute('title', '就地切换场景导出预设');
      var defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = '预设速切…';
      presetSelect.appendChild(defOpt);
      var loadedPresets = [];
      Promise.resolve(window.ChatSavorPresets.listProfiles()).then(function(list) {
        loadedPresets = list || [];
        loadedPresets.forEach(function(p) {
          var opt = document.createElement('option');
          opt.value = p.id;
          opt.textContent = p.name;
          presetSelect.appendChild(opt);
        });
      }).catch(function() {});
      presetSelect.addEventListener('change', function() {
        var picked = loadedPresets.find(function(p) { return p.id === presetSelect.value; });
        if (!picked) return;
        var next = window.ChatSavorPresets.applyToPrefs(picked, cachedPrefs);
        applyPrefs(next);
        persistPrefsPatch(window.ChatSavorPresets.presetPatch(picked));
        if (typeof fmCheck !== 'undefined' && fmCheck) fmCheck.checked = frontmatterEnabled();
        if (cotSelect && next.cotMode) { thinkingMode = next.cotMode; cotSelect.value = thinkingMode; }
        if (typeof cardTheme !== 'undefined' && cardTheme && next.cardTheme) cardTheme.value = next.cardTheme;
        if (typeof cardLayout !== 'undefined' && cardLayout && next.cardLayout) cardLayout.value = next.cardLayout;
        syncRenderedContent();
        if (typeof copyStatus !== 'undefined' && copyStatus) copyStatus.textContent = '✅ 已切换预设：' + picked.name;
      });
      headerRight.appendChild(presetSelect);
    }

    var activeVaultId = savedActiveVaultProfile();
    var vaultSelect = document.createElement('select');
    vaultSelect.className = 'workbench-select vault-profile-select';
    vaultSelect.setAttribute('aria-label', '目标本地库');
    vaultSelect.setAttribute('title', '选择直写目标本地库');
    var defaultVaultOpt = document.createElement('option');
    defaultVaultOpt.value = '';
    defaultVaultOpt.textContent = '默认本地库';
    vaultSelect.appendChild(defaultVaultOpt);
    vaultSelect.style.display = 'none';
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
        chrome.storage.local.get(['vaultProfilesMeta', 'vaultProfiles'], function(res) {
          var list = [];
          try {
            var rawProfiles = res && (res.vaultProfilesMeta !== undefined ? res.vaultProfilesMeta : res.vaultProfiles);
            list = Array.isArray(rawProfiles) ? rawProfiles : (JSON.parse(rawProfiles || '[]') || []);
          } catch (ignored) {}
          if (!list.length) return;
          list.forEach(function(p) {
            if (!p || !p.id) return;
            var opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name || p.id;
            vaultSelect.appendChild(opt);
          });
          vaultSelect.value = activeVaultId;
          vaultSelect.style.display = '';
        });
      }
    } catch (ignored) {}
    vaultSelect.addEventListener('change', function() {
      activeVaultId = vaultSelect.value || '';
      persistPref('activeVaultProfile', activeVaultId);
    });
    headerRight.appendChild(vaultSelect);

    var cmdTriggerBtn = document.createElement('button');
    cmdTriggerBtn.type = 'button';
    cmdTriggerBtn.className = 'cmd-trigger-btn';
    cmdTriggerBtn.textContent = '⌘K';
    cmdTriggerBtn.setAttribute('title', '快捷命令面板 (Ctrl/Cmd + K)');
    function triggerCommandPalette() {
      if (!modalActions || typeof modalActions.openCommandPalette !== 'function') return;
      var recent = Array.isArray(cachedPrefs.recentModalCommands) ? cachedPrefs.recentModalCommands : [];
      modalActions.openCommandPalette(modal, {
        recentLabels: recent,
        onRun: function(label) {
          var next = [label].concat(recent.filter(function(item) { return item !== label; })).slice(0, 3);
          cachedPrefs.recentModalCommands = next;
          persistPref('recentModalCommands', next);
        },
      });
    }
    cmdTriggerBtn.addEventListener('click', triggerCommandPalette);
    headerRight.appendChild(cmdTriggerBtn);

    headerRight.appendChild(expandBtn);
    headerRight.appendChild(themeBtn);
    headerRight.appendChild(closeBtn);
    header.appendChild(headerLeft);
    header.appendChild(headerRight);

    // Tabs
    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    var i18nApi = window.ChatSavorI18n || null;
    function tModal(key, fallback, vars) {
      return (i18nApi && typeof i18nApi.t === 'function') ? i18nApi.t(key, vars) : fallback;
    }

    var tabGroup = document.createElement('div');
    tabGroup.className = 'tab-group';
    var tabPreview = document.createElement('button');
    tabPreview.type = 'button';
    tabPreview.className = 'tab active';
    tabPreview.textContent = tModal('modalTabPreview', '预览');
    var tabMarkdown = document.createElement('button');
    tabMarkdown.type = 'button';
    tabMarkdown.className = 'tab';
    tabMarkdown.textContent = tModal('modalTabMarkdown', 'Markdown');
    tabGroup.appendChild(tabPreview);
    tabGroup.appendChild(tabMarkdown);
    var formulas = window.ChatSavorMarkdown.getFormulas(markdown);
    var tabFormulas = document.createElement('button');
    tabFormulas.type = 'button';
    tabFormulas.className = 'tab';
    tabFormulas.textContent = tModal('modalTabFormulas', '公式') + ' (' + formulas.length + ')';
    if (formulas.length) tabGroup.appendChild(tabFormulas);
    var structuredApi = window.ChatSavorStructured || null;
    var tabCode = document.createElement('button');
    tabCode.type = 'button';
    tabCode.className = 'tab';
    tabCode.textContent = tModal('modalTabCode', '代码') + ' (0)';
    var tabTable = document.createElement('button');
    tabTable.type = 'button';
    tabTable.className = 'tab';
    tabTable.textContent = tModal('modalTabTable', '表格') + ' (0)';
    var tabDiagram = document.createElement('button');
    tabDiagram.type = 'button';
    tabDiagram.className = 'tab';
    tabDiagram.textContent = tModal('modalTabDiagrams', '图表') + ' (0)';
    tabs.appendChild(tabGroup);

    var tabsControls = document.createElement('div');
    tabsControls.className = 'tabs-controls';
    var cotSelect = null;
    if (thinking) {
      cotSelect = document.createElement('select');
      cotSelect.className = 'cot-mode';
      [['omit', '隐藏思考'], ['details', '折叠思考'], ['callout', 'Obsidian Callout']].forEach(function(pair) {
        var opt = document.createElement('option');
        opt.value = pair[0]; opt.textContent = pair[1];
        cotSelect.appendChild(opt);
      });
      cotSelect.value = thinkingMode;
      cotSelect.addEventListener('change', function() {
        thinkingMode = cotSelect.value;
        persistPref('cotMode', thinkingMode);
        syncRenderedContent();
      });
      tabsControls.appendChild(cotSelect);
    }
    if (canToggleQuestion) {
      var questionLabel = document.createElement('label');
      questionLabel.className = 'question-toggle';
      var questionCheck = document.createElement('input');
      questionCheck.type = 'checkbox';
      questionCheck.checked = includeQuestion;
      var questionSlider = document.createElement('span');
      questionSlider.className = 'switch-slider';
      questionSlider.setAttribute('aria-hidden', 'true');
      var questionText = document.createElement('span');
      questionText.textContent = '包含提问';
      questionLabel.appendChild(questionCheck); questionLabel.appendChild(questionSlider); questionLabel.appendChild(questionText);
      questionCheck.addEventListener('change', function() {
        includeQuestion = questionCheck.checked;
        persistPref('includeQuestion', includeQuestion);
        syncRenderedContent();
      });
      tabsControls.appendChild(questionLabel);
    }
    tabs.appendChild(tabsControls);

    // Body
    var body = document.createElement('div');
    body.className = 'modal-body';

    var previewDiv = document.createElement('div');
    previewDiv.className = 'preview';
    previewDiv.innerHTML = window.ChatSavorMarkdown.render(markdown);

    var mdDiv = document.createElement('textarea');
    mdDiv.className = 'raw-md raw-md-editor';
    mdDiv.value = userEdited || !redactionEnabled() ? markdown : rawMd();
    mdDiv.textContent = mdDiv.value; // keeps .raw-md textContent assertions compatible
    mdDiv.style.display = 'none';
    var editTimer = null;
    function commitEditor() {
      if (editTimer) clearTimeout(editTimer);
      editTimer = null;
      userEdited = true;
      baseMarkdown = mdDiv.value;
      markdown = withRedaction(effectiveMd());
      refreshRenderedContent();
    }
    mdDiv.addEventListener('input', function() {
      if (editTimer) clearTimeout(editTimer);
      editTimer = setTimeout(commitEditor, 200);
    });

    body.appendChild(previewDiv);
    body.appendChild(mdDiv);
    var formulaDiv = document.createElement('div');
    formulaDiv.className = 'formula-list';
    formulaDiv.style.display = 'none';

    var codeDiv = document.createElement('div');
    codeDiv.className = 'code-list';
    codeDiv.style.display = 'none';
    var tableDiv = document.createElement('div');
    tableDiv.className = 'table-list';
    tableDiv.style.display = 'none';
    var diagramDiv = document.createElement('div');
    diagramDiv.className = 'diagram-list';
    diagramDiv.style.display = 'none';
    var codeBlocks = [];
    var tableBlocks = [];
    var diagramBlocks = [];

    function structuredFileName(block) {
      return block && block.filename ? block.filename : ('snippet_' + String((block && block.index || 0) + 1) + '.' + (block && block.lang ? block.lang : 'txt'));
    }

    function rebuildCodeTab(md) {
      codeBlocks = structuredApi ? structuredApi.extractCodeBlocks(md) : [];
      tabCode.textContent = '代码 (' + codeBlocks.length + ')';
      if (codeBlocks.length) {
        if (!tabCode.parentNode) tabGroup.appendChild(tabCode);
      } else if (tabCode.parentNode) {
        tabCode.parentNode.removeChild(tabCode);
        if (tabCode.classList.contains('active')) selectTab(tabPreview, previewDiv);
      }
      codeDiv.innerHTML = '';
      if (!codeBlocks.length) return;
      var bar = document.createElement('div');
      bar.className = 'structured-bar';
      var barLabel = document.createElement('strong');
      barLabel.textContent = '共 ' + codeBlocks.length + ' 段代码';
      var zipAll = makeBtn('打包全部代码 (.zip)', 'btn btn-secondary', function() {
        var meta = metaApi().getPageMeta(options.platformId, md);
        var baseName = metaApi().buildFilename(meta, 'zip').replace(/\.zip$/i, '');
        var result = structuredApi.buildCodeZip(codeBlocks, baseName);
        saveBlob(result.blob, result.filename);
        copyStatus.textContent = '✅ 已打包 ' + result.count + ' 段代码。';
      });
      bar.appendChild(barLabel); bar.appendChild(zipAll);
      var devHubApi = window.ChatSavorDevHub || null;
      if (devHubApi) {
        var tok = devHubApi.estimateTokenBreakdown({ markdown: md, question: options.question || '' });
        var tokBadge = document.createElement('span');
        tokBadge.style.cssText = 'font-size:11.5px;color:var(--cs-muted);padding:2px 6px;border:1px solid var(--cs-border);border-radius:6px;';
        tokBadge.textContent = '≈ ' + tok.total + ' tokens (代码 ' + tok.code + ')';
        bar.appendChild(tokBadge);
        var evo = devHubApi.mergeCodeEvolution(md);
        var changedFiles = evo.files.filter(function(f) { return f.changed && f.previousCode != null; });
        if (changedFiles.length) {
          var patchBtn = makeBtn('导出变更 .patch', 'btn btn-secondary', function() {
            var patchText = changedFiles.map(function(f) { return devHubApi.unifiedDiff(f.previousCode, f.latestCode, f.filename); }).filter(Boolean).join('\n\n');
            var meta = metaApi().getPageMeta(options.platformId, md);
            var patchName = metaApi().buildFilename(meta, 'patch');
            saveBlob(new Blob([patchText], { type: 'text/plain;charset=utf-8' }), patchName);
            copyStatus.textContent = '✅ 已导出 ' + changedFiles.length + ' 个文件的统一 Diff。';
          });
          bar.appendChild(patchBtn);
        }
        var engSel = document.createElement('select');
        engSel.className = 'cs-wechat-theme-sel';
        engSel.setAttribute('aria-label', '选择工程文档模板');
        [['context', 'CONTEXT.md'], ['adr', 'ADR.md'], ['issue', 'ISSUE.md'], ['pr', 'PR_SUMMARY.md']].forEach(function(pair) {
          var opt = document.createElement('option');
          opt.value = pair[0];
          opt.textContent = pair[1];
          engSel.appendChild(opt);
        });
        var engBtn = makeBtn('工程文档', 'btn btn-secondary', function() {
          var meta = metaApi().getPageMeta(options.platformId, md);
          var docMd = devHubApi.buildEngineeringDoc(engSel.value, {
            title: meta.title || options.platform || 'AI',
            platform: meta.platform || options.platformId || 'AI',
            question: options.question || '',
            markdown: md
          });
          var baseName = metaApi().buildFilename(meta, 'md').replace(/\.md$/i, '');
          saveBlob(new Blob([docMd], { type: 'text/markdown;charset=utf-8' }), baseName + '_' + engSel.value + '.md');
          copyStatus.textContent = '✅ 已导出工程文档（' + engSel.value.toUpperCase() + '）。';
        });
        bar.appendChild(engSel);
        bar.appendChild(engBtn);
      }
      codeDiv.appendChild(bar);
      codeBlocks.forEach(function(block) {
        var card = document.createElement('div');
        card.className = 'structured-card code-card';
        var head = document.createElement('div');
        head.className = 'structured-head';
        var name = document.createElement('strong');
        name.textContent = String(block.lang || 'text').toUpperCase() + ' · ' + block.lineCount + ' 行';
        var fileTag = document.createElement('code');
        fileTag.textContent = structuredFileName(block);
        var spacer = document.createElement('span');
        spacer.className = 'spacer';
        var copyBtn = makeBtn('复制代码', 'btn btn-secondary', function() {
          copyWithFeedback(copyBtn, function() { return window.ChatSavorMarkdown.copyText(block.code); });
        });
        var downloadBtn = makeBtn('下载单文件', 'btn btn-secondary', function() {
          saveBlob(new Blob([block.code], { type: 'text/plain;charset=utf-8' }), structuredFileName(block));
        });
        head.appendChild(name); head.appendChild(fileTag); head.appendChild(spacer);
        head.appendChild(copyBtn); head.appendChild(downloadBtn);
        var pre = document.createElement('pre');
        pre.textContent = block.code;
        card.appendChild(head); card.appendChild(pre);
        codeDiv.appendChild(card);
      });
    }

    function rebuildTableTab(md) {
      tableBlocks = structuredApi ? structuredApi.extractTables(md) : [];
      tabTable.textContent = '表格 (' + tableBlocks.length + ')';
      if (tableBlocks.length) {
        if (!tabTable.parentNode) tabGroup.appendChild(tabTable);
      } else if (tabTable.parentNode) {
        tabTable.parentNode.removeChild(tabTable);
        if (tabTable.classList.contains('active')) selectTab(tabPreview, previewDiv);
      }
      tableDiv.innerHTML = '';
      if (!tableBlocks.length) return;
      var bar = document.createElement('div');
      bar.className = 'structured-bar';
      var barLabel = document.createElement('strong');
      barLabel.textContent = '共 ' + tableBlocks.length + ' 张表格';
      var copyAllTablesMd = makeBtn('复制全部表格 MD', 'btn btn-secondary', function() {
        var allMd = tableBlocks.map(function(t) { return structuredApi.tableToMarkdown(t); }).filter(Boolean).join('\n\n');
        copyWithFeedback(copyAllTablesMd, function() { return window.ChatSavorMarkdown.copyText(allMd).then(function() { return true; }); });
      });
      bar.appendChild(barLabel);
      bar.appendChild(copyAllTablesMd);
      tableDiv.appendChild(bar);
      tableBlocks.forEach(function(table) {
        var card = document.createElement('div');
        card.className = 'structured-card table-card';
        var head = document.createElement('div');
        head.className = 'structured-head';
        var name = document.createElement('strong');
        name.textContent = '表格 ' + table.index + ' · ' + table.rowCount + ' 行 × ' + table.colCount + ' 列';
        var spacer = document.createElement('span');
        spacer.className = 'spacer';
        var copyMd = makeBtn('复制 MD', 'btn btn-secondary', function() {
          copyWithFeedback(copyMd, function() { return window.ChatSavorMarkdown.copyText(structuredApi.tableToMarkdown(table)).then(function() { return true; }); });
        });
        var copyTsv = makeBtn('复制 TSV (Excel)', 'btn btn-secondary', function() {
          copyWithFeedback(copyTsv, function() { return window.ChatSavorMarkdown.copyText(structuredApi.tableToTsv(table)).then(function() { return true; }); });
        });
        var downloadCsv = makeBtn('下载 .csv', 'btn btn-secondary', function() {
          var meta = metaApi().getPageMeta(options.platformId, md);
          var baseName = metaApi().buildFilename(meta, 'csv').replace(/\.csv$/i, '');
          saveBlob(new Blob([structuredApi.tableToCsv(table)], { type: 'text/csv;charset=utf-8' }), baseName + '_table' + table.index + '.csv');
        });
        head.appendChild(name); head.appendChild(spacer); head.appendChild(copyMd); head.appendChild(copyTsv); head.appendChild(downloadCsv);
        var scroll = document.createElement('div');
        scroll.className = 'structured-scroll';
        var domTable = document.createElement('table');
        var thead = document.createElement('thead');
        var headRow = document.createElement('tr');
        table.headers.forEach(function(cell) {
          var th = document.createElement('th');
          th.textContent = cell;
          headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        var tbody = document.createElement('tbody');
        table.rows.forEach(function(row) {
          var tr = document.createElement('tr');
          row.forEach(function(cell) {
            var td = document.createElement('td');
            td.textContent = cell;
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        domTable.appendChild(thead); domTable.appendChild(tbody);
        scroll.appendChild(domTable);
        card.appendChild(head); card.appendChild(scroll);
        tableDiv.appendChild(card);
      });
    }

    function rasterizeDiagramToPngBlob(diagram, scale) {
      return new Promise(function(resolve, reject) {
        if (!diagram || !diagram.dataUri) { reject(new Error('无效的 SVG 图表')); return; }
        var img = new Image();
        img.onload = function() {
          try {
            var w = diagram.width || img.naturalWidth || 800;
            var h = diagram.height || img.naturalHeight || 600;
            var factor = scale || 2;
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(w * factor));
            canvas.height = Math.max(1, Math.round(h * factor));
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(function(blob) {
              if (!blob) reject(new Error('PNG 生成失败'));
              else resolve(blob);
            }, 'image/png');
          } catch (err) { reject(err); }
        };
        img.onerror = function() { reject(new Error('SVG 渲染失败')); };
        img.src = diagram.dataUri;
      });
    }

    function rebuildDiagramTab(md) {
      diagramBlocks = structuredApi && typeof structuredApi.extractDiagrams === 'function' ? structuredApi.extractDiagrams(md) : [];
      tabDiagram.textContent = tModal('modalTabDiagrams', '图表') + ' (' + diagramBlocks.length + ')';
      if (diagramBlocks.length) {
        if (!tabDiagram.parentNode) tabGroup.appendChild(tabDiagram);
      } else if (tabDiagram.parentNode) {
        tabDiagram.parentNode.removeChild(tabDiagram);
        if (tabDiagram.classList.contains('active')) selectTab(tabPreview, previewDiv);
      }
      diagramDiv.innerHTML = '';
      if (!diagramBlocks.length) return;
      var svgCount = diagramBlocks.filter(function(d) { return d.kind === 'svg'; }).length;
      var mmdCount = diagramBlocks.length - svgCount;
      var bar = document.createElement('div');
      bar.className = 'structured-bar';
      var barLabel = document.createElement('strong');
      barLabel.textContent = '共 ' + diagramBlocks.length + ' 张图表' + (svgCount && mmdCount ? ('（流程图/SVG ' + svgCount + ' · Mermaid ' + mmdCount + '）') : '');
      bar.appendChild(barLabel);
      if (typeof structuredApi.buildDiagramZip === 'function' && window.ChatSavorZip) {
        var zipDiagrams = makeBtn('打包全部图表 (.zip)', 'btn btn-secondary', function() {
          var meta = metaApi().getPageMeta(options.platformId, md);
          var baseName = metaApi().buildFilename(meta, 'zip').replace(/\.zip$/i, '');
          var res = structuredApi.buildDiagramZip(diagramBlocks, baseName);
          saveBlob(res.blob, res.filename);
          copyStatus.textContent = '✅ 已打包 ' + res.count + ' 张图表。';
        });
        bar.appendChild(zipDiagrams);
      }
      diagramDiv.appendChild(bar);

      diagramBlocks.forEach(function(diagram) {
        var card = document.createElement('div');
        card.className = 'structured-card diagram-card';
        var head = document.createElement('div');
        head.className = 'structured-head';
        var name = document.createElement('strong');
        var dimText = diagram.width && diagram.height ? (' · ' + diagram.width + ' × ' + diagram.height) : '';
        name.textContent = (diagram.kind === 'mermaid' ? 'Mermaid 图表 ' : '流程图 / SVG ') + diagram.index + dimText;
        var spacer = document.createElement('span');
        spacer.className = 'spacer';
        head.appendChild(name);
        head.appendChild(spacer);

        if (diagram.kind === 'svg') {
          var copyPng = makeBtn('复制 PNG', 'btn btn-secondary', function() {
            copyWithFeedback(copyPng, function() {
              if (!navigator.clipboard || typeof navigator.clipboard.write !== 'function' || typeof ClipboardItem !== 'function') {
                return Promise.reject(new Error('当前环境不支持复制图片，请点击「下载 .png」'));
              }
              return rasterizeDiagramToPngBlob(diagram, 2).then(function(blob) {
                return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function() { return true; });
              });
            });
          });
          copyPng.setAttribute('title', '高清光栅化为 PNG 复制到剪贴板，可直接粘贴到 PPT / Word / Notion');
          var downloadPng = makeBtn('下载 .png', 'btn btn-secondary', function() {
            rasterizeDiagramToPngBlob(diagram, 2).then(function(blob) {
              var meta = metaApi().getPageMeta(options.platformId, md);
              var baseName = metaApi().buildFilename(meta, 'png').replace(/\.png$/i, '');
              saveBlob(blob, baseName + '_diagram' + diagram.index + '.png');
            }).catch(function(err) { copyStatus.textContent = 'PNG 导出失败：' + String(err && err.message || err); });
          });
          var downloadSvg = makeBtn('下载 .svg', 'btn btn-secondary', function() {
            var meta = metaApi().getPageMeta(options.platformId, md);
            var baseName = metaApi().buildFilename(meta, 'svg').replace(/\.svg$/i, '');
            saveBlob(new Blob([diagram.svgText], { type: 'image/svg+xml;charset=utf-8' }), baseName + '_diagram' + diagram.index + '.svg');
          });
          var copyMd = makeBtn('复制 MD', 'btn btn-secondary', function() {
            copyWithFeedback(copyMd, function() { return window.ChatSavorMarkdown.copyText(diagram.markdown).then(function() { return true; }); });
          });
          head.appendChild(copyPng); head.appendChild(downloadPng); head.appendChild(downloadSvg); head.appendChild(copyMd);

          var previewBox = document.createElement('div');
          previewBox.className = 'diagram-preview';
          var img = document.createElement('img');
          img.setAttribute('alt', diagram.alt || ('Diagram ' + diagram.index));
          img.setAttribute('src', diagram.dataUri);
          previewBox.appendChild(img);
          card.appendChild(head);
          card.appendChild(previewBox);
        } else {
          var copyMmdMd = makeBtn('复制 MD', 'btn btn-secondary', function() {
            copyWithFeedback(copyMmdMd, function() { return window.ChatSavorMarkdown.copyText(diagram.markdown).then(function() { return true; }); });
          });
          var copyMmdSrc = makeBtn('复制源码', 'btn btn-secondary', function() {
            copyWithFeedback(copyMmdSrc, function() { return window.ChatSavorMarkdown.copyText(diagram.source).then(function() { return true; }); });
          });
          var downloadMmd = makeBtn('下载 .mmd', 'btn btn-secondary', function() {
            var meta = metaApi().getPageMeta(options.platformId, md);
            var baseName = metaApi().buildFilename(meta, 'mmd').replace(/\.mmd$/i, '');
            saveBlob(new Blob([diagram.source], { type: 'text/plain;charset=utf-8' }), baseName + '_diagram' + diagram.index + '.mmd');
          });
          head.appendChild(copyMmdMd); head.appendChild(copyMmdSrc); head.appendChild(downloadMmd);

          var pre = document.createElement('pre');
          pre.textContent = diagram.source;
          card.appendChild(head);
          card.appendChild(pre);
        }
        diagramDiv.appendChild(card);
      });
    }

    function rebuildStructured(md) {
      if (!structuredApi) return;
      rebuildCodeTab(md);
      rebuildTableTab(md);
      rebuildDiagramTab(md);
    }

    // Single source of truth for formula tab count, visibility and list items.
    var onlyDisplayFormulas = false;
    function renderFormulaPreviewHtml(formula) {
      return (window.ChatSavorModalTabs && typeof window.ChatSavorModalTabs.renderFormulaPreviewHtml === 'function')
        ? window.ChatSavorModalTabs.renderFormulaPreviewHtml(formula) : '';
    }

    function rebuildFormulas(md) {
      var nextFormulas = window.ChatSavorMarkdown.getFormulas(md);
      tabFormulas.textContent = '公式 (' + nextFormulas.length + ')';
      if (nextFormulas.length) {
        if (!tabFormulas.parentNode) tabGroup.appendChild(tabFormulas);
      } else if (tabFormulas.parentNode) {
        tabFormulas.parentNode.removeChild(tabFormulas);
        if (tabFormulas.classList.contains('active')) selectTab(tabPreview, previewDiv);
      }
      formulaDiv.innerHTML = '';
      if (!nextFormulas.length) return;
      var displayCount = nextFormulas.filter(function(f) { return f.display; }).length;
      var inlineCount = nextFormulas.length - displayCount;
      var bar = document.createElement('div');
      bar.className = 'structured-bar';
      var barLabel = document.createElement('strong');
      barLabel.textContent = '共 ' + nextFormulas.length + ' 条公式（独立 ' + displayCount + ' · 行内 ' + inlineCount + '）';
      bar.appendChild(barLabel);
      if (displayCount > 0 && inlineCount > 0) {
        var filterBtn = makeBtn(onlyDisplayFormulas ? '✓ 仅独立公式' : '仅看独立公式', 'btn btn-secondary', function() {
          onlyDisplayFormulas = !onlyDisplayFormulas;
          rebuildFormulas(md);
        });
        bar.appendChild(filterBtn);
      }
      var copyAllFormulas = makeBtn('复制全部 MD', 'btn btn-secondary', function() {
        var list = onlyDisplayFormulas ? nextFormulas.filter(function(f) { return f.display; }) : nextFormulas;
        var allMd = list.map(function(f) { return f.display ? ('$$\n' + f.latex + '\n$$') : ('$' + f.latex + '$'); }).join('\n\n');
        copyWithFeedback(copyAllFormulas, function() { return window.ChatSavorMarkdown.copyText(allMd); });
      });
      bar.appendChild(copyAllFormulas);
      formulaDiv.appendChild(bar);

      nextFormulas.forEach(function(formula, index) {
        if (onlyDisplayFormulas && !formula.display) return;
        var item = document.createElement('div');
        item.className = 'formula-item';
        var head = document.createElement('div');
        head.className = 'structured-head';
        var label = document.createElement('strong');
        label.textContent = (formula.display ? '独立公式 ' : '行内公式 ') + (index + 1);
        var spacer = document.createElement('span');
        spacer.className = 'spacer';
        var formulaMd = formula.display ? ('$$\n' + formula.latex + '\n$$') : ('$' + formula.latex + '$');
        var copyFormulaMd = makeBtn('复制 MD', 'btn btn-secondary', function() {
          copyWithFeedback(copyFormulaMd, function() { return window.ChatSavorMarkdown.copyText(formulaMd); });
        });
        var copyFormula = makeBtn('复制 LaTeX', 'btn btn-secondary', function() {
          copyWithFeedback(copyFormula, function() { return window.ChatSavorMarkdown.copyText(formula.latex); });
        });
        var copyFormulaPpt = makeBtn('复制 PPT', 'btn btn-secondary', function() {
          copyWithFeedback(copyFormulaPpt, function() { return window.ChatSavorMarkdown.copyFormulaForPpt(formula.latex, formula.display); });
        });
        copyFormulaPpt.setAttribute('title', '复制为 Office MathML，可直接粘贴到 PowerPoint / Word 变成可编辑公式');
        head.appendChild(label); head.appendChild(spacer); head.appendChild(copyFormulaMd); head.appendChild(copyFormula); head.appendChild(copyFormulaPpt);
        item.appendChild(head);

        var renderedHtml = renderFormulaPreviewHtml(formula);
        if (renderedHtml) {
          var previewBox = document.createElement('div');
          previewBox.className = 'formula-preview' + (formula.display ? ' is-display' : '');
          previewBox.innerHTML = renderedHtml;
          item.appendChild(previewBox);
        }

        var source = document.createElement('pre');
        source.textContent = formula.latex;
        item.appendChild(source);
        formulaDiv.appendChild(item);
      });
    }

    function bindQuestionFolding() {
      previewDiv.querySelectorAll('.cs-question-block').forEach(function(card) {
        var questionBody = card.querySelector('.cs-question-body');
        if (!questionBody || (questionBody.textContent.length <= 360 && questionBody.scrollHeight <= 200)) return;
        card.classList.add('is-collapsed');
        var expand = document.createElement('button');
        expand.type = 'button'; expand.className = 'cs-question-expand-btn';
        expand.textContent = '展开完整提问'; expand.setAttribute('aria-expanded', 'false');
        expand.addEventListener('click', function() {
          var collapsed = card.classList.toggle('is-collapsed');
          expand.textContent = collapsed ? '展开完整提问' : '收起提问';
          expand.setAttribute('aria-expanded', String(!collapsed));
        });
        card.appendChild(expand);
      });
    }

    function refreshRenderedContent() {
      previewDiv.innerHTML = window.ChatSavorMarkdown.render(markdown);
      // The editor always shows the un-redacted source so the toggle stays reversible.
      var editorText = redactionEnabled() ? rawMd() : markdown;
      mdDiv.value = editorText;
      mdDiv.textContent = editorText;
      docStats.textContent = String(markdown.length) + ' 字符' + (options.turnsCount ? ' · ' + options.turnsCount + ' 轮' : '');
      updateRedactionBadge();
      rebuildFormulas(markdown);
      rebuildStructured(markdown);
      bindQuestionFolding();
    }

    function updateRedactionBadge() {
      if (!redactBadge) return;
      var enabled = redactionEnabled();
      redactBadge.textContent = enabled ? redactionBadge(redactionState.count) : '';
      redactBadge.classList.toggle('active', !!enabled);
      redactBadge.setAttribute('data-count', String(redactionState.count || 0));
      if (redactCheck) redactCheck.checked = enabled;
    }

    function syncRenderedContent() {
      if (editTimer) clearTimeout(editTimer);
      editTimer = null;
      if (userEdited || mdDiv.value !== markdown) {
        var text = mdDiv.value;
        var mdApi = window.ChatSavorMarkdown;
        // Only peel wrappers that this modal added, never a lookalike in the answer.
        if (renderedQuestion && mdApi.stripQuestionBlock) text = mdApi.stripQuestionBlock(text);
        if (thinking && renderedThinkingMode !== 'omit') text = stripThinkingBlock(text);
        baseMarkdown = text;
      }
      userEdited = false;
      markdown = withRedaction(effectiveMd());
      renderedQuestion = includeQuestion;
      renderedThinkingMode = thinkingMode;
      refreshRenderedContent();
    }

    var copyStatus = document.createElement('p');
    copyStatus.className = 'copy-status';
    copyStatus.setAttribute('role', 'status');

    var modalActions = window.ChatSavorModalActions;
    function setStatus(text, kind) { return modalActions.setStatus(copyStatus, text, kind); }
    function cooldownBtn(button, durationMs) { return modalActions.cooldownBtn(button, durationMs); }
    function flashBtnSuccess(button, label, durationMs) { return modalActions.flashBtnSuccess(button, label, durationMs); }
    function resetBtnState(button) { return modalActions.resetBtnState(button); }
    var runWithModules = modalActions.createModuleRunner({
      ensureModules: ensureModules,
      moduleErrorText: moduleErrorText,
      statusEl: copyStatus,
    });

    function ankiPairsFromMarkdown(source) {
      var sections = String(source || '').split(/\n\s*---\s*\n/);
      var pairs = [];
      var pendingQuestion = '';
      sections.forEach(function(rawSection) {
        var section = String(rawSection || '').trim();
        if (!section || /^##\s*目录\s*$/m.test(section)) return;
        var user = /^##\s+(?:👤\s*)?(?:User|提问\s*\d*)\s*\n+([\s\S]*)$/i.exec(section);
        if (user) { pendingQuestion = user[1].trim(); return; }
        var assistant = /^##\s+(?:🤖\s*)?(?:Assistant|回答\s*\d*)\s*\n+([\s\S]*)$/i.exec(section);
        if (assistant) {
          pairs.push({ question: pendingQuestion, answer: assistant[1].trim() });
          pendingQuestion = '';
          return;
        }
        var heading = /^##\s+Q\d*：[^\n]+\n+###\s*提问\s*\n+([\s\S]*?)\n+###\s*回答\s*\n+([\s\S]*)$/i.exec(section);
        if (heading) {
          pairs.push({ question: heading[1].trim(), answer: heading[2].trim() });
          return;
        }
        var lines = section.split('\n');
        if (/^>\s*\[!question\]/i.test(lines[0] || '')) {
          var qLines = [];
          var i = 1;
          for (; i < lines.length && /^>/.test(lines[i]); i++) qLines.push(lines[i].replace(/^>\s?/, ''));
          pairs.push({ question: qLines.join('\n').trim(), answer: lines.slice(i).join('\n').trim() });
          return;
        }
        pairs.push({ question: '', answer: section });
      });
      return pairs.filter(function(pair) { return pair.question || pair.answer; });
    }

    function currentAnkiPairs() {
      var supplied = !userEdited && baseMarkdown === originalBaseMarkdown && Array.isArray(options.qaPairs) ? options.qaPairs : null;
      var source = withRedaction(effectiveMd());
      var pairs = supplied ? supplied.map(function(pair) {
        return {
          question: applyRedaction(pair && (pair.question || pair.questionMd) || '').text,
          answer: applyRedaction(pair && (pair.answer || pair.answerMd || pair.markdown) || '').text,
          platform: pair && pair.platform || ''
        };
      }) : ((options.mode === 'conversation' || options.mode === 'multi-qa' || options.mode === 'selection')
        ? ankiPairsFromMarkdown(source)
        : [{ question: applyRedaction(question || '').text, answer: source, platform: '' }]);
      return pairs.filter(function(pair) { return pair.question || pair.answer; });
    }

    var threadPanel = document.createElement('section');
    threadPanel.className = 'cs-thread-preview';
    threadPanel.hidden = true;
    threadPanel.setAttribute('aria-label', 'X Thread 拆条预览');
    function renderThreadPreview(items) {
      if (!window.ChatSavorModalThread || typeof window.ChatSavorModalThread.renderThreadPreview !== 'function') return;
      window.ChatSavorModalThread.renderThreadPreview(threadPanel, items, {
        makeBtn: makeBtn,
        setBtnLabel: setBtnLabel,
        copyPlainText: copyPlainText,
        onStatus: function(msg) { copyStatus.textContent = msg; }
      });
    }

    function copyWithFeedback(button, action) {
      var label = button.textContent;
      action().then(function(rich) {
        setBtnLabel(button, '✅ 已复制');
        copyStatus.textContent = rich === false && button === btnRich ? '当前浏览器未能复制富文本，已改为复制 Markdown。' : '';
        setTimeout(function() { setBtnLabel(button, label); }, 1500);
      }).catch(function() {
        copyStatus.textContent = '复制失败，请在 Markdown 或公式页选中内容后手动复制。';
      });
    }

    rebuildFormulas(markdown);
    rebuildStructured(markdown);
    updateRedactionBadge();
    body.appendChild(formulaDiv);
    body.appendChild(codeDiv);
    body.appendChild(tableDiv);
    body.appendChild(diagramDiv);

    function selectTab(activeTab, activeView) {
      [tabPreview, tabMarkdown, tabFormulas, tabCode, tabTable, tabDiagram].forEach(function(tab) { tab.classList.toggle('active', tab === activeTab); });
      [previewDiv, mdDiv, formulaDiv, codeDiv, tableDiv, diagramDiv].forEach(function(view) { view.style.display = view === activeView ? '' : 'none'; });
    }

    tabPreview.addEventListener('click', function() {
      selectTab(tabPreview, previewDiv);
    });
    tabMarkdown.addEventListener('click', function() {
      selectTab(tabMarkdown, mdDiv);
    });
    tabFormulas.addEventListener('click', function() { selectTab(tabFormulas, formulaDiv); });
    tabCode.addEventListener('click', function() { selectTab(tabCode, codeDiv); });
    tabTable.addEventListener('click', function() { selectTab(tabTable, tableDiv); });
    tabDiagram.addEventListener('click', function() { selectTab(tabDiagram, diagramDiv); });

    var compatibility = document.createElement('p');
    compatibility.className = 'compatibility';
    compatibility.textContent = 'Obsidian：复制 Markdown。Notion：可尝试富文本粘贴或导入 .md；未识别的公式请用 Ctrl/Cmd+Shift+E 或 /math，再粘贴“公式”页的 LaTeX。';
    var errors = previewDiv.querySelectorAll('.math-error').length;
    if (errors) compatibility.textContent += ' 有 ' + errors + ' 个公式无法预览，已保留原始 LaTeX。';
    var unconverted = previewDiv.querySelector('[data-chatsavor-unconverted-math]');
    if (unconverted) compatibility.textContent += ' 部分公式缺少 LaTeX 源码，已保留原始内容，请检查目标应用中的显示。';

    // Footer
    var footer = document.createElement('div');
    footer.className = 'modal-footer';
    footer.addEventListener('click', function() { if (editTimer) commitEditor(); }, true);

    var btnMd = makeBtn('.md', 'btn btn-format', function() {
      if (btnMd.disabled) return;
      downloadText(markdown, 'md', 'text/markdown');
      setStatus(tModal('modalMdTriggered', '✅ 已触发 Markdown (.md) 下载，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
      cooldownBtn(btnMd, 1200);
    });
    var btnPdf = makeBtn('.pdf', 'btn btn-format', function() {
      if (btnPdf.disabled) return;
      btnPdf.dataset.csOrigLabel = btnPdf.dataset.csOrigLabel || btnPdf.textContent;
      btnPdf.disabled = true;
      btnPdf.classList.remove('is-success');
      setBtnLabel(btnPdf, tModal('modalPdfGenerating', '正在生成 PDF…'));
      setStatus(tModal('modalPdfGenerating', '正在生成 PDF…'), 'info');
      var prepared = exportPlain(markdown, 'pdf');
      Promise.resolve(downloadPdf(markdown, prepared)).then(function() {
        setStatus(tModal('modalPdfSubmitted', '✅ 已提交 PDF 生成，请留意新打开的预览页或保存弹窗。'), 'success');
        resetBtnState(btnPdf);
      }).catch(function(error) {
        resetBtnState(btnPdf);
        setStatus('PDF 生成失败：' + (error && error.message || error), 'error');
      });
    });
    var formatBarMod = window.ChatSavorModalExportBar;
    var formatBtns = formatBarMod && typeof formatBarMod.createFormatButtons === 'function'
      ? formatBarMod.createFormatButtons({
        makeBtn: makeBtn,
        runWithModules: runWithModules,
        exportPlain: exportPlain,
        getMarkdown: function() { return markdown; },
        getPageMeta: function(md) { var meta = metaApi(); return meta ? meta.getPageMeta(null, md) : {}; },
        frontmatterEnabled: frontmatterEnabled,
        setStatus: setStatus,
        saveBlob: saveBlob,
        downloadBlob: downloadBlob,
        singleFileHtml: singleFileHtml,
        escapeHtml: escapeHtml,
        cooldownBtn: cooldownBtn,
        setBtnLabel: setBtnLabel,
        flashBtnSuccess: flashBtnSuccess,
        resetBtnState: resetBtnState,
        saveHistory: saveHistory,
        tModal: tModal
      })
      : null;
    var btnDocx = formatBtns ? formatBtns.btnDocx : makeBtn('.docx', 'btn btn-format', function() {
      runWithModules('docx', btnDocx, 'Word 生成', function() {
        var prepared = exportPlain(markdown, 'docx');
        var docxApi = window.ChatSavorDocx;
        if (!docxApi || typeof docxApi.build !== 'function') throw new Error('Word 导出模块注入后仍不可用。');
        var filename = prepared.filename.replace(/\.docx$/, '') + '.docx';
        if (docxApi.needsAsyncMedia && docxApi.needsAsyncMedia(prepared.text)) {
          setStatus('正在嵌入高清图表到 Word…', 'info');
          return Promise.resolve(docxApi.buildAsync(prepared.text)).then(function(blob) {
            if (!blob || blob.size === 0) throw new Error('结果为空，请重试。');
            saveBlob(blob, filename);
            setStatus(tModal('modalDocxImagesDone', '✅ 已生成 Word（图片已嵌入为高清 PNG），请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
            cooldownBtn(btnDocx, 1200);
          });
        }
        var blob = docxApi.build(prepared.text);
        saveBlob(blob, filename);
        setStatus(tModal('modalDocxDone', '✅ 已生成 Word (.docx)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
        cooldownBtn(btnDocx, 1200);
      });
    });
    var btnTex = formatBtns ? formatBtns.btnTex : makeBtn('.tex', 'btn btn-format', function() {
      runWithModules('latex', btnTex, 'LaTeX 导出', function() {
        var prepared = exportPlain(markdown, 'tex');
        var latexApi = window.ChatSavorLatex;
        if (!latexApi || typeof latexApi.build !== 'function') throw new Error('LaTeX 导出模块注入后仍不可用。');
        var tex = latexApi.build(prepared.text, prepared.meta || {});
        downloadBlob(tex, prepared.filename, 'application/x-tex');
        setStatus(tModal('modalTexDone', '✅ 已导出 LaTeX (.tex)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
        cooldownBtn(btnTex, 1200);
      });
    });
    var btnHtml = formatBtns ? formatBtns.btnHtml : makeBtn('.html', 'btn btn-format', function() {
      if (btnHtml.disabled) return;
      var prepared = exportPlain(markdown, 'html');
      var body = window.ChatSavorMarkdown ? window.ChatSavorMarkdown.render(prepared.text) : '<pre>' + escapeHtml(prepared.text) + '</pre>';
      downloadBlob(singleFileHtml(body, prepared.meta && prepared.meta.title || 'AI Response'), prepared.filename, 'text/html');
      setStatus(tModal('modalHtmlTriggered', '✅ 已触发 HTML (.html) 下载，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
      cooldownBtn(btnHtml, 1200);
    });
    var btnZip = formatBtns ? formatBtns.btnZip : makeBtn('.zip (离线含图)', 'btn btn-format', function() {
      var pkg = window.ChatSavorAssets;
      if (!pkg || typeof pkg.buildMarkdownZip !== 'function') { setStatus('离线打包模块尚未加载。', 'error'); return; }
      if (btnZip.disabled) return;
      btnZip.dataset.csOrigLabel = btnZip.dataset.csOrigLabel || btnZip.textContent;
      btnZip.disabled = true;
      btnZip.classList.remove('is-success');
      setBtnLabel(btnZip, tModal('modalZipPacking', '正在打包…'));
      var meta = metaApi();
      var pageMeta = meta ? meta.getPageMeta(null, markdown) : {};
      setStatus(tModal('modalZipPacking', '正在打包离线资源…'), 'info');
      var ok = false;
      pkg.buildMarkdownZip(markdown, pageMeta, frontmatterEnabled(), function(prog) {
        if (!prog || !prog.total) return;
        var label = '正在抓取图片 ' + prog.current + '/' + prog.total + '…';
        var failHint = prog.failed ? '（失败 ' + prog.failed + '）' : '';
        setBtnLabel(btnZip, prog.current + '/' + prog.total);
        setStatus(label + failHint, 'info');
      }).then(function(result) {
        if (!result.blob || result.blob.size === 0) { setStatus('打包失败：生成结果为空，请重试。', 'error'); return; }
        saveBlob(result.blob, result.filename);
        setTimeout(function() { saveHistory(markdown, pageMeta); }, 0);
        ok = true;
        var failedList = Array.isArray(result.stats.failedUrls) ? result.stats.failedUrls : [];
        var failedDetail = result.stats.failed
          ? (result.stats.failed + ' 张外链失败保留原地址' + (failedList.length ? '（如：' + failedList.slice(0, 2).join('、') + (failedList.length > 2 ? ' 等' : '') + '）' : ''))
          : '无失败项';
        setStatus('✅ 已打包：' + result.stats.fetched + ' 张图片内联，' +
          failedDetail +
          '；请留意浏览器保存弹窗（系统弹框可能略有延迟）。', 'success');
      }).catch(function(error) { setStatus('打包失败：' + (error && error.message || error), 'error'); })
        .then(function() {
          if (ok) flashBtnSuccess(btnZip, tModal('modalZipPacked', '✓ 已打包'), 1200);
          else resetBtnState(btnZip);
        });
    });

    var btnCopy = makeBtn(tModal('modalBtnCopyMd', '复制 Markdown'), 'btn btn-primary', function() {
      copyWithFeedback(btnCopy, function() { return window.ChatSavorMarkdown.copy(markdown, false); });
    });
    var btnRich = makeBtn(tModal('modalBtnCopyRich', '复制富文本'), 'btn btn-secondary', function() {
      copyWithFeedback(btnRich, function() { return window.ChatSavorMarkdown.copy(markdown, true); });
    });
    var btnObsidian = makeBtn(tModal('modalBtnObsidian', '发送到 Obsidian'), 'btn btn-secondary btn-obsidian', function() {
      var meta = metaApi();
      var pageMeta = meta ? meta.getPageMeta(null, markdown) : { title: 'AI Response', platformId: 'generic' };
      var noteContent = meta ? meta.withFrontmatter(markdown, pageMeta, frontmatterEnabled()) : markdown;
      var uri = buildObsidianUri(noteContent, pageMeta);
      if (uri.length > 30000) {
        copyStatus.textContent = '内容超过 Obsidian URI 长度限制（30,000 字符），请改用“下载 .md”后手动放入库中。';
        return;
      }
      saveHistory(markdown, pageMeta);
      window.location.href = uri;
    });
    var btnVault = makeBtn(tModal('modalBtnVault', '保存到本地库'), 'btn btn-secondary', function() {
      var pkg = window.ChatSavorAssets;
      if (!pkg) { copyStatus.textContent = '离线资源模块尚未加载。'; return; }
      if (btnVault.disabled) return;
      btnVault.disabled = true;
      var meta = metaApi();
      var pageMeta = meta ? meta.getPageMeta(null, markdown) : {};
      var finalMd = meta ? meta.withFrontmatter(markdown, pageMeta, frontmatterEnabled()) : markdown;
      var vaultDir = savedVaultDir().replace(/^\/+|\/+$/g, '');
      copyStatus.textContent = '正在准备本地库保存…';
      pkg.collectAndFetchAssets(finalMd).then(function(result) {
        var assets = result.assets.map(function(a) {
          var bytes = a.bytes;
          var bin = '';
          for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          return { name: a.name, path: a.path, base64: btoa(bin), mimeType: a.mimeType };
        });
        if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
          copyStatus.textContent = '当前环境不支持本地库直写。'; return;
        }
        return new Promise(function(resolve) {
          chrome.runtime.sendMessage({
            type: 'CHATSAVOR_SAVE_TO_VAULT',
            vaultId: activeVaultId || undefined,
            subDir: vaultDir, filename: (meta ? meta.buildFilename(pageMeta, 'md') : 'ai-response.md'),
            markdown: result.markdown, assets: assets,
            writeMode: savedWriteMode(), dailySubDir: savedDailySubDir(),
            appendFilename: savedAppendFilename(),
          }, function(response) {
            if (chrome.runtime && chrome.runtime.lastError) {
              copyStatus.textContent = '保存失败：' + chrome.runtime.lastError.message;
              resolve();
              return;
            }
            if (response && response.ok && response.mode === 'silent') {
              saveHistory(markdown, pageMeta);
              var where = response.filename || 'note.md';
              copyStatus.textContent = response.appended
                ? '✅ 已追加到 ' + where + '（含 ' + assets.length + ' 张图片）'
                : '✅ 已静默保存到本地库（含 ' + assets.length + ' 张图片）';
            } else if (response && response.ok && response.mode === 'prompt') {
              copyStatus.textContent = '已打开授权页面，请点击确认保存到本地库。';
            } else {
              copyStatus.textContent = '保存失败：' + (response && response.error || '未知错误');
            }
            resolve();
          });
        });
      }).catch(function(error) { copyStatus.textContent = '保存失败：' + (error && error.message || error); })
        .then(function() { btnVault.disabled = false; });
    });

    var cardTheme = document.createElement('select');
    cardTheme.className = 'card-theme-select';
    [['light', '极简白'], ['dark', '深邃夜'], ['paper', '学术暖纸']].forEach(function(pair) {
      var opt = document.createElement('option');
      opt.value = pair[0]; opt.textContent = pair[1];
      cardTheme.appendChild(opt);
    });
    try { cardTheme.value = cachedPrefs.cardTheme || localStorage.getItem('chatsavor_card_theme') || 'light'; } catch (ignored) {}
    cardTheme.addEventListener('change', function() {
      persistPref('cardTheme', cardTheme.value);
      try { localStorage.setItem('chatsavor_card_theme', cardTheme.value); } catch (ignored) {}
    });

    // Social ratio presets (Phase 4 D). Defaults reproduce the historical card exactly.
    var cardLayout = document.createElement('select');
    cardLayout.className = 'card-layout-select';
    cardLayout.title = '长图比例预设';
    [['standard', '标准 760'], ['mobile', '手机 480'], ['xhs-3x4', '小红书 3:4']].forEach(function(pair) {
      var opt = document.createElement('option');
      opt.value = pair[0]; opt.textContent = pair[1];
      cardLayout.appendChild(opt);
    });
    try { cardLayout.value = savedCardLayout(); } catch (ignored) {}
    cardLayout.addEventListener('change', function() {
      persistPref('cardLayout', cardLayout.value);
      try { localStorage.setItem('chatsavor_cardLayout', cardLayout.value); } catch (ignored) {}
    });
    function cardRenderOptions() {
      return {
        theme: cardTheme.value,
        layoutPreset: cardLayout.value,
        showPageNumber: savedShowPageNumber(),
        footerSignature: savedFooterSignature(),
        customTheme: cachedPrefs.customCardTheme || null,
      };
    }
    var btnCopyCard = makeBtn(tModal('modalBtnCopyCard', '复制长图'), 'btn btn-secondary', function() {
      runWithModules('card', btnCopyCard, '长图生成', function() {
        var api = window.ChatSavorCardImage;
        if (!api || typeof api.renderToBlobs !== 'function') throw new Error('长图卡片模块注入后仍不可用。');
        var pageMeta = metaApi() ? metaApi().getPageMeta(null, markdown) : {};
        copyStatus.textContent = '正在生成高清长图…';
        return api.renderToBlobs(markdown, pageMeta, cardRenderOptions()).then(function(result) {
          if (!result.blobs.length || result.blobs[0].size === 0) throw new Error('渲染结果为空，请重试。');
          if (navigator.clipboard && typeof navigator.clipboard.write === 'function' && window.ClipboardItem) {
            return navigator.clipboard.write([new ClipboardItem({ 'image/png': result.blobs[0] })]).then(function() {
              saveHistory(markdown, pageMeta);
              copyStatus.textContent = result.sliced ? '已复制第 1/' + result.count + ' 张高清卡片；完整卡片请点“下载长图”。' : '已复制高清长图到剪贴板。';
            }).catch(function() { copyStatus.textContent = '剪贴板不支持图片，请改用“下载长图”。'; });
          }
          copyStatus.textContent = '当前浏览器不支持图片剪贴板，请改用“下载长图”。';
        });
      });
    });
    var btnDownloadCard = makeBtn(tModal('modalBtnDownloadCard', '下载长图'), 'btn btn-secondary', function() {
      runWithModules('card', btnDownloadCard, '长图生成', function() {
        var api = window.ChatSavorCardImage;
        if (!api || typeof api.renderToBlobs !== 'function') throw new Error('长图卡片模块注入后仍不可用。');
        var meta = metaApi();
        var pageMeta = meta ? meta.getPageMeta(null, markdown) : {};
        var base = meta ? meta.buildFilename(pageMeta, 'png').replace(/\.png$/, '') : 'ai-response';
        copyStatus.textContent = '正在生成高清长图…';
        return api.renderToBlobs(markdown, pageMeta, cardRenderOptions()).then(function(result) {
          if (!result.blobs.length || result.blobs[0].size === 0) throw new Error('渲染结果为空，请重试。');
          if (!result.sliced) { saveBlob(result.blobs[0], base + '.png'); saveHistory(markdown, pageMeta); copyStatus.textContent = '已下载高清长图。'; return; }
          var entries = result.blobs.map(function(blob, i) { return { name: 'card_' + String(i + 1).padStart(2, '0') + '.png', data: blob }; });
          var zipApi = window.ChatSavorZip;
          if (zipApi) {
            return Promise.all(entries.map(function(e) { return new Promise(function(resolve, reject) {
              var r = new FileReader();
              r.onload = function() { resolve({ name: e.name, data: new Uint8Array(r.result) }); };
              r.onerror = function() { reject(r.error || new Error('read card blob failed')); };
              r.readAsArrayBuffer(e.data);
            }); })).then(function(bytesEntries) {
              saveBlob(zipApi.pack(bytesEntries, 'application/zip'), base + '_cards.zip');
              saveHistory(markdown, pageMeta);
              copyStatus.textContent = '已下载 ' + result.count + ' 张高清卡片（ZIP）。';
            });
          }
          saveBlob(result.blobs[0], base + '.png');
          saveHistory(markdown, pageMeta);
          copyStatus.textContent = '已下载第 1 张卡片（ZIP 模块不可用）。';
        });
      });
    });

    // Frontmatter toggle → moved into .tabs-controls.
    var fmLabel = document.createElement('label');
    fmLabel.className = 'frontmatter-toggle';
    fmLabel.setAttribute('title', '在 .md / ZIP / 本地库 / Obsidian 导出中包含 YAML 元数据头');
    var fmCheck = document.createElement('input');
    fmCheck.type = 'checkbox';
    fmCheck.checked = frontmatterEnabled();
    fmCheck.addEventListener('change', function() { setFrontmatterEnabled(fmCheck.checked); });
    var fmSlider = document.createElement('span');
    fmSlider.className = 'switch-slider';
    fmSlider.setAttribute('aria-hidden', 'true');
    var fmText = document.createElement('span');
    fmText.textContent = 'Frontmatter';
    fmLabel.appendChild(fmCheck);
    fmLabel.appendChild(fmSlider);
    fmLabel.appendChild(fmText);
    tabsControls.appendChild(fmLabel);

    // ── Two-tier structured footer ──
    var footerTop = document.createElement('div');
    footerTop.className = 'footer-row-top';
    var actionGroup = document.createElement('div');
    actionGroup.className = 'action-group';
    actionGroup.appendChild(btnCopy);
    actionGroup.appendChild(btnRich);
    actionGroup.appendChild(btnObsidian);
    actionGroup.appendChild(btnVault);

    var cardCapsule = document.createElement('div');
    cardCapsule.className = 'card-capsule';
    cardCapsule.appendChild(cardTheme);
    cardCapsule.appendChild(cardLayout);
    var capsuleSep = document.createElement('span');
    capsuleSep.className = 'capsule-sep';
    capsuleSep.setAttribute('aria-hidden', 'true');
    cardCapsule.appendChild(capsuleSep);
    cardCapsule.appendChild(btnCopyCard);
    cardCapsule.appendChild(btnDownloadCard);

    footerTop.appendChild(actionGroup);
    footerTop.appendChild(cardCapsule);

    var footerBottom = document.createElement('div');
    footerBottom.className = 'footer-row-bottom';
    var dockLabel = document.createElement('span');
    dockLabel.className = 'dock-label';
    dockLabel.setAttribute('aria-hidden', 'true');
    dockLabel.textContent = tModal('modalDockExport', '导出文档');
    footerBottom.appendChild(dockLabel);
    footerBottom.appendChild(btnMd);
    footerBottom.appendChild(btnPdf);
    footerBottom.appendChild(btnDocx);
    footerBottom.appendChild(btnTex);
    footerBottom.appendChild(btnHtml);
    footerBottom.appendChild(btnZip);

    var preflightBadge = document.createElement('span');
    preflightBadge.className = 'preflight-badge';
    function updatePreflightBadge() {
      var mdStr = String(markdown || '');
      var bytes = 0;
      try { bytes = new Blob([mdStr]).size; } catch (ignored) { bytes = mdStr.length; }
      var sizeLabel = bytes >= 1024 ? ('~' + (bytes / 1024).toFixed(1) + ' KB') : (bytes + ' B');
      var imgCount = (mdStr.match(/!\[[^\]]*\]\(/g) || []).length;
      var parts = [sizeLabel];
      if (imgCount) parts.push(imgCount + ' 图');
      var warnCount = 0;
      if (!redactionEnabled()) {
        var rApi = redactorApi();
        if (rApi && typeof rApi.redact === 'function') {
          try { warnCount = (rApi.redact(mdStr, redactOptions()) || {}).count || 0; } catch (ignored) {}
        }
      }
      if (warnCount > 0) {
        preflightBadge.classList.add('is-warn');
        preflightBadge.setAttribute('role', 'button');
        preflightBadge.setAttribute('tabindex', '0');
        preflightBadge.setAttribute('title', '检测到 ' + warnCount + ' 处疑似敏感信息，点击开启隐私脱敏');
        preflightBadge.textContent = parts.join(' · ') + ' · ⚠️ ' + warnCount + ' 处未脱敏';
      } else {
        preflightBadge.classList.remove('is-warn');
        preflightBadge.removeAttribute('role');
        preflightBadge.removeAttribute('tabindex');
        preflightBadge.removeAttribute('title');
        preflightBadge.textContent = parts.join(' · ');
      }
    }
    preflightBadge.addEventListener('click', function() {
      if (!preflightBadge.classList.contains('is-warn')) return;
      var toggle = modal.querySelector('.redaction-toggle input[type="checkbox"]');
      if (toggle && !toggle.checked) {
        toggle.checked = true;
        toggle.dispatchEvent(new Event('change'));
        updatePreflightBadge();
      }
    });
    updatePreflightBadge();
    footerBottom.appendChild(preflightBadge);

    footer.appendChild(footerTop);
    footer.appendChild(footerBottom);

    // Structured export dock lives OUTSIDE .modal-footer so the exact 12-label
    // footer contract asserted by tests/multi-qa.test.cjs stays untouched.
    var structuredDock = document.createElement('div');
    structuredDock.className = 'structured-dock';
    function makeDockRow(labelText, extraClass) {
      var row = document.createElement('div');
      row.className = 'cs-dock-row' + (extraClass ? (' ' + extraClass) : '');
      var lab = document.createElement('span');
      lab.className = 'dock-label';
      lab.setAttribute('aria-hidden', 'true');
      lab.textContent = labelText;
      var items = document.createElement('div');
      items.className = 'cs-dock-items';
      row.appendChild(lab);
      row.appendChild(items);
      return { row: row, items: items, label: lab };
    }
    var rowData = makeDockRow(tModal('modalDockStructured', '数据与文档'));
    var rowPublish = makeDockRow('分发与复制');
    var dataItems = rowData.items;
    var publishItems = rowPublish.items;
    if (structuredApi) {
      structuredDock.appendChild(rowData.row);
      structuredDock.appendChild(rowPublish.row);

      var buildPayload = function() {
        var meta = metaApi().getPageMeta(options.platformId, markdown);
        var turn = { index: 0, question: includeQuestion ? (question || '') : '', answer: markdown, thinking: '' };
        return {
          platform: meta.platform,
          title: meta.title,
          sourceUrl: meta.url,
          mode: options.mode || 'single',
          turns: [turn],
        };
      };
      var structuredStatus = copyStatus;
      var makeStructuredBtn = function(label, format) {
        return makeBtn(label, 'btn btn-format', function() {
          var meta = metaApi().getPageMeta(options.platformId, markdown);
          var baseName = metaApi().buildFilename(meta, format).replace(new RegExp('\\.' + format + '$', 'i'), '');
          var text = structuredApi.buildStructuredExport(buildPayload(), format);
          saveBlob(new Blob([text], { type: format === 'jsonl' ? 'application/x-ndjson;charset=utf-8' : 'application/json;charset=utf-8' }), baseName + '.' + format);
          structuredStatus.textContent = '✅ 已导出结构化数据（.' + format + '）。';
        });
      };
      dataItems.appendChild(makeStructuredBtn('.json', 'json'));
      dataItems.appendChild(makeStructuredBtn('.jsonl', 'jsonl'));

      // Phase 4 offline reading/presentation forms. Buttons stay visible after
      // the builders move out of the static content-script list.
      var btnEpub = makeBtn('.epub', 'btn btn-format', function() {
        runWithModules('epub', btnEpub, 'EPUB 生成', function() {
          var epubApi = window.ChatSavorEpub;
          if (!epubApi || typeof epubApi.buildEpubBlob !== 'function') throw new Error('EPUB 模块注入后仍不可用。');
          var meta = metaApi().getPageMeta(options.platformId, markdown);
          var result = epubApi.buildEpubBlob(markdown, meta);
          saveBlob(result.blob, result.filename);
          copyStatus.textContent = '✅ 已生成 EPUB 3.0 电子书（' + result.chapters.length + ' 章）。';
        });
      });
      dataItems.appendChild(btnEpub);
      var btnSlides = makeBtn('.slides.html', 'btn btn-format', function() {
        runWithModules('slides', btnSlides, '幻灯片生成', function() {
          var slidesApi = window.ChatSavorSlides;
          if (!slidesApi || typeof slidesApi.buildSlidesHtml !== 'function') throw new Error('幻灯片模块注入后仍不可用。');
          var meta = metaApi().getPageMeta(options.platformId, markdown);
          var html = slidesApi.buildSlidesHtml(markdown, meta);
          saveBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), slidesApi.filenameFor(meta));
          copyStatus.textContent = '✅ 已生成离线幻灯片（键盘 ← → 翻页，O 总览，T 主题，F 全屏）。';
        });
      });
      dataItems.appendChild(btnSlides);
      var btnPptx = makeBtn('.pptx', 'btn btn-format', function() {
        runWithModules('pptx', btnPptx, 'PPTX 生成', function() {
          var pptxApi = window.ChatSavorPptx;
          if (!pptxApi || (typeof pptxApi.buildAsync !== 'function' && typeof pptxApi.build !== 'function')) throw new Error('PPTX 模块注入后仍不可用。');
          var meta = metaApi().getPageMeta(options.platformId, markdown);
          var prepared = exportPlain(markdown, 'pptx');
          var builder = typeof pptxApi.buildAsync === 'function'
            ? pptxApi.buildAsync(prepared.text, meta)
            : Promise.resolve(pptxApi.build(prepared.text, meta));
          return Promise.resolve(builder).then(function(blob) {
            saveBlob(blob, pptxApi.filenameFor(meta));
            saveHistory(markdown, meta);
            copyStatus.textContent = '✅ 已导出原生可编辑 PowerPoint（.pptx）。';
          });
        });
      });
      dataItems.appendChild(btnPptx);
      var btnAiPptx = makeBtn('✨ AI PPT', 'btn btn-format btn-ai-pptx', function() {
        runWithModules('ai-pptx', btnAiPptx, 'AI PPT 大纲', function() {
          var modalApi = window.ChatSavorAiPptxModal;
          if (!modalApi || typeof modalApi.open !== 'function') throw new Error('AI PPT 弹窗模块注入后仍不可用。');
          var meta = metaApi() ? metaApi().getPageMeta(options.platformId, markdown) : {};
          modalApi.open(markdown, {
            title: (meta && meta.title) || 'AI 演示文稿',
            aiConfig: (cachedPrefs && cachedPrefs.localAi) || { enabled: false }
          });
          copyStatus.textContent = '✨ 已打开 AI PPT 大纲编辑窗口。';
        });
      });
      dataItems.appendChild(btnAiPptx);
      var wechatThemeSel = document.createElement('select');
      wechatThemeSel.className = 'btn btn-format';
      wechatThemeSel.setAttribute('aria-label', '公众号排版主题');
      wechatThemeSel.style.cssText = 'padding:3px 6px;font-size:12px;';
      [
        { id: 'tech-blue', label: '科技蓝' },
        { id: 'minimal-ink', label: '极简黑' },
        { id: 'academic-warm', label: '学术暖纸' },
      ].forEach(function(t) {
        var opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.label;
        wechatThemeSel.appendChild(opt);
      });
      var btnWechat = makeBtn('复制公众号', 'btn btn-format', function() {
        runWithModules('wechat', btnWechat, '复制公众号排版', function() {
          var wechatApi = window.ChatSavorWechat;
          if (!wechatApi || typeof wechatApi.copyForWechat !== 'function') throw new Error('公众号排版模块注入后仍不可用。');
          var source = withRedaction(effectiveMd());
          return wechatApi.copyForWechat(source, { theme: wechatThemeSel.value, footnotes: true }).then(function(res) {
            copyStatus.textContent = res && res.ok
              ? '✅ 已复制公众号排版，可直接粘贴至微信编辑器。'
              : '⚠️ 复制公众号排版失败，请重试。';
          });
        });
      });
      var wechatPair = document.createElement('span');
      wechatPair.className = 'cs-tool-pair';
      wechatPair.appendChild(wechatThemeSel);
      wechatPair.appendChild(btnWechat);
      publishItems.appendChild(wechatPair);

      var socialPlatformSel = document.createElement('select');
      socialPlatformSel.className = 'btn btn-format social-platform-select';
      socialPlatformSel.setAttribute('aria-label', '分发平台');
      socialPlatformSel.title = '选择知乎、掘金、CSDN 或 X Thread 分发格式';
      [['zhihu', '知乎'], ['juejin', '掘金'], ['csdn', 'CSDN'], ['x', 'X Thread']].forEach(function(pair) {
        var opt = document.createElement('option');
        opt.value = pair[0]; opt.textContent = pair[1];
        socialPlatformSel.appendChild(opt);
      });
      var btnSocial = makeBtn('分发', 'btn btn-format social-export-btn', function() {
        runWithModules('social', btnSocial, '分发', function() {
          var socialApi = window.ChatSavorSocial;
          if (!socialApi) throw new Error('分发模块注入后仍不可用。');
          var source = withRedaction(effectiveMd());
          if (socialPlatformSel.value === 'x') {
            var items = socialApi.splitThread(source, { maxWeight: 280, numbering: true });
            if (!items.length) { copyStatus.textContent = '正文为空，无法生成 X Thread。'; return; }
            renderThreadPreview(items);
            copyStatus.textContent = '已生成 X Thread 预览，共 ' + items.length + ' 条。';
            return;
          }
          var formatted = socialApi.formatForPlatform(source, socialPlatformSel.value);
          return copyPlainText(formatted.markdown).then(function() {
            setBtnLabel(btnSocial, '✓ 已复制');
            copyStatus.textContent = '✅ 已复制' + formatted.label + '分发 Markdown（脱敏设置已生效）。';
            setTimeout(function() { setBtnLabel(btnSocial, '分发'); }, 1500);
          });
        });
      });
      var socialPair = document.createElement('span');
      socialPair.className = 'cs-tool-pair';
      socialPair.appendChild(socialPlatformSel);
      socialPair.appendChild(btnSocial);
      publishItems.appendChild(socialPair);
    }

    var ensureLazyGlobal = function(moduleKey, globalName, onReady) {
      if (window[globalName]) { onReady(window[globalName]); return; }
      copyStatus.textContent = '正在按需加载模块…';
      ensureModules(moduleKey).then(function(res) {
        if (!res || !res.ok || !window[globalName]) {
          copyStatus.textContent = moduleErrorText(res);
          return;
        }
        onReady(window[globalName]);
      });
    };

    var researchApi = window.ChatSavorResearch || null;
    var logseqApi = window.ChatSavorLogseq || null;
    var researchDock = null;
    // Always mount the research dock: Anki is available even when the optional
    // research/logseq helpers are absent or have not been enabled on this page.
    {
      researchDock = document.createElement('div');
      researchDock.className = 'research-dock';
      var rowWorkflow = makeDockRow('工作流接力');
      var rowAcademic = makeDockRow('学术与知识', 'cs-dock-row-academic');
      var workflowItems = rowWorkflow.items;
      var academicItems = rowAcademic.items;
      researchDock.appendChild(rowWorkflow.row);
      researchDock.appendChild(rowAcademic.row);
      if (window.ChatSavorWorkflow || window.ChatSavorLazyLoader) {
        var wfSel = document.createElement('select');
        wfSel.className = 'btn btn-format cs-workflow-select';
        wfSel.setAttribute('aria-label', '一键工作流');
        wfSel.style.cssText = 'padding:3px 6px;font-size:12px;';
        var wfModUi = window.ChatSavorModalWorkflow || null;
        if (wfModUi && typeof wfModUi.buildWorkflowOptions === 'function') {
          wfModUi.buildWorkflowOptions(cachedPrefs.customWorkflows).forEach(function(item) {
            var o = document.createElement('option');
            o.value = item.value; o.textContent = item.label;
            wfSel.appendChild(o);
          });
        } else {
          var builtinWfList = [
            ['obsidian-daily', '⚡ Obsidian 沉淀'],
            ['academic-archive', '⚡ 学术论文归档'],
            ['social-distribution', '⚡ 自媒体分发'],
            ['handoff-deep-dive', '⚡ 跨平台接力深挖']
          ];
          builtinWfList.forEach(function(pair) {
            var opt = document.createElement('option');
            opt.value = pair[0]; opt.textContent = pair[1];
            wfSel.appendChild(opt);
          });
          if (Array.isArray(cachedPrefs.customWorkflows)) {
            cachedPrefs.customWorkflows.forEach(function(cw) {
              if (!cw || !cw.id || !cw.name) return;
              var cOpt = document.createElement('option');
              cOpt.value = String(cw.id); cOpt.textContent = '★ ' + String(cw.name);
              wfSel.appendChild(cOpt);
            });
          }
        }
        var btnWorkflow = makeBtn('运行流', 'btn btn-secondary cs-workflow-run', function() {
          ensureLazyGlobal('workflow', 'ChatSavorWorkflow', function(wfApi) {
            wfApi.runWorkflow(wfSel.value, { markdown: effectiveMd() }, {
              customWorkflows: Array.isArray(cachedPrefs.customWorkflows) ? cachedPrefs.customWorkflows : [],
              redact: function(txt) {
                var rApi = redactorApi();
                return rApi && typeof rApi.redact === 'function' ? rApi.redact(txt, redactOptions()) : { text: txt, count: 0 };
              },
              cleanCopy: function(txt) {
                var cApi = window.ChatSavorCleanCopy;
                return cApi && typeof cApi.clean === 'function' ? cApi.clean(txt) : txt;
              },
              preflightMath: function(txt) {
                var sApi = window.ChatSavorScholar;
                return sApi && typeof sApi.preflightMath === 'function' ? sApi.preflightMath(txt) : { issues: [] };
              }
            }).then(function(res) {
              if (!res || !res.ok) {
                copyStatus.textContent = '⚠️ 工作流执行失败：' + ((res && res.error) || '未知错误');
                return;
              }
              if (res.prefsPatch && Object.keys(res.prefsPatch).length) {
                persistPrefsPatch(res.prefsPatch);
                refreshRenderedContent();
              }
              if (res.target === 'academic' && res.issues && res.issues.length) {
                copyStatus.textContent = '⚠️ 工作流「' + res.workflow.name + '」发现 ' + res.issues.length + ' 处公式待检查（已应用学术排版）。';
              } else if (res.target === 'handoff') {
                var hoEl = researchDock.querySelector('select[aria-label="接力目标平台"]');
                if (hoEl && typeof hoEl.focus === 'function') hoEl.focus();
                copyStatus.textContent = '✅ 工作流「' + res.workflow.name + '」已就绪，请选择目标平台发送 .md 附件。';
              } else {
                copyStatus.textContent = '✅ 已执行工作流「' + res.workflow.name + '」（' + res.log.join(' → ') + '）';
              }
            });
          });
        });
        var applyDockCompact = function(collapsed) {
          researchDock.classList.toggle('is-compact', !!collapsed);
          rowAcademic.row.hidden = !!collapsed;
          moreToolsToggle.textContent = collapsed ? '更多工具 ▸' : '更多工具 ▾';
        };
        var moreToolsToggle = makeBtn('更多工具 ▾', 'btn btn-format cs-research-toggle', function() {
          var nextCompact = !researchDock.classList.contains('is-compact');
          applyDockCompact(nextCompact);
          persistPref('researchDockCompact', nextCompact);
        });
        var workflowPair = document.createElement('span');
        workflowPair.className = 'cs-tool-pair';
        workflowPair.appendChild(wfSel);
        workflowPair.appendChild(btnWorkflow);
        workflowItems.appendChild(workflowPair);
        workflowItems.appendChild(moreToolsToggle);
        if (cachedPrefs.researchDockCompact === true || cachedPrefs.researchDockCompact === 'true' || cachedPrefs.researchDockCompact === '1') {
          setTimeout(function() { applyDockCompact(true); }, 0);
        }
      }
      if (researchApi || window.ChatSavorLazyLoader) {
        var btnToc = makeBtn('插入目录', 'btn btn-format', function() {
          ensureLazyGlobal('research', 'ChatSavorResearch', function(api) {
            var nextMd = api.insertToc(rawMd());
            if (nextMd === rawMd()) { copyStatus.textContent = '正文无标题或已包含目录。'; return; }
            userEdited = true;
            baseMarkdown = nextMd;
            mdDiv.value = nextMd;
            mdDiv.textContent = nextMd;
            markdown = withRedaction(effectiveMd());
            refreshRenderedContent();
            copyStatus.textContent = '✅ 已在文首插入目录（TOC）。';
          });
        });
        var btnBib = makeBtn('.bib (引用)', 'btn btn-format', function() {
          ensureLazyGlobal('research', 'ChatSavorResearch', function(api) {
            var links = api.extractLinks(markdown);
            if (!links.length) { copyStatus.textContent = '正文中未检测到外链引用。'; return; }
            var meta = metaApi().getPageMeta(options.platformId, markdown);
            var baseName = metaApi().buildFilename(meta, 'bib').replace(/\.bib$/i, '');
            var bib = api.formatReferences(links, 'bibtex', { date: meta.date });
            saveBlob(new Blob([bib], { type: 'application/x-bibtex;charset=utf-8' }), baseName + '.bib');
            copyStatus.textContent = '✅ 已导出 ' + links.length + ' 条 BibTeX 参考文献。';
          });
        });
        academicItems.appendChild(btnToc);
        academicItems.appendChild(btnBib);
      }
      if (logseqApi || window.ChatSavorLazyLoader) {
        var btnLogseq = makeBtn('.logseq.md', 'btn btn-format', function() {
          ensureLazyGlobal('logseq', 'ChatSavorLogseq', function(api) {
            var meta = metaApi().getPageMeta(options.platformId, markdown);
            var baseName = metaApi().buildFilename(meta, 'md').replace(/\.md$/i, '');
            var customTags = String(cachedPrefs.customTags || '').split(/[,，\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
            var out = api.toLogseqOutline(markdown, meta, { customTags: customTags });
            saveBlob(new Blob([out], { type: 'text/markdown;charset=utf-8' }), baseName + '.logseq.md');
            saveHistory(markdown, meta);
            copyStatus.textContent = '✅ 已导出 Logseq 大纲笔记（.logseq.md）。';
          });
        });
        academicItems.appendChild(btnLogseq);
      }
      var handoffApi = window.ChatSavorHandoff || null;
      if (handoffApi) {
        var handoffTargetSel = document.createElement('select');
        handoffTargetSel.className = 'btn btn-format';
        handoffTargetSel.setAttribute('aria-label', '接力目标平台');
        handoffTargetSel.style.cssText = 'padding:3px 6px;font-size:12px;';
        handoffApi.listTargets().forEach(function(t) {
          var opt = document.createElement('option');
          opt.value = t.id;
          opt.textContent = '→ ' + t.label;
          handoffTargetSel.appendChild(opt);
        });
        var handoffModeSel = document.createElement('select');
        handoffModeSel.className = 'btn btn-format';
        handoffModeSel.setAttribute('aria-label', '接力方式');
        handoffModeSel.style.cssText = 'padding:3px 6px;font-size:12px;';
        [['text', '预填文字'], ['file', '上传 .md 附件']].forEach(function(pair) {
          var opt = document.createElement('option');
          opt.value = pair[0];
          opt.textContent = pair[1];
          handoffModeSel.appendChild(opt);
        });
        handoffModeSel.value = cachedPrefs.handoffMode === 'file' ? 'file' : 'text';
        var handoffIncludeQWrap = document.createElement('label');
        handoffIncludeQWrap.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:11px;color:#475569;cursor:pointer;white-space:nowrap;';
        var handoffIncludeQ = document.createElement('input');
        handoffIncludeQ.type = 'checkbox';
        handoffIncludeQ.checked = false;
        handoffIncludeQ.setAttribute('aria-label', '附件包含提问上下文');
        handoffIncludeQWrap.appendChild(handoffIncludeQ);
        handoffIncludeQWrap.appendChild(document.createTextNode('含提问'));
        var handoffSupportBadge = document.createElement('span');
        handoffSupportBadge.className = 'cs-handoff-support-badge';
        handoffSupportBadge.style.cssText = 'font-size:11px;padding:2px 6px;border-radius:999px;white-space:nowrap;';
        function syncHandoffFileUi() {
          var isFile = handoffModeSel.value === 'file';
          handoffIncludeQWrap.style.display = isFile ? 'inline-flex' : 'none';
          handoffSupportBadge.style.display = isFile ? 'inline-block' : 'none';
          if (isFile && typeof handoffApi.getFileUploadSupport === 'function') {
            var sup = handoffApi.getFileUploadSupport(handoffTargetSel.value);
            handoffSupportBadge.textContent = sup.label;
            handoffSupportBadge.setAttribute('data-level', sup.level);
            if (sup.level === 'verified') {
              handoffSupportBadge.style.background = '#dcfce7';
              handoffSupportBadge.style.color = '#166534';
            } else if (sup.level === 'experimental') {
              handoffSupportBadge.style.background = '#fef9c3';
              handoffSupportBadge.style.color = '#854d0e';
            } else {
              handoffSupportBadge.style.background = '#f1f5f9';
              handoffSupportBadge.style.color = '#475569';
            }
          }
        }
        handoffModeSel.addEventListener('change', function() {
          persistPref('handoffMode', handoffModeSel.value === 'file' ? 'file' : 'text');
          syncHandoffFileUi();
        });
        handoffTargetSel.addEventListener('change', syncHandoffFileUi);
        syncHandoffFileUi();
        var btnHandoff = makeBtn('跨平台接力', 'btn btn-format', function() {
          try {
            var mode = handoffModeSel.value === 'file' ? 'file' : 'text';
            copyStatus.textContent = mode === 'file'
              ? '正在打开目标平台并准备上传 .md 附件…'
              : '正在打开目标平台并准备接力上下文…';
            var meta = metaApi().getPageMeta(options.platformId, markdown);
            var handoffPayload = {
              sourcePlatform: meta.platform || options.platformId || 'AI',
              title: meta.title || '',
              question: (mode === 'file' ? handoffIncludeQ.checked : includeQuestion) ? (question || '') : '',
              answer: effectiveMd(),
            };
            if (Array.isArray(options.turns) && options.turns.length) {
              handoffPayload.turns = options.turns;
            }
            var built = handoffApi.buildPrompt(handoffPayload, {
              strategy: 'all',
              redact: !!redactionEnabled(),
              redactConfig: redactOptions(),
            });
            var mdApiForFile = window.ChatSavorMarkdown;
            var fileContent;
            if (handoffIncludeQ.checked && typeof handoffApi.buildAttachmentMarkdown === 'function') {
              fileContent = handoffApi.buildAttachmentMarkdown(handoffPayload, {
                strategy: 'all',
                includeQuestion: true,
              });
            } else {
              fileContent = String(baseMarkdown || effectiveMd() || '');
              if (mdApiForFile && typeof mdApiForFile.stripQuestionBlock === 'function') {
                try { fileContent = mdApiForFile.stripQuestionBlock(fileContent); } catch (ignored) {}
              }
            }
            if (redactionEnabled()) {
              fileContent = applyRedaction(fileContent).text;
            }
            var handoffContent = mode === 'file' ? fileContent : built.text;
            var handoffFilename = typeof handoffApi.buildFilename === 'function'
              ? handoffApi.buildFilename(meta.title || '', meta.platform || options.platformId || 'AI')
              : 'chatsavor_handoff.md';
            handoffApi.startHandoff(handoffTargetSel.value, handoffContent, {
              sourcePlatform: meta.platform || options.platformId || 'AI',
              turnCount: built.turnCount,
              title: meta.title || '',
              mode: mode,
              filename: handoffFilename,
              fileInstruction: '',
            }).then(function(res) {
              if (res && res.ok) {
                var redactTip = built.redactedCount ? ('（已脱敏 ' + built.redactedCount + ' 处）') : '';
                copyStatus.textContent = mode === 'file'
                  ? ('✅ 正在打开目标平台并注入 ' + handoffFilename + ' 附件' + redactTip + '。')
                  : ('✅ 正在打开目标平台并预填接力上下文（约 ' + built.estimatedTokens + ' tokens）' + redactTip + '。');
              } else {
                copyPlainText(handoffContent).then(function() {
                  copyStatus.textContent = '⚠️ 接力启动失败（' + ((res && res.error) || '请重试') + '），已为您复制到剪贴板。';
                }, function() {
                  copyStatus.textContent = '⚠️ 接力启动失败：' + ((res && res.error) || '请重试');
                });
              }
            }).catch(function(err) {
              copyStatus.textContent = '⚠️ 接力启动异常：' + ((err && err.message) || String(err));
            });
          } catch (err) {
            copyStatus.textContent = '⚠️ 接力异常：' + ((err && err.message) || String(err));
          }
        });
        var handoffPair = document.createElement('span');
        handoffPair.className = 'cs-tool-pair';
        handoffPair.appendChild(handoffTargetSel);
        handoffPair.appendChild(handoffModeSel);
        handoffPair.appendChild(handoffIncludeQWrap);
        handoffPair.appendChild(handoffSupportBadge);
        handoffPair.appendChild(btnHandoff);
        workflowItems.insertBefore(handoffPair, moreToolsToggle);
      }
      var rApiForAudit = redactorApi();
      if (rApiForAudit && typeof rApiForAudit.buildAuditSummary === 'function') {
        var btnAudit = makeBtn('脱敏审计 .md', 'btn btn-secondary', function() {
          var rawText = typeof rawMd === 'function' ? rawMd() : (mdDiv && mdDiv.value || '');
          var report = rApiForAudit.redact(rawText, redactOptions());
          var meta = metaApi().getPageMeta(options.platformId, rawText);
          var auditMd = rApiForAudit.buildAuditSummary(report, { platform: meta.platform || options.platformId || 'AI' });
          var baseName = metaApi().buildFilename(meta, 'md').replace(/\.md$/i, '');
          saveBlob(new Blob([auditMd], { type: 'text/markdown;charset=utf-8' }), baseName + '.audit.md');
          copyStatus.textContent = '✅ 已导出脱敏审计摘要（命中 ' + (report.count || 0) + ' 处，不含原文）。';
        });
        academicItems.appendChild(btnAudit);
      }
      var ankiModeSel = document.createElement('select');
      ankiModeSel.className = 'btn btn-format anki-mode-select';
      ankiModeSel.setAttribute('aria-label', 'Anki 卡片模式');
      [['basic', 'Basic 问答卡'], ['cloze', 'Cloze 填空卡']].forEach(function(pair) {
        var opt = document.createElement('option');
        opt.value = pair[0]; opt.textContent = pair[1];
        ankiModeSel.appendChild(opt);
      });
      ankiModeSel.value = options.mode === 'digest' ? 'cloze' : 'basic';
      var btnAnki = makeBtn('Anki .tsv', 'btn btn-format anki-export-btn', function() {
        runWithModules('anki', btnAnki, 'Anki 导出', function() {
          var ankiApi = window.ChatSavorAnki;
          if (!ankiApi) throw new Error('Anki 模块注入后仍不可用。');
          var meta = metaApi().getPageMeta(options.platformId, markdown);
          var basename = metaApi().buildFilename(meta, 'tsv').replace(/\.tsv$/i, '');
          var built;
          if (options.mode === 'digest') {
            var highlights = (options.highlights || []).map(function(record) {
              return {
                text: applyRedaction(record && (record.text || record.quote) || '').text,
                note: applyRedaction(record && (record.note || record.comment) || '').text,
                sourceTitle: record && record.sourceTitle || meta.title || document.title || '高亮精华',
                platform: record && record.platform || meta.platform || options.platformId || 'AI'
              };
            });
            built = ankiApi.buildFromHighlights(highlights, { mode: ankiModeSel.value || 'cloze', basename: basename });
          } else {
            built = ankiApi.buildFromQaPairs(currentAnkiPairs(), {
              mode: ankiModeSel.value,
              basename: basename,
              tags: ['chatsavor', options.mode || 'single'],
              platform: meta.platform || options.platformId || ''
            });
          }
          if (!built.count) { copyStatus.textContent = '没有可生成闪卡的有效内容。'; return; }
          saveBlob(new Blob([built.tsv], { type: 'text/tab-separated-values;charset=utf-8' }), built.filename);
          saveHistory(markdown, meta);
          copyStatus.textContent = '✅ 已导出 ' + built.count + ' 张 Anki ' + (built.mode === 'cloze' ? 'Cloze' : 'Basic') + ' 闪卡。';
        });
      });
      var ankiPair = document.createElement('span');
      ankiPair.className = 'cs-tool-pair';
      ankiPair.appendChild(ankiModeSel);
      ankiPair.appendChild(btnAnki);
      academicItems.appendChild(ankiPair);

      var scholarApi = window.ChatSavorScholar || null;
      if (scholarApi || window.ChatSavorLazyLoader) {
        var btnPreflight = makeBtn('公式预检', 'btn btn-format', function() {
          ensureLazyGlobal('scholar', 'ChatSavorScholar', function(api) {
            var check = api.preflightMath(effectiveMd());
            if (check.ok && !check.warnCount) {
              copyStatus.textContent = '✅ 公式预检通过：未发现未闭合定界符或高风险宏。';
            } else {
              var first = check.issues[0];
              copyStatus.textContent = '⚠️ 公式预检发现 ' + check.errorCount + ' 个错误 / ' + check.warnCount + ' 个提示（首条第 ' + (first ? first.line : '?') + ' 行：' + (first ? first.message : '') + '）。';
            }
          });
        });
        var btnRis = makeBtn('.ris', 'btn btn-format', function() {
          ensureLazyGlobal('scholar', 'ChatSavorScholar', function(api) {
            var cites = api.extractCitationsFromText(effectiveMd());
            if (!cites.length) { copyStatus.textContent = '未检测到可导出的参考链接。'; return; }
            var meta = metaApi().getPageMeta(options.platformId, effectiveMd());
            var base = metaApi().buildFilename(meta, 'ris').replace(/\.ris$/i, '');
            saveBlob(new Blob([api.exportRis(cites)], { type: 'application/x-research-info-systems;charset=utf-8' }), base + '.ris');
            copyStatus.textContent = '✅ 已导出 ' + cites.length + ' 条 RIS 引用。';
          });
        });
        academicItems.appendChild(btnPreflight);
        academicItems.appendChild(btnRis);
      }

      var autoRulesApi = window.ChatSavorAutoRules || null;
      if (autoRulesApi && Array.isArray(cachedPrefs.autoRules) && cachedPrefs.autoRules.length) {
        var matchedAuto = autoRulesApi.matchRules({
          platform: options.platformId || '',
          markdown: markdown
        }, cachedPrefs.autoRules);
        if (matchedAuto.length) {
          copyStatus.textContent = '已匹配自动化规则：' + matchedAuto.map(function(r) { return r.name; }).join('、');
        }
      }

      var localAiApi = window.ChatSavorLocalAI || null;
      var localAiCfg = cachedPrefs && cachedPrefs.localAi;
      if ((localAiApi || window.ChatSavorLazyLoader) && localAiCfg && localAiCfg.enabled === true) {
        var btnAiTitle = makeBtn('AI 标题', 'btn btn-secondary', function() {
          ensureLazyGlobal('local-ai', 'ChatSavorLocalAI', function(api) {
            copyStatus.textContent = '正在调用本机 AI 生成标题…';
            api.suggestTitle(effectiveMd(), localAiCfg).then(function(res) {
              if (res && res.ok && res.title) {
                copyStatus.textContent = '✅ 建议标题：' + res.title;
              } else {
                copyStatus.textContent = '⚠️ 本地 AI 未连通（已安全降级）：' + ((res && res.error) || '请检查本机服务');
              }
            });
          });
        });
        academicItems.appendChild(btnAiTitle);
      }

      var kgApi = window.ChatSavorKnowledgeGraph || null;
      if ((kgApi && typeof kgApi.suggestWikilinks === 'function') || window.ChatSavorLazyLoader) {
        var btnWiki = makeBtn('双链建议', 'btn btn-format', function() {
          ensureLazyGlobal('knowledge-graph', 'ChatSavorKnowledgeGraph', function(api) {
            var db = window.ChatSavorHistoryDB;
            var loader = db && typeof db.listAll === 'function' ? db.listAll() : Promise.resolve([]);
            Promise.resolve(loader).then(function(records) {
              var list = api.suggestWikilinks(effectiveMd(), records || []);
              if (!list.length) copyStatus.textContent = '未找到可关联的历史笔记双链建议。';
              else copyStatus.textContent = '🔗 建议双链：' + list.map(function(x) { return x.wikilink; }).join('、');
            }).catch(function() {
              copyStatus.textContent = '双链扫描失败，请稍后重试。';
            });
          });
        });
        academicItems.appendChild(btnWiki);
      }

      var cleanCopyApi = window.ChatSavorCleanCopy || null;
      if (cleanCopyApi) {
        var notePresetSel = document.createElement('select');
        notePresetSel.className = 'btn btn-format';
        notePresetSel.setAttribute('aria-label', '笔记软件复制预设');
        notePresetSel.style.cssText = 'padding:3px 6px;font-size:12px;';
        [['plain', '纯净去水'], ['notion', 'Notion'], ['feishu', '飞书文档'], ['yuque', '语雀']].forEach(function(pair) {
          var opt = document.createElement('option');
          opt.value = pair[0];
          opt.textContent = pair[1];
          notePresetSel.appendChild(opt);
        });
        var btnCleanCopy = makeBtn('纯净复制', 'btn btn-secondary', function() {
          var res = cleanCopyApi.cleanAndFormat(effectiveMd(), { target: notePresetSel.value || 'plain', stripFluff: true });
          copyWithFeedback(btnCleanCopy, function() { return window.ChatSavorMarkdown.copyText(res.text); });
          copyStatus.textContent = '✅ 已按「' + notePresetSel.value + '」预设纯净复制（去除 ' + res.removedLines + ' 行套话）。';
        });
        var cleanCopyPair = document.createElement('span');
        cleanCopyPair.className = 'cs-tool-pair';
        cleanCopyPair.appendChild(notePresetSel);
        cleanCopyPair.appendChild(btnCleanCopy);
        if (structuredApi) {
          publishItems.appendChild(cleanCopyPair);
        } else {
          academicItems.appendChild(cleanCopyPair);
        }
      }
    }

    modal.appendChild(header); modal.appendChild(tabs);
    if (formulas.length || unconverted) modal.appendChild(compatibility);
    modal.appendChild(body); modal.appendChild(threadPanel); modal.appendChild(copyStatus);
    modal.appendChild(footer);
    if (structuredApi || researchDock) {
      var moreTools = document.createElement('details');
      moreTools.className = 'cs-more-tools';
      var moreSummary = document.createElement('summary');
      moreSummary.textContent = '更多导出与工具（公众号 · 分发 · 电子书 · PPT · Anki · 学术引用 · 纯净复制）';
      var moreBody = document.createElement('div');
      moreBody.className = 'cs-more-tools-body';
      if (structuredApi) moreBody.appendChild(structuredDock);
      if (researchDock) moreBody.appendChild(researchDock);
      moreTools.appendChild(moreSummary);
      moreTools.appendChild(moreBody);
      modal.appendChild(moreTools);
    }
    overlay.appendChild(modal); shadow.appendChild(overlay);

    var closeModal = function() {
      if (editTimer) clearTimeout(editTimer);
      host.remove();
      document.removeEventListener('keydown', escHandler);
      if (activeModalCleanup === closeModal) activeModalCleanup = null;
    };
    var escHandler = function(e) {
      if (e.key === 'Escape') {
        var cmdOverlay = modal.querySelector('.cs-cmd-overlay');
        if (cmdOverlay) { cmdOverlay.remove(); return; }
        closeModal();
      } else if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        triggerCommandPalette();
      } else if (e.key === 'C' && (e.ctrlKey || e.metaKey) && e.shiftKey) {
        e.preventDefault();
        btnCopy.click();
      }
    };
    overlay.addEventListener('click', function(e) { if (e.target === overlay) closeModal(); });
    closeBtn.addEventListener('click', closeModal);
    document.addEventListener('keydown', escHandler);
    activeModalCleanup = closeModal;
    var mountRoot = document.body || document.documentElement;
    if (mountRoot) mountRoot.appendChild(host);
    bindQuestionFolding();
  }

  // ── Helpers ──

  function makeBtn(text, className, onClick, svgMarkup) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    if (svgMarkup) {
      var iconWrap = document.createElement('span');
      iconWrap.className = 'btn-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = String(svgMarkup).replace(/>\s+</g, '><').trim();
      btn.appendChild(iconWrap);
    }
    var labelWrap = document.createElement('span');
    labelWrap.className = 'btn-label';
    labelWrap.textContent = text;
    btn.appendChild(labelWrap);
    btn.addEventListener('click', onClick);
    return btn;
  }

  // Update only the visible label inside a button, keeping SVG icons intact.
  function setBtnLabel(btn, text) {
    var label = btn.querySelector('.btn-label');
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  function runner() { return window.ChatSavorExportRunner || null; }

  function saveBlob(blob, filename) {
    if (runner()) return runner().saveBlob(blob, filename);
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  }

  function singleFileHtml(bodyHtml, title) {
    if (runner()) return runner().singleFileHtml(bodyHtml, title);
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>' + escapeHtml(title) + '</title></head><body>' + bodyHtml + '</body></html>';
  }

  function downloadBlob(content, filename, mimeType) {
    if (runner()) return runner().downloadBlob(content, filename, mimeType);
    saveBlob(new Blob([content], { type: mimeType + ';charset=utf-8' }), filename);
  }

  function downloadPdf(markdown, prepared) {
    if (runner()) return runner().downloadPdf(markdown, prepared);
    return legacyPdf(markdown, prepared);
  }

  function legacyPdf(markdown, prepared) {
    if (runner()) return runner().legacyPdf(markdown, prepared);
    if (window.ChatSavorPdf && typeof window.ChatSavorPdf.downloadMarkdownPdf === 'function') {
      var meta = prepared && prepared.meta || (metaApi() ? metaApi().getPageMeta(null, markdown) : null);
      var rawPdfName = prepared && prepared.filename ? prepared.filename : 'ai-response.pdf';
      return window.ChatSavorPdf.downloadMarkdownPdf(markdown, {
        filename: /\.pdf$/i.test(rawPdfName) ? rawPdfName : rawPdfName + '.pdf',
        title: meta && meta.title || 'AI Response'
      }).catch(function(error) {
        console.error('[ChatSavor] PDF download failed:', error);
      });
    }
    console.warn('[ChatSavor] PDF exporter unavailable');
  }

  function docxHtml(bodyHtml) {
    if (runner()) return runner().docxHtml(bodyHtml);
    return '<html><body>' + bodyHtml + '</body></html>';
  }

  function downloadDocx(markdown) {
    if (runner()) return runner().downloadDocx(markdown);
    var bodyHtml = window.ChatSavorMarkdown ? window.ChatSavorMarkdown.render(markdown) : '<pre>' + escapeHtml(markdown) + '</pre>';
    downloadBlob(docxHtml(bodyHtml), 'ai-response.doc', 'application/msword');
  }

  function escapeHtml(text) {
    if (runner()) return runner().escapeHtml(text);
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  return {
    getTurndown: getTurndown,
    getMarked: getMarked,
    extractMarkdown: extractMarkdown,
    createSaveButton: createSaveButton,
    createQuickCopyHandler: createQuickCopyHandler,
    injectButtonAfter: injectButtonAfter,
    showPreviewModal: showPreviewModal,
    downloadBlob: downloadBlob,
    downloadPdf: downloadPdf,
    downloadDocx: downloadDocx,
    escapeHtml: escapeHtml,
    buildObsidianUri: buildObsidianUri,
    applyRedaction: applyRedaction,
    getPrefs: function() { return JSON.parse(JSON.stringify(cachedPrefs)); },
    syncPrefsFromStorage: syncPrefsFromStorage,
  };
})();
