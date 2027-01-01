// ChatSavor — Options page: preferences, local history and custom site rules.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var status = $('status');
  function message(text) { status.textContent = text || ''; }
  function api() { return (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) ? chrome.storage.local : null; }

  function load(key, fallback, callback) {
    var store = api();
    if (!store) { callback(fallback); return; }
    store.get(key, function(result) {
      try {
        if (!result || result[key] === undefined) { callback(fallback); return; }
        var val = result[key];
        callback(typeof val === 'string' ? JSON.parse(val) : val);
      } catch (ignored) { callback(fallback); }
    });
  }
  function save(key, value, callback) {
    var store = api();
    var payload = {};
    payload[key] = JSON.stringify(value);
    if (!store) { if (callback) callback(); return; }
    store.set(payload, function() { if (callback) callback(); });
  }

  var prefs = {};
  function loadPrefs() {
    load('prefs', {}, function(value) {
      prefs = value || {};
      $('frontmatter').checked = !!prefs.frontmatter;
      $('cotMode').value = prefs.cotMode || 'omit';
      $('includeQuestion').checked = prefs.includeQuestion === true;
      $('questionStyle').value = /^(callout|heading|quote)$/.test(prefs.questionStyle) ? prefs.questionStyle : 'callout';
      $('vault').value = prefs.vault || '';
      $('vaultDir').value = prefs.vaultDir || '';
      $('theme').value = prefs.theme || 'auto';
      $('historyEnabled').checked = prefs.historyEnabled !== false;
      $('pdfFooterMode').value = prefs.pdfFooterMode || 'none';
      $('pdfFooterText').value = prefs.pdfFooterText || '';
      $('pdfWatermarkMode').value = prefs.pdfWatermarkMode || 'none';
      $('pdfWatermarkText').value = prefs.pdfWatermarkText || 'ChatSavor';
      if ($('redaction')) $('redaction').checked = prefs.redaction === true || prefs.redaction === '1' || prefs.redaction === 'true';
      if ($('redactMode')) $('redactMode').value = prefs.redactMode === 'mask' ? 'mask' : 'placeholder';
      if ($('redactWords')) $('redactWords').value = Array.isArray(prefs.redactWords) ? prefs.redactWords.join('\n') : (prefs.redactWords || '');
      if ($('quickAction')) $('quickAction').value = /^(copy-md|save-vault|copy-card)$/.test(prefs.quickAction) ? prefs.quickAction : 'copy-md';
      if ($('lang')) $('lang').value = /^(auto|zh|en)$/.test(prefs.lang) ? prefs.lang : 'auto';
      if ($('customCardTheme')) {
        $('customCardTheme').value = prefs.customCardTheme ? JSON.stringify(prefs.customCardTheme, null, 2) : '';
      }
      if ($('minimapEnabled')) $('minimapEnabled').checked = prefs.minimapEnabled !== false && prefs.minimapEnabled !== 'false' && prefs.minimapEnabled !== '0';
      if ($('minimapMinTurns')) {
        var mt = parseInt(prefs.minimapMinTurns, 10);
        $('minimapMinTurns').value = String(isFinite(mt) && mt >= 0 ? Math.min(99, mt) : 3);
      }
      if ($('minimapDefaultExpanded')) $('minimapDefaultExpanded').checked = prefs.minimapDefaultExpanded === true || prefs.minimapDefaultExpanded === 'true' || prefs.minimapDefaultExpanded === '1';
      if ($('highlighterEnabled')) $('highlighterEnabled').checked = prefs.highlighterEnabled !== false && prefs.highlighterEnabled !== 'false' && prefs.highlighterEnabled !== '0';
      if ($('sidePanelActionClick')) $('sidePanelActionClick').checked = prefs.sidePanelActionClick === true || prefs.sidePanelActionClick === 'true' || prefs.sidePanelActionClick === '1';
      if (globalThis.ChatSavorI18n) {
        globalThis.ChatSavorI18n.setLang(prefs.lang || 'auto');
        globalThis.ChatSavorI18n.applyToDocument(document);
      }
      fillTemplateFields(prefs);
      updateTemplatePreview();
      updateRedactSandbox();
      load('customRules', [], function(rules) { $('customRules').value = JSON.stringify(rules || [], null, 2); });
      renderVaultProfiles();
      renderPresets();
    });
  }

  // ---- Phase 2: filename / frontmatter templates, write modes, multi-vault, presets ----
  function fillTemplateFields(source) {
    var p = source || {};
    if ($('filenameTemplate')) $('filenameTemplate').value = p.filenameTemplate || '';
    if ($('frontmatterStyle')) $('frontmatterStyle').value = p.frontmatterStyle || 'obsidian';
    if ($('customTags')) $('customTags').value = p.customTags || '';
    if ($('customFrontmatterTemplate')) $('customFrontmatterTemplate').value = p.customFrontmatterTemplate || '';
    if ($('vaultWriteMode')) $('vaultWriteMode').value = fsVaultApi().normalizeWriteMode
      ? fsVaultApi().normalizeWriteMode(p.vaultWriteMode)
      : (p.vaultWriteMode || 'create');
    if ($('vaultDailySubDir')) $('vaultDailySubDir').value = p.vaultDailySubDir || '';
    if ($('vaultAppendFilename')) $('vaultAppendFilename').value = p.vaultAppendFilename || '';
    syncCustomTemplateRow();
  }
  function syncCustomTemplateRow() {
    var row = $('customTemplateRow');
    if (!row || !$('frontmatterStyle')) return;
    row.style.display = $('frontmatterStyle').value === 'custom' ? '' : 'none';
  }
  function fsVaultApi() { return globalThis.ChatSavorFsVault || {}; }
  function collectTemplatePrefs() {
    return {
      filenameTemplate: $('filenameTemplate') ? $('filenameTemplate').value.trim() : '',
      frontmatterStyle: $('frontmatterStyle') ? $('frontmatterStyle').value : 'obsidian',
      customTags: $('customTags') ? $('customTags').value.trim() : '',
      customFrontmatterTemplate: $('customFrontmatterTemplate') ? $('customFrontmatterTemplate').value : '',
      vaultWriteMode: $('vaultWriteMode') ? $('vaultWriteMode').value : 'create',
      vaultDailySubDir: $('vaultDailySubDir') ? $('vaultDailySubDir').value.trim() : '',
      vaultAppendFilename: $('vaultAppendFilename') ? $('vaultAppendFilename').value.trim() : '',
    };
  }
  function mirrorLocalStorage(p) {
    // Compatibility mirror for extension-origin checks & legacy regression tests.
    // chrome.storage.local remains the cross-origin single source of truth.
    try {
      localStorage.setItem('chatsavor_frontmatter', p.frontmatter ? '1' : '0');
      localStorage.setItem('chatsavor_cot_mode', p.cotMode);
      localStorage.setItem('chatsavor_includeQuestion', p.includeQuestion ? '1' : '0');
      localStorage.setItem('chatsavor_questionStyle', p.questionStyle);
      localStorage.setItem('chatsavor_theme', p.theme);
      localStorage.setItem('chatsavor_obsidian_vault', p.vault);
      localStorage.setItem('chatsavor_filenameTemplate', p.filenameTemplate || '');
      localStorage.setItem('chatsavor_frontmatterStyle', p.frontmatterStyle || 'obsidian');
      localStorage.setItem('chatsavor_customTags', p.customTags || '');
      localStorage.setItem('chatsavor_vaultWriteMode', p.vaultWriteMode || 'create');
      localStorage.setItem('chatsavor_redaction', p.redaction ? '1' : '0');
      localStorage.setItem('chatsavor_redactMode', p.redactMode || 'placeholder');
      localStorage.setItem('chatsavor_redactWords', p.redactWords || '');
      localStorage.setItem('chatsavor_quickAction', p.quickAction || 'copy-md');
      localStorage.setItem('chatsavor_lang', p.lang || 'auto');
      localStorage.setItem('chatsavor_minimapEnabled', p.minimapEnabled === false ? 'false' : 'true');
      localStorage.setItem('chatsavor_minimapMinTurns', String(p.minimapMinTurns == null ? 3 : p.minimapMinTurns));
      localStorage.setItem('chatsavor_minimapDefaultExpanded', p.minimapDefaultExpanded ? 'true' : 'false');
      localStorage.setItem('chatsavor_highlighterEnabled', p.highlighterEnabled === false ? 'false' : 'true');
    } catch (ignored) {}
  }

  function updateTemplatePreview() {
    var fnEl = $('templatePreviewFilename');
    var fmEl = $('templatePreviewFrontmatter');
    if (!fnEl && !fmEl) return;
    var engine = globalThis.ChatSavorTemplate;
    var sampleMeta = {
      date: '2026-12-09', year: '2026', month: '12', day: '09',
      time: '14-30', datetime: '2026-12-09 14:30',
      platform: 'ChatGPT', platformId: 'chatgpt',
      title: 'Transformer注意力机制详解', mode: 'single',
      url: 'https://chatgpt.com/c/example',
    };
    var templ = collectTemplatePrefs();
    if (fnEl) {
      fnEl.textContent = engine && engine.renderFilename
        ? engine.renderFilename(templ.filenameTemplate, sampleMeta, 'md')
        : '2026-12-09_ChatGPT_Transformer注意力机制详解.md';
    }
    if (fmEl) {
      var tags = String(templ.customTags || '').split(/[,，\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
      fmEl.textContent = engine && engine.renderFrontmatter
        ? engine.renderFrontmatter(templ.frontmatterStyle, sampleMeta, { customTags: tags, customTemplate: templ.customFrontmatterTemplate })
        : '---\ntitle: "Transformer注意力机制详解"\n---';
    }
  }

  function updateRedactSandbox() {
    var inputEl = $('redactSandboxInput');
    var outputEl = $('redactSandboxOutput');
    var countEl = $('redactSandboxCount');
    if (!inputEl || !outputEl) return;
    var text = inputEl.value || '';
    if (!text) {
      outputEl.value = '';
      if (countEl) countEl.textContent = '';
      return;
    }
    var redactor = globalThis.ChatSavorRedactor;
    if (!redactor || typeof redactor.redact !== 'function') {
      outputEl.value = text;
      return;
    }
    var words = ($('redactWords') ? $('redactWords').value : '').split(/[\n,，]+/).map(function(w) { return w.trim(); }).filter(Boolean);
    var mode = $('redactMode') && $('redactMode').value === 'mask' ? 'mask' : 'placeholder';
    var res = redactor.redact(text, { mode: mode, customWords: words });
    outputEl.value = res.text;
    if (countEl) countEl.textContent = res.count > 0 ? ('命中 ' + res.count + ' 处') : '未命中';
  }

  function renderVaultProfiles() {
    var list = $('vaultProfileList');
    if (!list) return;
    var api2 = fsVaultApi();
    list.innerHTML = '';
    if (!api2.listVaultProfiles) return;
    api2.listVaultProfiles().then(function(profiles) {
      list.innerHTML = '';
      if (!profiles.length) {
        var empty = document.createElement('div');
        empty.className = 'history-empty';
        empty.textContent = '暂无本地库 Profile，点击「新增本地库」绑定第二个知识库文件夹。';
        list.appendChild(empty);
        return;
      }
      profiles.forEach(function(profile) {
        var item = document.createElement('div');
        item.className = 'profile-item';
        item.dataset.id = profile.id;
        var name = document.createElement('span');
        name.className = 'profile-name';
        name.textContent = profile.name || '未命名库';
        var desc = document.createElement('span');
        desc.className = 'profile-desc';
        desc.textContent = (profile.subDir ? profile.subDir + '/' : '库根目录') + (profile.bound ? '' : ' · 未授权');
        var badge = document.createElement('span');
        badge.className = 'profile-badge';
        badge.textContent = profile.bound ? '已绑定' : '待授权';
        var del = document.createElement('button');
        del.className = 'danger';
        del.textContent = '删除';
        del.addEventListener('click', function() {
          api2.deleteVaultProfile(profile.id).then(function() { renderVaultProfiles(); message('已删除本地库 Profile。'); });
        });
        item.appendChild(name); item.appendChild(desc); item.appendChild(badge); item.appendChild(del);
        list.appendChild(item);
      });
    }).catch(function() {});
  }

  function renderPresets() {
    var list = $('exportProfileList');
    if (!list) return;
    var presets = globalThis.ChatSavorPresets;
    list.innerHTML = '';
    if (!presets) return;
    Promise.resolve(presets.listProfiles()).then(function(profiles) {
      list.innerHTML = '';
      (profiles || []).forEach(function(profile) {
        var item = document.createElement('div');
        item.className = 'profile-item';
        item.dataset.id = profile.id;
        var name = document.createElement('span');
        name.className = 'profile-name';
        name.textContent = profile.name;
        var desc = document.createElement('span');
        desc.className = 'profile-desc';
        desc.textContent = profile.description || '';
        var badge = document.createElement('span');
        badge.className = 'profile-badge';
        badge.textContent = profile.builtin ? '内置' : '自定义';
        var apply = document.createElement('button');
        apply.className = 'apply-preset';
        apply.dataset.id = profile.id;
        apply.textContent = '应用';
        apply.addEventListener('click', function() {
          prefs = presets.applyToPrefs(profile, prefs);
          fillTemplateFields(prefs);
          if (prefs.frontmatter !== undefined) $('frontmatter').checked = !!prefs.frontmatter;
          if (prefs.includeQuestion !== undefined && $('includeQuestion')) $('includeQuestion').checked = !!prefs.includeQuestion;
          if (prefs.cotMode) $('cotMode').value = prefs.cotMode;
          if (prefs.questionStyle) $('questionStyle').value = prefs.questionStyle;
          if (prefs.theme) $('theme').value = prefs.theme;
          if (typeof updateTemplatePreview === 'function') updateTemplatePreview();
          mirrorLocalStorage(prefs);
          save('prefs', prefs, function() { message('已应用预设：' + profile.name); });
        });
        item.appendChild(name); item.appendChild(desc); item.appendChild(badge); item.appendChild(apply);
        if (!profile.builtin) {
          var del = document.createElement('button');
          del.className = 'danger';
          del.textContent = '删除';
          del.addEventListener('click', function() {
            var keep = (profiles || []).filter(function(x) { return !x.builtin && x.id !== profile.id; });
            presets.saveCustomProfiles(keep, function() { renderPresets(); });
          });
          item.appendChild(del);
        }
        list.appendChild(item);
      });
    });
  }

  function parseCustomCardThemeInput() {
    var el = $('customCardTheme');
    if (!el) return prefs.customCardTheme || null;
    var raw = el.value.trim();
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    var cardApi = globalThis.ChatSavorCardImage;
    if (cardApi && typeof cardApi.sanitizeCustomTheme === 'function') {
      var payload = parsed && parsed.theme && typeof parsed.theme === 'object' ? parsed.theme : parsed;
      return cardApi.sanitizeCustomTheme(payload);
    }
    return parsed;
  }

  function saveAllPrefs() {
    var templ = collectTemplatePrefs();
    var parsedCardTheme = null;
    try {
      parsedCardTheme = parseCustomCardThemeInput();
    } catch (error) {
      message('长图自定义主题 JSON 格式不正确：' + (error && error.message || error));
      return;
    }
    // Preserve non-form keys persisted by other surfaces (e.g. print.js pdfColumns/pdfMargin/pdfCover, wideModal, cardLayout).
    prefs = Object.assign({}, prefs, {
      frontmatter: $('frontmatter').checked,
      cotMode: $('cotMode').value,
      includeQuestion: $('includeQuestion').checked,
      questionStyle: $('questionStyle').value,
      vault: $('vault').value.trim(),
      vaultDir: $('vaultDir').value.trim(),
      theme: $('theme').value,
      historyEnabled: $('historyEnabled').checked,
      pdfFooterMode: $('pdfFooterMode').value,
      pdfFooterText: $('pdfFooterText').value.trim(),
      pdfWatermarkMode: $('pdfWatermarkMode').value,
      pdfWatermarkText: $('pdfWatermarkText').value.trim() || 'ChatSavor',
      pdfWatermarkOpacity: prefs.pdfWatermarkOpacity === undefined ? 0.07 : prefs.pdfWatermarkOpacity,
      pdfAutoPrint: prefs.pdfAutoPrint === undefined ? true : prefs.pdfAutoPrint,
      redaction: $('redaction') ? $('redaction').checked : false,
      redactMode: $('redactMode') ? $('redactMode').value : 'placeholder',
      redactWords: $('redactWords') ? $('redactWords').value.trim() : '',
      quickAction: $('quickAction') ? $('quickAction').value : (prefs.quickAction || 'copy-md'),
      lang: $('lang') ? $('lang').value : (prefs.lang || 'auto'),
      activeVaultProfile: prefs.activeVaultProfile || '',
      customCardTheme: parsedCardTheme,
      minimapEnabled: $('minimapEnabled') ? $('minimapEnabled').checked : (prefs.minimapEnabled !== false),
      minimapMinTurns: (function() {
        var raw = $('minimapMinTurns') ? parseInt($('minimapMinTurns').value, 10) : 3;
        if (!isFinite(raw)) raw = 3;
        return Math.max(0, Math.min(99, raw));
      })(),
      minimapDefaultExpanded: $('minimapDefaultExpanded') ? $('minimapDefaultExpanded').checked : false,
      highlighterEnabled: $('highlighterEnabled') ? $('highlighterEnabled').checked : (prefs.highlighterEnabled !== false),
      sidePanelActionClick: $('sidePanelActionClick') ? $('sidePanelActionClick').checked : (prefs.sidePanelActionClick === true),
    });
    Object.keys(templ).forEach(function(key) { prefs[key] = templ[key]; });
    // chrome.storage.local is the single cross-context source of truth.
    // The localStorage mirror below is only for backward compatibility.
    mirrorLocalStorage(prefs);
    if (globalThis.ChatSavorI18n) {
      globalThis.ChatSavorI18n.setLang(prefs.lang || 'auto');
      globalThis.ChatSavorI18n.applyToDocument(document);
    }
    save('prefs', prefs, function() { message('偏好已保存。'); });
  }
  $('save').addEventListener('click', saveAllPrefs);
  if ($('saveTemplates')) $('saveTemplates').addEventListener('click', saveAllPrefs);
  if ($('savePrivacy')) $('savePrivacy').addEventListener('click', saveAllPrefs);
  // Chat Minimap settings apply immediately without waiting for the Save button.
  ['minimapEnabled', 'minimapMinTurns', 'minimapDefaultExpanded', 'highlighterEnabled', 'sidePanelActionClick'].forEach(function(id) {
    var control = $(id);
    if (!control) return;
    control.addEventListener('change', function() {
      saveAllPrefs();
      if (id === 'sidePanelActionClick' && typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
        try { chrome.runtime.sendMessage({ type: 'CHATSAVOR_SET_SIDEPANEL_BEHAVIOR', openOnActionClick: control.checked }); } catch (ignored) {}
      }
    });
  });
  if ($('exportCardTheme')) $('exportCardTheme').addEventListener('click', function() {
    try {
      var themeObj = parseCustomCardThemeInput() || {};
      var cardApi = globalThis.ChatSavorCardImage;
      var json = cardApi && cardApi.exportThemeJson ? cardApi.exportThemeJson(themeObj) : JSON.stringify({ schema: 'chatsavor-card-theme', version: 1, theme: themeObj }, null, 2);
      downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), 'chatsavor-card-theme.json');
      message('已导出长图主题包 JSON。');
    } catch (error) {
      message('导出失败：' + (error && error.message || error));
    }
  });
  if ($('importCardTheme')) $('importCardTheme').addEventListener('click', function() {
    if ($('cardThemeFile')) $('cardThemeFile').click();
  });
  if ($('cardThemeFile')) $('cardThemeFile').addEventListener('change', function(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function() {
      try {
        var cardApi = globalThis.ChatSavorCardImage;
        var clean = cardApi && cardApi.importThemeJson ? cardApi.importThemeJson(reader.result) : JSON.parse(reader.result);
        if ($('customCardTheme')) $('customCardTheme').value = JSON.stringify(clean, null, 2);
        message('已导入长图主题包，点击「保存偏好设置」生效。');
      } catch (error) {
        message('主题 JSON 无效：' + (error && error.message || error));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  // ---------- Phase 5：离线知识库（IndexedDB 优先，storage.local 回退） ----------
  var selectedIds = {};
  var currentRecords = [];

  function historyApi() {
    return globalThis.ChatSavorHistoryDB || null;
  }

  function safeFilename(name) {
    return String(name || 'ai-response').replace(/[<>:"/\\|?*\x00-\x1F]/g, '').slice(0, 80) || 'ai-response';
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  }

  function currentFilter(query) {
    return {
      query: typeof query === 'string' ? query : ($('historySearch') ? $('historySearch').value : ''),
      platform: $('historyPlatform') ? $('historyPlatform').value : '',
      starredOnly: $('historyStarred') ? $('historyStarred').checked : false,
      tag: $('historyTag') ? $('historyTag').value : '',
    };
  }

  function normalizeItem(item) {
    var api2 = historyApi();
    if (api2 && typeof api2.normalizeRecord === 'function') return api2.normalizeRecord(item);
    var markdown = item && typeof item.markdown === 'string' ? item.markdown : '';
    return {
      id: (item && item.id) || 'legacy_' + Math.random().toString(36).slice(2, 10),
      title: (item && item.title) || 'AI Response',
      platform: (item && item.platform) || 'AI',
      platformId: (item && item.platformId) || '',
      sourceUrl: (item && item.sourceUrl) || '',
      mode: (item && item.mode) || 'single',
      markdown: markdown,
      charCount: markdown.length,
      time: (item && item.time) || '',
      timestamp: (item && item.timestamp) || 0,
      starred: !!(item && item.starred),
      tags: Array.isArray(item && item.tags) ? item.tags.slice() : [],
    };
  }

  // 统一取数：优先 IndexedDB（首次自动迁移旧 storage.local 历史）；不可用时读 chrome.storage.local['history']。
  function fetchRecords(filter, callback) {
    var api2 = historyApi();
    if (api2 && typeof api2.listRecords === 'function') {
      var ready = typeof api2.migrateLegacy === 'function' ? Promise.resolve(api2.migrateLegacy()).catch(function() {}) : Promise.resolve();
      ready.then(function() {
        return api2.listRecords(filter);
      }).then(function(records) {
        callback((records || []).map(normalizeItem), true);
      }, function() {
        load('history', [], function(list) { callback((list || []).map(normalizeItem), false); });
      });
      return;
    }
    load('history', [], function(list) {
      var q = String(filter.query || '').toLowerCase();
      var kept = (list || []).map(normalizeItem).filter(function(item) {
        if (filter.starredOnly && !item.starred) return false;
        if (filter.platform && item.platform !== filter.platform) return false;
        if (filter.tag) {
          var wanted = String(filter.tag).replace(/^#+/, '').toLowerCase();
          if (!item.tags.some(function(tag) { return tag.toLowerCase() === wanted; })) return false;
        }
        return !q || [item.title, item.platform, item.markdown].join(' ').toLowerCase().indexOf(q) !== -1;
      });
      callback(kept, false);
    });
  }

  var currentDigest = null;

  function listAllHistoryRecords() {
    var api2 = historyApi();
    if (api2 && (typeof api2.listAll === 'function' || typeof api2.listRecords === 'function')) {
      var migrated = typeof api2.migrateLegacy === 'function' ? Promise.resolve(api2.migrateLegacy()).catch(function() {}) : Promise.resolve();
      return migrated.then(function() {
        return typeof api2.listAll === 'function' ? api2.listAll() : api2.listRecords({});
      }).then(function(records) { return (records || []).map(normalizeItem); });
    }
    return new Promise(function(resolve) {
      load('history', [], function(list) { resolve((list || []).map(normalizeItem)); });
    });
  }

  function generateDigest(days) {
    var digest = globalThis.ChatSavorDigest;
    if (!digest || typeof digest.buildDigest !== 'function' || typeof digest.formatDigestMarkdown !== 'function') {
      message('学习报告模块未加载，请重新打开设置中心。');
      return Promise.resolve(null);
    }
    var button = $(days === 7 ? 'generateWeeklyDigest' : 'generateMonthlyDigest');
    if (button) button.disabled = true;
    message('正在从本地历史生成 ' + days + ' 天学习报告…');
    return listAllHistoryRecords().then(function(records) {
      return new Promise(function(resolve) {
        load('chatsavor_srs_state_v1', {}, function(srsMap) {
          var srsApi = globalThis.ChatSavorSrsReview;
          var srsStats = null;
          if (srsApi && srsMap && typeof srsMap === 'object') {
            var cards = Object.keys(srsMap).map(function(k) { return { srs: srsMap[k] }; });
            srsStats = srsApi.getStats(cards);
            srsStats.streak = typeof srsApi.computeStreak === 'function' ? srsApi.computeStreak(srsMap) : 0;
            renderSrsForecastChart(cards, srsStats.streak);
          }
          var stats = digest.buildDigest(records, { days: days, srsStats: srsStats });
          var markdown = digest.formatDigestMarkdown(stats);
          currentDigest = { stats: stats, markdown: markdown };
          var card = $('digestPreviewCard');
          if (card) { card.hidden = false; card.open = true; }
          if ($('digestPreviewTitle')) $('digestPreviewTitle').textContent = stats.periodLabel + '预览 · 最近 ' + days + ' 天';
          if ($('digestPreviewStats')) {
            $('digestPreviewStats').textContent = '归档 ' + stats.recordCount + ' 篇 · ' + stats.totalChars + ' 字符 · 星标 ' + stats.starredCount + ' 篇' + (srsStats ? (' · SRS 待复习 ' + srsStats.due) : '');
          }
          if ($('digestPreviewMarkdown')) $('digestPreviewMarkdown').textContent = markdown;
          message('✅ 已生成' + stats.periodLabel + '（纯本地统计，含 SRS 进度）。');
          resolve(currentDigest);
        });
      });
    }).catch(function(error) {
      message('学习报告生成失败：' + String(error && error.message || error));
      return null;
    }).then(function(result) {
      if (button) button.disabled = false;
      return result;
    });
  }

  function copyCurrentDigest() {
    if (!currentDigest) { message('请先生成周报或月报。'); return; }
    var button = $('copyDigestMarkdown');
    var copied = navigator.clipboard && typeof navigator.clipboard.writeText === 'function'
      ? navigator.clipboard.writeText(currentDigest.markdown)
      : (globalThis.ChatSavorMarkdown && typeof globalThis.ChatSavorMarkdown.copy === 'function'
        ? globalThis.ChatSavorMarkdown.copy(currentDigest.markdown, false)
        : Promise.reject(new Error('当前浏览器不支持剪贴板写入')));
    Promise.resolve(copied).then(function() {
      if (button) {
        button.textContent = '✓ 已复制';
        setTimeout(function() { button.textContent = '复制 Markdown'; }, 1500);
      }
      message('已复制学习报告 Markdown。');
    }).catch(function(error) { message('复制失败：' + String(error && error.message || error)); });
  }

  function downloadCurrentDigest() {
    if (!currentDigest) { message('请先生成周报或月报。'); return; }
    var filename = 'ChatSavor_' + currentDigest.stats.periodLabel + '_' + new Date().toISOString().slice(0, 10) + '.md';
    downloadBlob(new Blob([currentDigest.markdown], { type: 'text/markdown;charset=utf-8' }), filename);
    message('已下载：' + filename);
  }

  function persistRecords(mutator, done) {
    var api2 = historyApi();
    if (api2 && typeof api2.listRecords === 'function') {
      mutator(api2).then(function() { if (done) done(); }, function() { if (done) done(); });
      return;
    }
    load('history', [], function(list) {
      var items = (list || []).map(normalizeItem);
      mutator({
        updateRecord: function(id, patch) {
          items = items.map(function(item) { return item.id === id ? Object.assign({}, item, patch) : item; });
          return Promise.resolve();
        },
        deleteRecord: function(id) {
          items = items.filter(function(item) { return item.id !== id; });
          return Promise.resolve();
        },
        clearAll: function() {
          items = [];
          return Promise.resolve();
        },
        importRecords: function() { return Promise.resolve({ imported: 0 }); },
        listRecords: function() { return Promise.resolve(items); },
        addRecord: function(record) { items.unshift(normalizeItem(record)); return Promise.resolve(record); },
      }).then(function() {
        save('history', items, function() { if (done) done(); });
      });
    });
  }

  function platformOptions(records) {
    var select = $('historyPlatform');
    if (!select) return;
    var names = {};
    records.forEach(function(item) { if (item.platform) names[item.platform] = true; });
    var existing = Array.prototype.map.call(select.options, function(o) { return o.value; }).filter(Boolean);
    Object.keys(names).forEach(function(name) {
      if (existing.indexOf(name) === -1) {
        var option = document.createElement('option');
        option.value = name; option.textContent = name;
        select.appendChild(option);
      }
    });
  }

  function updateCollectionBar(count) {
    var label = $('historySelectedCount');
    var selected = Object.keys(selectedIds).length;
    if (label) {
      if (selected > 0) {
        var pickedNow = collectSelection(currentRecords);
        var totalChars = pickedNow.reduce(function(sum, item) {
          return sum + String(item && item.markdown || '').length;
        }, 0);
        var mins = totalChars > 0 ? Math.max(1, Math.round(totalChars / 400)) : 0;
        label.textContent = '已勾选 ' + selected + ' 条 · ' + totalChars + ' 字' + (mins ? '（约 ' + mins + ' 分钟）' : '');
      } else {
        label.textContent = '已勾选 0 条';
      }
    }
    ['collectionMd', 'collectionChapterMd', 'collectionHtml', 'collectionEpub', 'collectionZip', 'collectionMoc', 'collectionPodcast', 'collectionSrt', 'collectionVtt', 'collectionAnki', 'collectionRis', 'collectionJsonl', 'collectionCsv', 'collectionAddTag', 'collectionRemoveTag', 'collectionReadStatus', 'collectionDelete', 'collectionClear'].forEach(function(id) {
      var btn = $(id);
      if (btn) btn.disabled = selected === 0;
    });
    var bar = $('historyCollectionBar');
    if (bar && bar.classList) {
      bar.classList.toggle('is-empty', selected === 0);
      bar.classList.toggle('has-selection', selected > 0);
    }
    if ($('historyCount')) $('historyCount').textContent = '共 ' + count + ' 条记录';
  }

  function collectSelection(records) {
    var byId = {};
    (records || []).forEach(function(item) { byId[item.id] = item; });
    return Object.keys(selectedIds).map(function(id) { return byId[id]; }).filter(Boolean);
  }

  function recordsToTurns(records) {
    var turns = [];
    (records || []).forEach(function(item) {
      if (!item) return;
      if (item.title) turns.push({ role: 'user', markdown: String(item.title) });
      turns.push({ role: 'assistant', markdown: String(item.markdown || '') });
    });
    return turns;
  }

  function exportCollection(kind) {
    fetchRecords(currentFilter(''), function(records) {
      var picked = collectSelection(records);
      if (!picked.length) { message('请先勾选至少一条记录。'); return; }
      var api2 = historyApi();
      var stamp = new Date().toISOString().slice(0, 10);
      if (kind === 'chapter-md') {
        var cs = globalThis.ChatSavorChapters;
        if (!cs || typeof cs.splitIntoChapters !== 'function') { message('章节切分模块未加载。'); return; }
        var chapters = cs.splitIntoChapters(recordsToTurns(picked));
        var chapterMd = cs.renderChapteredMarkdown(chapters);
        downloadBlob(new Blob([chapterMd], { type: 'text/markdown;charset=utf-8' }), 'ChatSavor_章节合集_' + stamp + '.md');
        message('已按 ' + chapters.length + ' 个章节导出（.md）。');
        return;
      }
      if (kind === 'podcast') {
        var sb = globalThis.ChatSavorScriptBuilder;
        if (!sb || typeof sb.toPodcastScript !== 'function') { message('口播稿模块未加载。'); return; }
        var scriptMd = sb.toPodcastScript(recordsToTurns(picked));
        downloadBlob(new Blob([scriptMd], { type: 'text/markdown;charset=utf-8' }), 'ChatSavor_口播稿_' + stamp + '.md');
        message('已导出 ' + picked.length + ' 条记录为口播稿（.md）。');
        return;
      }
      if (kind === 'srt' || kind === 'vtt') {
        var sbSub = globalThis.ChatSavorScriptBuilder;
        if (!sbSub || typeof sbSub.toSrtSubtitles !== 'function') { message('字幕模块未加载。'); return; }
        var joined = picked.map(function(item) { return (item.title ? item.title + '。' : '') + (item.markdown || ''); }).join('\n\n');
        var isVtt = kind === 'vtt' && typeof sbSub.toVttSubtitles === 'function';
        var subText = isVtt ? sbSub.toVttSubtitles(joined) : sbSub.toSrtSubtitles(joined);
        var ext = isVtt ? '.vtt' : '.srt';
        var mime = isVtt ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8';
        downloadBlob(new Blob([subText], { type: mime }), 'ChatSavor_字幕_' + stamp + ext);
        message('已导出 ' + ext.toUpperCase().slice(1) + ' 字幕文件。');
        return;
      }
      if (kind === 'md') {
        var md = api2 && api2.composeCollectionMarkdown ? api2.composeCollectionMarkdown(picked) : picked.map(function(item) { return '# ' + item.title + '\n\n' + item.markdown; }).join('\n\n---\n\n');
        downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), 'ChatSavor_合集_' + stamp + '.md');
        message('已合并下载 ' + picked.length + ' 条记录（.md）。');
        return;
      }
      if (kind === 'html') {
        var html = api2 && api2.composeCollectionHtml ? api2.composeCollectionHtml(picked) : '<!doctype html><meta charset="utf-8"><pre>' + picked.map(function(i) { return i.markdown; }).join('\n\n') + '</pre>';
        downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), 'ChatSavor_合集_' + stamp + '.html');
        message('已合并下载 ' + picked.length + ' 条记录（.html）。');
        return;
      }
      if (kind === 'epub') {
        var epub = globalThis.ChatSavorEpub;
        if (!epub || typeof epub.buildEpubBlob !== 'function') { message('EPUB 模块未加载。'); return; }
        var markdown = api2 && api2.composeCollectionMarkdown ? api2.composeCollectionMarkdown(picked, { title: 'ChatSavor 跨对话合集' }) : picked.map(function(item) { return '## ' + item.title + '\n\n' + item.markdown; }).join('\n\n---\n\n');
        var result = epub.buildEpubBlob(markdown, { title: 'ChatSavor 跨对话合集', platform: 'ChatSavor', date: stamp, url: '' });
        downloadBlob(result.blob, result.filename);
        message('已导出台集 EPUB（' + result.chapters.length + ' 章）。');
        return;
      }
      if (kind === 'moc') {
        var ls = globalThis.ChatSavorLocalSearch;
        var mocMd = ls && ls.generateObsidianMoc
          ? ls.generateObsidianMoc(picked, { title: 'ChatSavor 主题索引 (MOC)' })
          : '# MOC\n\n' + picked.map(function(i) { return '- [[' + (i.title || 'Note') + ']]'; }).join('\n');
        downloadBlob(new Blob([mocMd], { type: 'text/markdown;charset=utf-8' }), 'ChatSavor_MOC_' + stamp + '.md');
        message('已生成 Obsidian MOC 索引（' + picked.length + ' 篇双链）。');
        return;
      }
      if (kind === 'anki') {
        var anki = globalThis.ChatSavorAnki;
        if (!anki || typeof anki.buildFromQaPairs !== 'function') { message('Anki 模块未加载。'); return; }
        var pairs = picked.map(function(item) {
          return { question: item.title || '回顾要点', answer: item.markdown || '', platform: item.platform || '', tags: item.tags || [] };
        });
        var colDeck = anki.buildFromQaPairs(pairs, { mode: 'basic', basename: 'ChatSavor_合集_' + stamp });
        downloadBlob(new Blob([colDeck.tsv], { type: 'text/tab-separated-values;charset=utf-8' }), colDeck.filename);
        message('已导出合集 Anki 闪卡（' + colDeck.count + ' 张）。');
        return;
      }
      if (kind === 'ris') {
        var sch = globalThis.ChatSavorScholar;
        if (!sch || typeof sch.extractCitationsFromText !== 'function') { message('学术引用模块未加载。'); return; }
        var combinedMd = picked.map(function(item) { return item.markdown || ''; }).join('\n\n');
        var allCites = sch.extractCitationsFromText(combinedMd);
        if (!allCites.length) { message('勾选的记录中未检测到可导出的引用链接。'); return; }
        var colRis = sch.exportRis(allCites);
        downloadBlob(new Blob([colRis], { type: 'application/x-research-info-systems;charset=utf-8' }), 'ChatSavor_文献合集_' + stamp + '.ris');
        message('已去重导出 ' + allCites.length + ' 条文献引用（.ris）。');
        return;
      }
      if (kind === 'jsonl') {
        var jsonl = picked.map(function(item) {
          return JSON.stringify({
            id: item.id || '',
            title: item.title || '',
            platform: item.platform || '',
            tags: Array.isArray(item.tags) ? item.tags : [],
            readStatus: item.readStatus || 'unread',
            starred: !!item.starred,
            time: item.time || '',
            markdown: item.markdown || ''
          });
        }).join('\n');
        downloadBlob(new Blob([jsonl], { type: 'application/x-ndjson;charset=utf-8' }), 'ChatSavor_语料_' + stamp + '.jsonl');
        message('已导出 ' + picked.length + ' 条记录为 JSONL 语料。');
        return;
      }
      if (kind === 'csv') {
        var csvCell = function(val) {
          var s = String(val == null ? '' : val);
          return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        };
        var header = ['id', 'title', 'platform', 'tags', 'readStatus', 'starred', 'time', 'chars', 'markdown'];
        var rows = picked.map(function(item) {
          var mdText = String(item.markdown || '');
          return [
            item.id || '',
            item.title || '',
            item.platform || '',
            Array.isArray(item.tags) ? item.tags.join('; ') : '',
            item.readStatus || 'unread',
            item.starred ? 'true' : 'false',
            item.time || '',
            mdText.length,
            mdText
          ].map(csvCell).join(',');
        });
        var csvContent = '\uFEFF' + [header.join(',')].concat(rows).join('\r\n');
        downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8' }), 'ChatSavor_清单_' + stamp + '.csv');
        message('已导出 ' + picked.length + ' 条记录为 CSV 表格。');
        return;
      }
      if (kind === 'zip') {
        var zip = globalThis.ChatSavorZip;
        if (!zip || typeof zip.pack !== 'function') { message('ZIP 模块未加载。'); return; }
        var index = api2 && api2.collectionIndex ? api2.collectionIndex(picked) : { markdown: '# 合集目录索引\n', entries: picked.map(function(item, i) { return { name: (i + 1) + '_' + safeFilename(item.title) + '.md', markdown: item.markdown }; }) };
        var entries = [{ name: '00_合集索引.md', data: index.markdown }].concat(index.entries.map(function(entry) {
          return { name: entry.name, data: entry.markdown };
        }));
        downloadBlob(zip.pack(entries, 'application/zip'), 'ChatSavor_合集_' + stamp + '.zip');
        message('已打包 ' + picked.length + ' 条记录（拆分 ZIP）。');
      }
    });
  }

  function codeLangOptions(langs) {
    var select = $('historyCodeLang');
    if (!select) return;
    var existing = Array.prototype.map.call(select.options, function(o) { return o.value; }).filter(Boolean);
    (langs || []).forEach(function(lang) {
      if (existing.indexOf(lang) === -1) {
        var opt = document.createElement('option');
        opt.value = lang; opt.textContent = lang.toUpperCase();
        select.appendChild(opt);
      }
    });
  }

  function renderHistory(query) {
    var filter = currentFilter(query);
    var contentType = $('historyContentType') ? $('historyContentType').value : '';
    var codeLang = $('historyCodeLang') ? $('historyCodeLang').value : '';
    var readStatusFilter = $('ragReadStatusFilter') ? $('ragReadStatusFilter').value : '';
    var ls = globalThis.ChatSavorLocalSearch;
    // When inverted index is loaded, fetch platform/tag/starred records and apply fast faceted search.
    var fetchFilter = ls ? Object.assign({}, filter, { query: '' }) : filter;
    fetchRecords(fetchFilter, function(rawRecords) {
      var records = rawRecords;
      if (ls && typeof ls.buildIndex === 'function') {
        var idx = ls.buildIndex(rawRecords);
        codeLangOptions(idx.allCodeLangs());
        if (filter.query || contentType || codeLang) {
          records = idx.search(filter.query, { contentType: contentType, codeLang: codeLang }).map(function(hit) { return hit.record; });
        }
      }
      if (readStatusFilter) {
        records = (records || []).filter(function(item) {
          var st = item && item.readStatus ? item.readStatus : 'unread';
          return st === readStatusFilter;
        });
      }
      var sortMode = $('historySort') ? $('historySort').value : 'newest';
      if (historyUiMod && typeof historyUiMod.sortHistoryItems === 'function') {
        records = historyUiMod.sortHistoryItems(records || [], sortMode);
      } else {
        records = (records || []).slice().sort(function(a, b) {
          if (sortMode === 'oldest') return String(a.time || '').localeCompare(String(b.time || ''));
          if (sortMode === 'longest') return String(b.markdown || '').length - String(a.markdown || '').length;
          if (sortMode === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN');
          return String(b.time || '').localeCompare(String(a.time || ''));
        });
      }
      currentRecords = records;
      platformOptions(rawRecords);
      renderTagChips(rawRecords);
      if (globalThis.ChatSavorLocalRag && $('readProgressBadge')) {
        var progNow = globalThis.ChatSavorLocalRag.summarizeReadProgress(rawRecords || []);
        $('readProgressBadge').textContent = '已掌握 ' + progNow.mastered + ' / ' + progNow.total + ' (' + progNow.percent + '%)';
      }
      var container = $('historyList');
      if (!container) return;
      container.innerHTML = '';
      updateCollectionBar(records.length);
      if (!records.length) {
        var empty = document.createElement('div');
        empty.className = 'history-empty';
        var hasFilter = Boolean(filter.query || filter.platform || filter.tag || filter.starredOnly || contentType || codeLang || readStatusFilter);
        empty.textContent = hasFilter ? '没有匹配的导出历史记录。' : '暂无导出历史记录，在任意 AI 对话页点击导出后将自动归档于此';
        if (hasFilter) {
          var resetBtn = document.createElement('button');
          resetBtn.type = 'button';
          resetBtn.className = 'btn secondary';
          resetBtn.style.marginLeft = '10px';
          resetBtn.textContent = '重置全部筛选';
          resetBtn.addEventListener('click', resetHistoryFilters);
          empty.appendChild(resetBtn);
        }
        container.appendChild(empty);
        return;
      }
      records.forEach(function(item) {
        var box = document.createElement('div');
        box.className = 'history-item';
        if (item.starred) box.classList.add('starred');
        var head = document.createElement('div');
        head.className = 'history-head';
        var pick = document.createElement('label');
        pick.className = 'history-pick';
        var check = document.createElement('input');
        check.type = 'checkbox';
        check.className = 'history-check';
        check.checked = !!selectedIds[item.id];
        check.addEventListener('change', function() {
          if (check.checked) selectedIds[item.id] = true;
          else delete selectedIds[item.id];
          updateCollectionBar(currentRecords.length);
        });
        pick.appendChild(check);
        var star = document.createElement('button');
        star.className = 'history-star';
        star.type = 'button';
        star.title = item.starred ? '取消星标' : '标记星标';
        star.textContent = item.starred ? '★' : '☆';
        star.addEventListener('click', function() {
          var next = !item.starred;
          persistRecords(function(api2) { return api2.updateRecord(item.id, { starred: next }); }, function() { renderHistory(filter.query); });
        });
        var platformBadge = document.createElement('span');
        platformBadge.className = 'platform-badge';
        platformBadge.textContent = item.platform || 'AI';
        var statusOrder = ['unread', 'learning', 'mastered'];
        var statusLabels = { unread: '待读', learning: '消化中', mastered: '已掌握' };
        var curStatus = statusLabels[item.readStatus] ? item.readStatus : 'unread';
        var statusBadge = document.createElement('button');
        statusBadge.type = 'button';
        statusBadge.className = 'secondary history-status-badge';
        statusBadge.dataset.status = curStatus;
        statusBadge.title = '点击切换消化状态（待读 → 消化中 → 已掌握）';
        statusBadge.style.cssText = 'font-size:11px;padding:1px 7px;border-radius:999px;line-height:1.5;cursor:pointer;';
        statusBadge.textContent = statusLabels[curStatus];
        statusBadge.addEventListener('click', function() {
          var nextStatus = statusOrder[(statusOrder.indexOf(curStatus) + 1) % statusOrder.length];
          persistRecords(function(api2) { return api2.updateRecord(item.id, { readStatus: nextStatus }); }, function() {
            renderHistory(filter.query);
          });
        });
        var titleEl = document.createElement('strong');
        titleEl.className = 'history-title';
        titleEl.textContent = item.title || 'AI Response';
        var metaEl = document.createElement('span');
        metaEl.className = 'history-meta';
        metaEl.textContent = (item.time || '') + ' · ' + String((item.markdown || '').length) + ' 字';
        head.appendChild(pick); head.appendChild(star); head.appendChild(platformBadge); head.appendChild(statusBadge); head.appendChild(titleEl); head.appendChild(metaEl);
        var pre = document.createElement('pre');
        pre.textContent = item.markdown || '';
        box.appendChild(head); box.appendChild(pre);
        if (item.tags && item.tags.length) {
          var tagRow = document.createElement('div');
          tagRow.className = 'history-tags';
          item.tags.forEach(function(tag) {
            var chip = document.createElement('span');
            chip.className = 'history-tag';
            chip.textContent = tag;
            tagRow.appendChild(chip);
          });
          box.appendChild(tagRow);
        }
        if (item.sourceUrl) {
          var source = document.createElement('div');
          source.className = 'history-source';
          source.textContent = '来源：' + item.sourceUrl;
          box.appendChild(source);
        }
        var actions = document.createElement('div');
        actions.className = 'history-actions';
        var copy = document.createElement('button');
        copy.className = 'secondary'; copy.textContent = '复制';
        copy.addEventListener('click', function() {
          var done = function() {
            copy.textContent = '✓ 已复制';
            message('已复制到剪贴板。');
            setTimeout(function() { copy.textContent = '复制'; }, 1500);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(item.markdown || '').then(done, done);
          else done();
        });
        var download = document.createElement('button');
        download.className = 'secondary'; download.textContent = '下载 .md';
        download.addEventListener('click', function() {
          var filename = safeFilename(item.title) + '.md';
          downloadBlob(new Blob([item.markdown || ''], { type: 'text/markdown;charset=utf-8' }), filename);
          message('已下载：' + filename);
        });
        var preview = document.createElement('button');
        preview.className = 'secondary'; preview.textContent = '二次预览';
        preview.addEventListener('click', function() {
          var escHtml = function(s) {
            return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
          };
          var w = window.open('', '_blank');
          if (w) {
            w.document.write('<!doctype html><meta charset="utf-8"><title>' + escHtml(item.title) + '</title>' +
              '<style>body{max-width:820px;margin:32px auto;padding:0 18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.7;color:#1f2937}pre{white-space:pre-wrap;background:#f6f8fa;padding:14px;border-radius:8px}</style>' +
              '<pre>' + escHtml(item.markdown) + '</pre>');
            w.document.close();
          } else {
            message('浏览器拦截了二次预览窗口，请允许弹出式窗口后重试。');
          }
        });
        var tagEdit = document.createElement('input');
        tagEdit.type = 'text';
        tagEdit.className = 'history-tag-edit';
        tagEdit.placeholder = '标签，逗号分隔';
        tagEdit.value = (item.tags || []).join(', ');
        tagEdit.addEventListener('change', function() {
          var tags = tagEdit.value.split(/[,，]/).map(function(tag) { return tag.trim(); }).filter(Boolean);
          persistRecords(function(api2) { return api2.updateRecord(item.id, { tags: tags }); }, function() { renderHistory(filter.query); });
        });
        var editBtn = document.createElement('button');
        editBtn.className = 'secondary history-edit-btn'; editBtn.textContent = '编辑';
        editBtn.addEventListener('click', function() {
          if (box.querySelector('.history-inline-editor')) return;
          var editor = document.createElement('textarea');
          editor.className = 'history-inline-editor';
          editor.style.cssText = 'width:100%;min-height:120px;margin-top:8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;padding:8px;border:1px solid var(--cs-border);border-radius:8px;background:var(--cs-bg);color:var(--cs-text)';
          editor.value = item.markdown || '';
          var saveEdit = document.createElement('button');
          saveEdit.className = 'btn history-save-edit';
          saveEdit.textContent = '保存修改';
          saveEdit.style.marginTop = '6px';
          saveEdit.addEventListener('click', function() {
            var updated = editor.value;
            persistRecords(function(api2) { return api2.updateRecord(item.id, { markdown: updated }); }, function() {
              message('已更新历史笔记内容。');
              renderHistory(filter.query);
            });
          });
          box.insertBefore(editor, actions);
          box.insertBefore(saveEdit, actions);
        });
        var reexport = document.createElement('select');
        reexport.className = 'history-reexport';
        reexport.setAttribute('aria-label', '再导出格式');
        [['', '再导出…'], ['html', '离线 .html'], ['epub', '电子书 .epub'], ['slides', '幻灯片 .slides.html'], ['pptx', '演示文稿 .pptx'], ['wechat', '复制公众号排版'], ['podcast', '口播稿 .md'], ['srt', 'SRT 字幕'], ['vtt', 'VTT 字幕'], ['anki', 'Anki 闪卡 .tsv'], ['ris', '文献引用 .ris']].forEach(function(pair) {
          var o = document.createElement('option');
          o.value = pair[0]; o.textContent = pair[1];
          reexport.appendChild(o);
        });
        reexport.addEventListener('change', function() {
          var fmt = reexport.value;
          reexport.value = '';
          if (!fmt) return;
          var md = item.markdown || '';
          var base = safeFilename(item.title);
          if (fmt === 'html') {
            var rendered = globalThis.ChatSavorMarkdown ? globalThis.ChatSavorMarkdown.render(md) : '<pre>' + md.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</pre>';
            downloadBlob(new Blob(['<!doctype html><meta charset="utf-8"><title>' + base + '</title><body style="max-width:820px;margin:32px auto;padding:0 18px;font-family:sans-serif;line-height:1.7">' + rendered + '</body>'], { type: 'text/html;charset=utf-8' }), base + '.html');
            message('已导出：' + base + '.html');
          } else if (fmt === 'epub' && globalThis.ChatSavorEpub) {
            var ep = globalThis.ChatSavorEpub.buildEpubBlob(md, { title: item.title || 'AI Response', platform: item.platform || 'AI', date: (item.time || '').slice(0, 10) });
            downloadBlob(ep.blob, base + '.epub');
            message('已导出：' + base + '.epub');
          } else if (fmt === 'slides' && globalThis.ChatSavorSlides) {
            var sl = globalThis.ChatSavorSlides.buildSlidesHtml(md, { title: item.title || 'AI Response', platform: item.platform || 'AI', date: (item.time || '').slice(0, 10) });
            downloadBlob(new Blob([sl], { type: 'text/html;charset=utf-8' }), base + '.slides.html');
            message('已导出：' + base + '.slides.html');
          } else if (fmt === 'pptx' && globalThis.ChatSavorPptx) {
            var pptBlob = globalThis.ChatSavorPptx.build(md, { title: item.title || 'AI Response', platform: item.platform || 'AI', date: (item.time || '').slice(0, 10) });
            downloadBlob(pptBlob, base + '.pptx');
            message('已导出：' + base + '.pptx');
          } else if (fmt === 'wechat' && globalThis.ChatSavorWechat) {
            globalThis.ChatSavorWechat.copyForWechat(md, { theme: 'tech-blue', footnotes: true }).then(function(res) {
              message(res && res.ok ? '已复制公众号排版，可直接粘贴至微信编辑器。' : '复制公众号排版失败。');
            });
          } else if (fmt === 'podcast' && globalThis.ChatSavorScriptBuilder) {
            var pScript = globalThis.ChatSavorScriptBuilder.toPodcastScript([{ role: 'user', markdown: item.title || '' }, { role: 'assistant', markdown: md }]);
            downloadBlob(new Blob([pScript], { type: 'text/markdown;charset=utf-8' }), base + '.podcast.md');
            message('已导出：' + base + '.podcast.md');
          } else if ((fmt === 'srt' || fmt === 'vtt') && globalThis.ChatSavorScriptBuilder) {
            var useVtt = fmt === 'vtt' && typeof globalThis.ChatSavorScriptBuilder.toVttSubtitles === 'function';
            var subBody = useVtt ? globalThis.ChatSavorScriptBuilder.toVttSubtitles(md) : globalThis.ChatSavorScriptBuilder.toSrtSubtitles(md);
            var subExt = useVtt ? '.vtt' : '.srt';
            downloadBlob(new Blob([subBody], { type: useVtt ? 'text/vtt;charset=utf-8' : 'text/plain;charset=utf-8' }), base + subExt);
            message('已导出：' + base + subExt);
          } else if (fmt === 'anki' && globalThis.ChatSavorAnki) {
            var deck = globalThis.ChatSavorAnki.buildFromQaPairs([{ question: item.title || '回顾要点', answer: md, platform: item.platform || '', tags: item.tags || [] }], { mode: 'basic', basename: base });
            downloadBlob(new Blob([deck.tsv], { type: 'text/tab-separated-values;charset=utf-8' }), deck.filename);
            message('已导出 Anki 闪卡：' + deck.filename);
          } else if (fmt === 'ris' && globalThis.ChatSavorScholar) {
            var cites = globalThis.ChatSavorScholar.extractCitationsFromText(md);
            if (!cites.length) { message('未在该记录中检测到可导出的引用链接。'); return; }
            var risText = globalThis.ChatSavorScholar.exportRis(cites);
            downloadBlob(new Blob([risText], { type: 'application/x-research-info-systems;charset=utf-8' }), base + '.ris');
            message('已导出 ' + cites.length + ' 条文献引用：' + base + '.ris');
          }
        });
        var del = document.createElement('button');
        del.className = 'secondary'; del.textContent = '删除';
        del.addEventListener('click', function() {
          delete selectedIds[item.id];
          persistRecords(function(api2) { return api2.deleteRecord(item.id); }, function() { renderHistory(filter.query); });
        });
        actions.appendChild(copy); actions.appendChild(download); actions.appendChild(preview); actions.appendChild(editBtn); actions.appendChild(reexport); actions.appendChild(tagEdit); actions.appendChild(del);
        box.appendChild(actions);
        container.appendChild(box);
      });
    });
  }

  if ($('generateWeeklyDigest')) $('generateWeeklyDigest').addEventListener('click', function() { generateDigest(7); });
  if ($('generateMonthlyDigest')) $('generateMonthlyDigest').addEventListener('click', function() { generateDigest(30); });
  if ($('copyDigestMarkdown')) $('copyDigestMarkdown').addEventListener('click', copyCurrentDigest);
  if ($('downloadDigestMarkdown')) $('downloadDigestMarkdown').addEventListener('click', downloadCurrentDigest);

  function renderTagChips(records) {
    var box = $('historyTagChips');
    if (!box) return;
    var counts = Object.create(null);
    (records || []).forEach(function(item) {
      var tags = Array.isArray(item && item.tags) ? item.tags : [];
      tags.forEach(function(t) {
        var clean = String(t || '').trim();
        if (!clean) return;
        counts[clean] = (counts[clean] || 0) + 1;
      });
    });
    var sorted = Object.keys(counts).sort(function(a, b) {
      return counts[b] - counts[a] || a.localeCompare(b, 'zh-CN');
    }).slice(0, 10);
    box.innerHTML = '';
    if (!sorted.length) return;
    var activeTag = ($('historyTag') && $('historyTag').value || '').trim().toLowerCase();
    sorted.forEach(function(tag) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tag-chip' + (activeTag === tag.toLowerCase() ? ' is-active' : '');
      btn.textContent = '#' + tag + ' (' + counts[tag] + ')';
      btn.addEventListener('click', function() {
        var input = $('historyTag');
        if (!input) return;
        var cur = input.value.trim().toLowerCase();
        input.value = (cur === tag.toLowerCase()) ? '' : tag;
        renderHistory($('historySearch') ? $('historySearch').value : '');
      });
      box.appendChild(btn);
    });
  }

  function resetHistoryFilters() {
    if ($('historySearch')) $('historySearch').value = '';
    if ($('historyPlatform')) $('historyPlatform').value = '';
    if ($('historyContentType')) $('historyContentType').value = '';
    if ($('historyCodeLang')) $('historyCodeLang').value = '';
    if ($('historyTag')) $('historyTag').value = '';
    if ($('historyStarred')) $('historyStarred').checked = false;
    if ($('ragReadStatusFilter')) $('ragReadStatusFilter').value = '';
    renderHistory('');
    message('已重置历史记录筛选条件。');
  }

  $('historySearch').addEventListener('input', function() { renderHistory($('historySearch').value); });
  if ($('historyPlatform')) $('historyPlatform').addEventListener('change', function() { renderHistory($('historySearch').value); });
  if ($('historyContentType')) $('historyContentType').addEventListener('change', function() { renderHistory($('historySearch').value); });
  if ($('historyCodeLang')) $('historyCodeLang').addEventListener('change', function() { renderHistory($('historySearch').value); });
  if ($('historySort')) $('historySort').addEventListener('change', function() {
    save('historySort', $('historySort').value, function() {
      renderHistory($('historySearch').value);
    });
  });
  if ($('historyTag')) $('historyTag').addEventListener('input', function() { renderHistory($('historySearch').value); });
  if ($('historyStarred')) $('historyStarred').addEventListener('change', function() { renderHistory($('historySearch').value); });
  if ($('ragReadStatusFilter')) $('ragReadStatusFilter').addEventListener('change', function() { renderHistory($('historySearch').value); });
  if ($('historyResetFilters')) $('historyResetFilters').addEventListener('click', resetHistoryFilters);
  if ($('dedupeHistory')) $('dedupeHistory').addEventListener('click', function() {
    var ls = globalThis.ChatSavorLocalSearch;
    if (!ls || typeof ls.findDuplicates !== 'function') return;
    fetchRecords({ query: '', platform: '', tag: '', starredOnly: false }, function(all) {
      var res = ls.findDuplicates(all, 'content');
      if (!res.duplicateCount) { message('未发现重复快照。'); return; }
      persistRecords(function(api2) {
        return res.duplicateIds.reduce(function(p, id) {
          return p.then(function() { return api2.deleteRecord(id); });
        }, Promise.resolve());
      }, function() {
        res.duplicateIds.forEach(function(id) { delete selectedIds[id]; });
        renderHistory($('historySearch').value);
        message('已清理 ' + res.duplicateCount + ' 条重复快照。');
      });
    });
  });
  $('clearHistory').addEventListener('click', function() {
    var api2 = historyApi();
    var finish = function() { selectedIds = {}; renderHistory(''); message('历史记录已清空。'); };
    if (api2 && typeof api2.clearAll === 'function') Promise.resolve(api2.clearAll()).then(finish, finish);
    else save('history', [], finish);
  });
  if ($('collectionMd')) $('collectionMd').addEventListener('click', function() { exportCollection('md'); });
  if ($('collectionChapterMd')) $('collectionChapterMd').addEventListener('click', function() { exportCollection('chapter-md'); });
  if ($('collectionHtml')) $('collectionHtml').addEventListener('click', function() { exportCollection('html'); });
  if ($('collectionEpub')) $('collectionEpub').addEventListener('click', function() { exportCollection('epub'); });
  if ($('collectionZip')) $('collectionZip').addEventListener('click', function() { exportCollection('zip'); });
  if ($('collectionMoc')) $('collectionMoc').addEventListener('click', function() { exportCollection('moc'); });
  if ($('collectionPodcast')) $('collectionPodcast').addEventListener('click', function() { exportCollection('podcast'); });
  if ($('collectionSrt')) $('collectionSrt').addEventListener('click', function() { exportCollection('srt'); });
  if ($('collectionVtt')) $('collectionVtt').addEventListener('click', function() { exportCollection('vtt'); });
  if ($('collectionAnki')) $('collectionAnki').addEventListener('click', function() { exportCollection('anki'); });
  if ($('collectionRis')) $('collectionRis').addEventListener('click', function() { exportCollection('ris'); });
  if ($('collectionJsonl')) $('collectionJsonl').addEventListener('click', function() { exportCollection('jsonl'); });
  if ($('collectionCsv')) $('collectionCsv').addEventListener('click', function() { exportCollection('csv'); });
  if ($('collectionAddTag')) $('collectionAddTag').addEventListener('click', function() {
    fetchRecords(currentFilter(''), function(records) {
      var picked = collectSelection(records);
      if (!picked.length) { message('请先勾选至少一条记录。'); return; }
      openInlinePrompt('为勾选的 ' + picked.length + ' 条记录追加标签（逗号分隔）：', '', function(raw) {
        var added = String(raw || '').split(/[,，]/).map(function(t) { return t.trim(); }).filter(Boolean);
        if (!added.length) return;
        persistRecords(function(api2) {
          return picked.reduce(function(p, item) {
            return p.then(function() {
              var merged = [];
              var seen = {};
              (item.tags || []).concat(added).forEach(function(tag) {
                var k = String(tag || '').trim();
                if (!k || seen[k]) return;
                seen[k] = true;
                merged.push(k);
              });
              return api2.updateRecord(item.id, { tags: merged });
            });
          }, Promise.resolve());
        }, function() {
          renderHistory($('historySearch') ? $('historySearch').value : '');
          message('已为 ' + picked.length + ' 条记录追加标签：' + added.join('、'));
        });
      });
    });
  });
  if ($('collectionRemoveTag')) $('collectionRemoveTag').addEventListener('click', function() {
    fetchRecords(currentFilter(''), function(records) {
      var picked = collectSelection(records);
      if (!picked.length) { message('请先勾选至少一条记录。'); return; }
      openInlinePrompt('从勾选的 ' + picked.length + ' 条记录移除标签（逗号分隔）：', '', function(raw) {
        var removeSet = {};
        String(raw || '').split(/[,，]/).map(function(t) { return t.trim(); }).filter(Boolean).forEach(function(t) { removeSet[t] = true; });
        var removeList = Object.keys(removeSet);
        if (!removeList.length) return;
        persistRecords(function(api2) {
          return picked.reduce(function(p, item) {
            return p.then(function() {
              var nextTags = (item.tags || []).filter(function(tag) { return !removeSet[String(tag || '').trim()]; });
              return api2.updateRecord(item.id, { tags: nextTags });
            });
          }, Promise.resolve());
        }, function() {
          renderHistory($('historySearch') ? $('historySearch').value : '');
          message('已从 ' + picked.length + ' 条记录移除标签：' + removeList.join('、'));
        });
      });
    });
  });
  if ($('collectionReadStatus')) $('collectionReadStatus').addEventListener('change', function() {
    var status = $('collectionReadStatus').value;
    $('collectionReadStatus').value = '';
    if (!status) return;
    fetchRecords(currentFilter(''), function(records) {
      var picked = collectSelection(records);
      if (!picked.length) { message('请先勾选至少一条记录。'); return; }
      persistRecords(function(api2) {
        return picked.reduce(function(p, item) {
          return p.then(function() { return api2.updateRecord(item.id, { readStatus: status }); });
        }, Promise.resolve());
      }, function() {
        var labels = { unread: '待读', learning: '消化中', mastered: '已掌握' };
        var rag = globalThis.ChatSavorLocalRag;
        if (rag && $('readProgressBadge')) {
          fetchRecords({ query: '', platform: '', tag: '', starredOnly: false }, function(all) {
            var prog = rag.summarizeReadProgress(all || []);
            $('readProgressBadge').textContent = '已掌握 ' + prog.mastered + ' / ' + prog.total + ' (' + prog.percent + '%)';
          });
        }
        renderHistory($('historySearch') ? $('historySearch').value : '');
        message('已将 ' + picked.length + ' 条记录标记为「' + (labels[status] || status) + '」。');
      });
    });
  });
  if ($('collectionSelectAll')) $('collectionSelectAll').addEventListener('click', function() {
    fetchRecords(currentFilter($('historySearch') ? $('historySearch').value : ''), function(records) {
      var count = 0;
      (records || []).forEach(function(item) {
        if (item && item.id) { selectedIds[item.id] = true; count += 1; }
      });
      renderHistory($('historySearch') ? $('historySearch').value : '');
      message(count ? ('已全选当前筛选结果（' + count + ' 条）。') : '当前没有可勾选的记录。');
    });
  });
  var deleteArmTimer = null;
  var deleteArmed = false;
  if ($('collectionDelete')) $('collectionDelete').addEventListener('click', function() {
    var btn = $('collectionDelete');
    var ids = Object.keys(selectedIds);
    if (!ids.length) { message('请先勾选至少一条记录。'); return; }
    if (!deleteArmed) {
      deleteArmed = true;
      btn.textContent = '确认删除 ' + ids.length + ' 条？';
      if (deleteArmTimer) clearTimeout(deleteArmTimer);
      deleteArmTimer = setTimeout(function() {
        deleteArmed = false;
        btn.textContent = '批量删除';
      }, 4000);
      return;
    }
    deleteArmed = false;
    if (deleteArmTimer) { clearTimeout(deleteArmTimer); deleteArmTimer = null; }
    btn.textContent = '批量删除';
    persistRecords(function(api2) {
      return ids.reduce(function(p, id) {
        return p.then(function() { return api2.deleteRecord(id); });
      }, Promise.resolve());
    }, function() {
      ids.forEach(function(id) { delete selectedIds[id]; });
      renderHistory($('historySearch') ? $('historySearch').value : '');
      message('已批量删除 ' + ids.length + ' 条记录。');
    });
  });
  if ($('collectionInvert')) $('collectionInvert').addEventListener('click', function() {
    var list = currentRecords || [];
    if (!list.length) { message('当前没有可反选的记录。'); return; }
    list.forEach(function(item) {
      if (!item || !item.id) return;
      if (selectedIds[item.id]) delete selectedIds[item.id];
      else selectedIds[item.id] = true;
    });
    renderHistory($('historySearch') ? $('historySearch').value : '');
    message('已反选当前筛选结果（已勾选 ' + Object.keys(selectedIds).length + ' 条）。');
  });
  if ($('collectionClear')) $('collectionClear').addEventListener('click', function() { selectedIds = {}; renderHistory($('historySearch').value); });

  // ---------- 全量备份 / 恢复 ----------
  function highlightStoreApi() { return window.ChatSavorHighlightStore || null; }

  var storageMod = globalThis.ChatSavorOptionsStorage || null;
  var historyUiMod = globalThis.ChatSavorOptionsHistoryUI || null;
  var ecoAiMod = globalThis.ChatSavorOptionsEcoAI || null;
  var LAST_BACKUP_KEY = storageMod ? storageMod.LAST_BACKUP_KEY : 'chatsavor_last_backup_at';
  var BASKETS_STORAGE_KEY = 'chatsavor_baskets_v1';

  function formatBackupStatus(isoOrTs) {
    return storageMod ? storageMod.formatBackupStatus(isoOrTs) : '';
  }

  function renderStorageQuota() {
    if (storageMod) storageMod.renderStorageQuota($('storageQuotaText'), $('storageQuotaBar'));
  }

  function renderBackupStatus() {
    var el = $('backupStatusHint');
    if (!el) return;
    load(LAST_BACKUP_KEY, '', function(val) {
      el.textContent = formatBackupStatus(val);
    });
    renderStorageQuota();
  }

  function summarizeBackupPayload(payload, mode) {
    return storageMod ? storageMod.summarizeBackupPayload(payload, mode) : '';
  }

  function exportBackup() {
    var api2 = historyApi();
    var hlStore = highlightStoreApi();
    var tasks = [
      new Promise(function(resolve) { load('prefs', {}, resolve); }),
      new Promise(function(resolve) { load('multiQaPrefs', {}, resolve); }),
      new Promise(function(resolve) { load('customRules', [], resolve); }),
      new Promise(function(resolve) { load('exportProfiles', [], resolve); }),
      api2 && typeof api2.exportAll === 'function'
        ? Promise.resolve(api2.exportAll()).catch(function() { return []; })
        : new Promise(function(resolve) { load('history', [], resolve); }),
      hlStore && typeof hlStore.listAll === 'function'
        ? Promise.resolve(hlStore.listAll()).catch(function() { return []; })
        : new Promise(function(resolve) { load('chatsavor_highlights', [], resolve); }),
      new Promise(function(resolve) { load(BASKETS_STORAGE_KEY, [], resolve); }),
      new Promise(function(resolve) { load('customSmartCollections', [], resolve); }),
      new Promise(function(resolve) { load('chatsavor_srs_state_v1', {}, resolve); }),
    ];
    Promise.all(tasks).then(function(values) {
      var highlights = Array.isArray(values[5]) ? values[5] : [];
      var baskets = Array.isArray(values[6]) ? values[6] : [];
      var customSmartCollections = Array.isArray(values[7]) ? values[7] : [];
      var srsState = values[8] && typeof values[8] === 'object' ? values[8] : {};
      var exportedAt = new Date().toISOString();
      var payload = {
        backupVersion: 2,
        exportedAt: exportedAt,
        prefs: values[0] || {},
        multiQaPrefs: values[1] || {},
        customRules: values[2] || [],
        exportProfiles: values[3] || [],
        history: (values[4] || []).map(normalizeItem),
        highlights: highlights,
        baskets: baskets,
        customSmartCollections: customSmartCollections,
        srsState: srsState,
      };
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), 'chatsavor-backup-' + exportedAt.slice(0, 10) + '.json');
      save(LAST_BACKUP_KEY, exportedAt, function() { renderBackupStatus(); });
      message('已导出全量备份（' + payload.history.length + ' 条历史' + (highlights.length ? '、' + highlights.length + ' 条高亮' : '') + (baskets.length ? '、' + baskets.length + ' 个知识篮' : '') + '）。');
    });
  }

  function applyBackup(payload, mode) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('备份文件结构不正确');
    var api2 = historyApi();
    var hlStore = highlightStoreApi();
    var history = Array.isArray(payload.history) ? payload.history : [];
    var hasHighlights = Array.isArray(payload.highlights);
    var hasBaskets = Array.isArray(payload.baskets);
    var restore = function() {
      var jobs = [];
      if (payload.prefs) jobs.push(new Promise(function(resolve) { save('prefs', payload.prefs, resolve); }));
      if (payload.multiQaPrefs) jobs.push(new Promise(function(resolve) { save('multiQaPrefs', payload.multiQaPrefs, resolve); }));
      if (payload.customRules) jobs.push(new Promise(function(resolve) { save('customRules', payload.customRules, resolve); }));
      if (payload.exportProfiles) jobs.push(new Promise(function(resolve) { save('exportProfiles', payload.exportProfiles, resolve); }));
      if (Array.isArray(payload.customSmartCollections)) jobs.push(new Promise(function(resolve) { save('customSmartCollections', payload.customSmartCollections, resolve); }));
      if (payload.srsState && typeof payload.srsState === 'object') jobs.push(new Promise(function(resolve) { save('chatsavor_srs_state_v1', payload.srsState, resolve); }));
      if (hasHighlights || mode === 'overwrite') {
        var incomingHighlights = hasHighlights ? payload.highlights : [];
        if (hlStore && typeof hlStore.importRecords === 'function') {
          jobs.push(Promise.resolve(hlStore.importRecords(incomingHighlights, mode)).catch(function() {}));
        } else {
          jobs.push(new Promise(function(resolve) { save('chatsavor_highlights', incomingHighlights, resolve); }));
        }
      }
      if (hasBaskets) {
        jobs.push(new Promise(function(resolve) {
          if (mode === 'overwrite') {
            save(BASKETS_STORAGE_KEY, payload.baskets, resolve);
            return;
          }
          load(BASKETS_STORAGE_KEY, [], function(existing) {
            var base = Array.isArray(existing) ? existing.slice() : [];
            var seen = {};
            base.forEach(function(b) { if (b && b.id) seen[b.id] = true; });
            payload.baskets.forEach(function(b) {
              if (b && b.id && !seen[b.id]) { seen[b.id] = true; base.push(b); }
            });
            save(BASKETS_STORAGE_KEY, base, resolve);
          });
        }));
      }
      return Promise.all(jobs);
    };
    var importHistory = api2 && typeof api2.importRecords === 'function'
      ? Promise.resolve(api2.importRecords(history, mode))
      : new Promise(function(resolve) {
        load('history', [], function(existing) {
          var base = mode === 'overwrite' ? [] : (existing || []).map(normalizeItem);
          var seen = {};
          base.forEach(function(item) { seen[item.id] = true; });
          var merged = base.concat(history.map(normalizeItem).filter(function(item) {
            if (seen[item.id]) return false;
            seen[item.id] = true;
            return true;
          }));
          save('history', merged, function() { resolve({ imported: merged.length - base.length, mode: mode }); });
        });
      });
    return importHistory.then(function(result) {
      return restore().then(function() { return result; });
    });
  }

  var pruneConfirmTimer = null;
  var pruneArmed = false;

  function resetPruneBtn() {
    pruneArmed = false;
    if (pruneConfirmTimer) { clearTimeout(pruneConfirmTimer); pruneConfirmTimer = null; }
    var btn = $('pruneHistoryBtn');
    if (btn) btn.textContent = '清理旧历史';
  }

  function pruneOldHistory() {
    var days = Number(($('pruneHistoryDays') && $('pruneHistoryDays').value) || 90) || 90;
    var keepStarred = $('pruneKeepStarred') ? $('pruneKeepStarred').checked : true;
    var backupFirst = $('pruneBackupFirst') ? $('pruneBackupFirst').checked : true;
    fetchRecords({}, function(existing) {
      var list = Array.isArray(existing) ? existing.map(normalizeItem) : [];
      var plan = storageMod
        ? storageMod.selectPruneTargets(list, { days: days, keepStarred: keepStarred })
        : (function() {
          var cutoff = Date.now() - days * 86400000;
          var rm = []; var kp = []; var ps = 0;
          list.forEach(function(item) {
            var ts = Number(item.timestamp || item.createdAt || item.updatedAt || 0);
            if (ts && ts < cutoff) {
              if (keepStarred && item.starred) { ps += 1; kp.push(item); }
              else rm.push(item);
            } else kp.push(item);
          });
          var bytes = 0; try { bytes = JSON.stringify(rm).length; } catch (ignored) {}
          return { toRemove: rm, kept: kp, preservedStarred: ps, freedBytes: bytes };
        })();
      var toRemove = plan.toRemove;
      if (!toRemove.length) {
        resetPruneBtn();
        var noMatchMsg = '没有符合条件（' + days + ' 天前' + (keepStarred ? '且未星标' : '') + '）的旧历史记录。';
        message(noMatchMsg);
        if ($('pruneStatusHint')) $('pruneStatusHint').textContent = noMatchMsg;
        return;
      }
      if (!pruneArmed) {
        pruneArmed = true;
        var btn = $('pruneHistoryBtn');
        var previewMsg = '将清理 ' + toRemove.length + ' 条' + days + ' 天前的历史记录' +
          (keepStarred ? '（保留星标记录 ' + (plan.preservedStarred || 0) + ' 条）' : '') +
          (backupFirst ? '，清理前自动导出备份' : '') + '，再点一次确认。';
        if (btn) btn.textContent = '确认清理 (' + toRemove.length + ')';
        message(previewMsg);
        if ($('pruneStatusHint')) $('pruneStatusHint').textContent = previewMsg;
        if (pruneConfirmTimer) clearTimeout(pruneConfirmTimer);
        pruneConfirmTimer = setTimeout(resetPruneBtn, 5000);
        return;
      }
      resetPruneBtn();
      var exportedFile = null;
      if (backupFirst && storageMod && typeof storageMod.exportPrunedArchive === 'function') {
        exportedFile = storageMod.exportPrunedArchive(toRemove, days);
      } else if (backupFirst) {
        try {
          var fn = 'chatsavor-pruned-history-' + new Date().toISOString().slice(0, 10) + '.json';
          var blob = new Blob([JSON.stringify({ type: 'chatsavor-pruned-archive', exportedAt: new Date().toISOString(), olderThanDays: days, count: toRemove.length, history: toRemove }, null, 2)], { type: 'application/json;charset=utf-8' });
          var u = URL.createObjectURL(blob);
          var a = document.createElement('a'); a.href = u; a.download = fn; document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function() { try { URL.revokeObjectURL(u); } catch (ignored) {} }, 800);
          exportedFile = fn;
        } catch (ignored) {}
      }
      var freedKb = Math.round(((plan.freedBytes || 0) / 1024) * 10) / 10;
      var finishPrune = function() {
        selectedIds = {};
        renderHistory('');
        renderStorageQuota();
        var summary = '已清理 ' + toRemove.length + ' 条旧历史（保留星标 ' + (plan.preservedStarred || 0) + ' 条，约释放 ' + freedKb + ' KB' + (exportedFile ? ('，已导出 ' + exportedFile) : '') + '，剩余 ' + plan.kept.length + ' 条）。';
        message(summary);
        if ($('pruneStatusHint')) $('pruneStatusHint').textContent = summary;
      };
      var dbApi = historyApi();
      if (dbApi && typeof dbApi.deleteRecord === 'function') {
        Promise.all(toRemove.map(function(item) {
          return Promise.resolve(dbApi.deleteRecord(item.id)).catch(function() {});
        })).then(function() {
          save('history', plan.kept, finishPrune);
        });
      } else {
        save('history', plan.kept, finishPrune);
      }
    });
  }

  renderBackupStatus();
  var pendingImportMode = 'merge';
  if ($('pruneHistoryBtn')) $('pruneHistoryBtn').addEventListener('click', pruneOldHistory);
  if ($('exportBackup')) $('exportBackup').addEventListener('click', exportBackup);
  if ($('importBackupMerge')) $('importBackupMerge').addEventListener('click', function() { pendingImportMode = 'merge'; $('backupFile').click(); });
  if ($('importBackupOverwrite')) $('importBackupOverwrite').addEventListener('click', function() { pendingImportMode = 'overwrite'; $('backupFile').click(); });
  if ($('backupFile')) $('backupFile').addEventListener('change', function(event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function() {
      var payload;
      try {
        payload = JSON.parse(reader.result);
      } catch (error) {
        message('备份文件不是合法 JSON，已取消导入。');
        return;
      }
      var previewSummary = summarizeBackupPayload(payload, pendingImportMode);
      var hintEl = $('backupStatusHint');
      if (hintEl) hintEl.textContent = previewSummary.replace(/\n+/g, ' ');
      applyBackup(payload, pendingImportMode).then(function(result) {
        loadPrefs();
        selectedIds = {};
        renderHistory('');
        renderHighlights();
        renderBackupStatus();
        message('已导入备份（' + (result && result.mode === 'overwrite' ? '覆盖' : '合并') + '，历史 ' + historyCountText(result) + '）。');
      }).catch(function(error) {
        message('导入失败：' + (error && error.message || error));
      });
    };
    reader.readAsText(file);
    event.target.value = '';
  });

  function historyCountText(result) {
    if (!result) return '0 条';
    if (typeof result.imported === 'number') return '新增 ' + result.imported + ' 条';
    return '已更新';
  }

  $('saveRules').addEventListener('click', function() {
    try {
      var rules = JSON.parse($('customRules').value);
      if (!Array.isArray(rules)) throw new Error('规则必须是 JSON 数组');
      save('customRules', rules, function() { message('自定义规则已保存。'); });
    } catch (error) { message('JSON 解析失败：' + error.message); }
  });
  $('exportRules').addEventListener('click', function() {
    var share = globalThis.ChatSavorRuleShare;
    var text = $('customRules').value;
    var filename = 'chatsavor-custom-rules.json';
    if (share && typeof share.exportRulesJson === 'function') {
      try {
        var parsed = JSON.parse(text || '[]');
        text = share.exportRulesJson(Array.isArray(parsed) ? parsed : []);
        filename = 'chatsavor-custom-rules.chatsavor-rule.json';
      } catch (ignored) {}
    }
    var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
    message('已导出规则包：' + filename);
  });
  $('importRules').addEventListener('click', function() { $('importFile').click(); });
  $('importFile').addEventListener('change', function(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function() {
      var share = globalThis.ChatSavorRuleShare;
      if (share && typeof share.importRulesJson === 'function') {
        var existing = [];
        try { existing = JSON.parse($('customRules').value || '[]'); } catch (ignored) { existing = []; }
        var res = share.importRulesJson(reader.result, Array.isArray(existing) ? existing : []);
        if (!res.ok) {
          message('规则导入失败：无效的 JSON 文件。');
          return;
        }
        $('customRules').value = JSON.stringify(res.rules, null, 2);
        save('customRules', res.rules, function() {
          message('已安全导入规则：新增 ' + res.added + ' 条' + (res.rejected ? ('，已拦截不安全规则 ' + res.rejected + ' 条') : '') + '。');
        });
        return;
      }
      $('customRules').value = reader.result;
      message('已导入，点击“保存规则”生效。');
    };
    reader.readAsText(file);
  });

  // Local vault folder binding (optional; File System Access API).
  var fsVault = globalThis.ChatSavorFsVault;
  function refreshBoundStatus() {
    var el = $('boundFolderStatus');
    if (!el) return;
    if (!fsVault || typeof window.showDirectoryPicker !== 'function') { el.textContent = '当前浏览器不支持'; return; }
    fsVault.getDirectoryHandle().then(function(handle) {
      el.textContent = handle && handle.name ? '已绑定：' + handle.name : '未绑定';
    }).catch(function() { el.textContent = '未绑定'; });
  }
  if ($('bindFolder')) $('bindFolder').addEventListener('click', function() {
    if (!fsVault || typeof window.showDirectoryPicker !== 'function') { message('当前浏览器不支持本地文件夹绑定。'); return; }
    window.showDirectoryPicker({ mode: 'readwrite' }).then(function(handle) {
      return fsVault.saveDirectoryHandle(handle);
    }).then(function() { refreshBoundStatus(); message('本地库文件夹已绑定，后续导出可静默保存。'); })
      .catch(function(error) { message('绑定失败：' + (error && error.message || error)); });
  });
  if ($('unbindFolder')) $('unbindFolder').addEventListener('click', function() {
    if (!fsVault) return;
    fsVault.clearDirectoryHandle().then(function() { refreshBoundStatus(); message('已解除绑定。'); });
  });
  refreshBoundStatus();

  if ($('frontmatterStyle')) $('frontmatterStyle').addEventListener('change', function() { syncCustomTemplateRow(); updateTemplatePreview(); });
  ['filenameTemplate', 'customTags', 'customFrontmatterTemplate'].forEach(function(id) {
    if ($(id)) $(id).addEventListener('input', updateTemplatePreview);
  });
  ['redactSandboxInput', 'redactWords'].forEach(function(id) {
    if ($(id)) $(id).addEventListener('input', updateRedactSandbox);
  });
  if ($('redactMode')) $('redactMode').addEventListener('change', updateRedactSandbox);

  function activateTab(tabId) {
    var target = tabId || 'prefs';
    var tabs = document.querySelectorAll('#optionsNav .nav-tab');
    var panels = document.querySelectorAll('.nav-panel');
    if (!tabs.length || !panels.length) return;
    var matched = false;
    tabs.forEach(function(btn) {
      var active = btn.dataset.tab === target;
      if (active) matched = true;
      btn.classList.toggle('is-active', active);
    });
    if (!matched) { target = 'prefs'; tabs[0].classList.add('is-active'); }
    panels.forEach(function(panel) {
      panel.hidden = panel.dataset.panel !== target;
    });
    if (target === 'kb' && typeof refreshKbStats === 'function') {
      try { refreshKbStats(); } catch (ignored) {}
    }
  }
  document.querySelectorAll('#optionsNav .nav-tab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var id = btn.dataset.tab;
      activateTab(id);
      try { if (history && history.replaceState) history.replaceState(null, '', '#' + id); } catch (ignored) {}
    });
  });
  var initialHash = (typeof location !== 'undefined' && location.hash) ? location.hash.replace(/^#/, '') : '';
  if (initialHash) activateTab(initialHash);
  window.addEventListener('hashchange', function() {
    var h = (typeof location !== 'undefined' && location.hash) ? location.hash.replace(/^#/, '') : '';
    if (h) activateTab(h);
  });

  var profileSeq = 0;
  if ($('addVaultProfile')) $('addVaultProfile').addEventListener('click', function() {
    var api2 = fsVaultApi();
    if (!api2.saveVaultProfile || typeof window.showDirectoryPicker !== 'function') { message('当前浏览器不支持多本地库绑定。'); return; }
    window.showDirectoryPicker({ mode: 'readwrite' }).then(function(handle) {
      profileSeq += 1;
      var id = 'vault_' + Date.now() + '_' + profileSeq;
      var name = handle && handle.name ? handle.name : '本地库 ' + profileSeq;
      return api2.saveVaultProfile(id, name, handle, '').then(function() {
        renderVaultProfiles();
        message('已新增本地库 Profile：' + name);
      });
    }).catch(function(error) { message('新增失败：' + (error && error.message || error)); });
  });

  function openInlinePrompt(title, defaultValue, onConfirm) {
    var existing = document.getElementById('cs-inline-prompt-overlay');
    if (existing) existing.remove();
    var overlay = document.createElement('div');
    overlay.id = 'cs-inline-prompt-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
    var box = document.createElement('div');
    box.style.cssText = 'width:100%;max-width:360px;background:var(--cs-surface,#fff);color:var(--cs-text,#0f172a);border:1px solid var(--cs-border,#e2e8f0);border-radius:12px;padding:16px;box-shadow:0 16px 40px rgba(0,0,0,.22);';
    var heading = document.createElement('div');
    heading.style.cssText = 'font-size:14px;font-weight:600;margin-bottom:10px;';
    heading.textContent = title;
    var input = document.createElement('input');
    input.type = 'text';
    input.value = defaultValue || '';
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--cs-border,#cbd5e1);border-radius:8px;font-size:13px;background:var(--cs-bg,#fff);color:var(--cs-text,#0f172a);margin-bottom:12px;';
    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn secondary';
    cancelBtn.textContent = '取消';
    var okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn';
    okBtn.textContent = '确定';
    function cleanup() { overlay.remove(); }
    function submit() {
      var val = (input.value || '').trim();
      if (!val) { input.focus(); return; }
      cleanup();
      onConfirm(val);
    }
    cancelBtn.addEventListener('click', cleanup);
    okBtn.addEventListener('click', submit);
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); submit(); }
      else if (e.key === 'Escape') { e.preventDefault(); cleanup(); }
    });
    overlay.addEventListener('click', function(e) { if (e.target === overlay) cleanup(); });
    actions.appendChild(cancelBtn);
    actions.appendChild(okBtn);
    box.appendChild(heading);
    box.appendChild(input);
    box.appendChild(actions);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    input.focus();
    input.select();
  }

  if ($('savePreset')) $('savePreset').addEventListener('click', function() {
    var presets = globalThis.ChatSavorPresets;
    if (!presets) { message('预设模块未加载。'); return; }
    var defaultName = '自定义预设 ' + new Date().toISOString().slice(0, 10);
    openInlinePrompt('为当前偏好命名（例如「我的周报模板」）', defaultName, function(name) {
      var current = Object.assign({}, prefs, collectTemplatePrefs());
      var profile = { id: 'custom_' + Date.now(), name: name, description: '自定义导出预设', prefs: presets.presetPatch({ prefs: current }) };
      Promise.resolve(presets.listProfiles()).then(function(list) {
        var custom = (list || []).filter(function(x) { return !x.builtin; });
        custom.push(profile);
        presets.saveCustomProfiles(custom, function() { renderPresets(); message('已保存预设：' + name); });
      });
    });
  });

  function setEcoStatus(text, isError) {
    var el = $('ecoPackStatus');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = isError ? 'var(--cs-danger, #ef4444)' : 'var(--cs-muted)';
  }

  function applyEcoPackObject(pack) {
    if (!pack) return;
    var nextPrefs = Object.assign({}, prefs);
    if (pack.templates) {
      ['filenameTemplate', 'frontmatterStyle', 'customFrontmatterTemplate', 'defaultTags', 'includeQuestion', 'questionStyle', 'cotMode'].forEach(function(k) {
        if (pack.templates[k] != null) nextPrefs[k] = pack.templates[k];
      });
    }
    if (Array.isArray(pack.cardThemes) && pack.cardThemes.length) {
      nextPrefs.customCardTheme = JSON.stringify(pack.cardThemes[0]);
    }
    if (Array.isArray(pack.redactionRules) && pack.redactionRules.length) {
      nextPrefs.redactionPolicyRules = pack.redactionRules;
    }
    prefs = nextPrefs;
    var writes = { prefs: prefs };
    if (Array.isArray(pack.siteRules) && pack.siteRules.length) {
      try {
        chrome.storage.local.get(['customRules'], function(res) {
          var existing = Array.isArray(res && res.customRules) ? res.customRules : [];
          var seen = {};
          existing.forEach(function(r) { if (r && r.hostPattern) seen[r.hostPattern] = true; });
          var merged = existing.slice();
          pack.siteRules.forEach(function(r) {
            if (!seen[r.hostPattern]) {
              seen[r.hostPattern] = true;
              merged.push(r);
            }
          });
          writes.customRules = merged;
          chrome.storage.local.set(writes, function() {
            loadPrefs();
            renderEcoPackRules();
            setEcoStatus('已应用生态包「' + pack.name + '」', false);
            message('已应用生态包：' + pack.name);
          });
        });
        return;
      } catch (ignored) {}
    }
    chrome.storage.local.set(writes, function() {
      loadPrefs();
      renderEcoPackRules();
      setEcoStatus('已应用生态包「' + pack.name + '」', false);
      message('已应用生态包：' + pack.name);
    });
  }

  function renderEcoPackRules() {
    var container = $('ecoPackRulesView');
    if (!container) return;
    container.innerHTML = '';
    var policyRules = Array.isArray(prefs.redactionPolicyRules) ? prefs.redactionPolicyRules : [];
    function appendSection(title, items, onDelete, onShare) {
      var head = document.createElement('div');
      head.style.cssText = 'font-weight:600;color:var(--cs-text);margin:8px 0 4px;';
      head.textContent = title + ' (' + items.length + ')';
      container.appendChild(head);
      if (!items.length) {
        var empty = document.createElement('div');
        empty.style.cssText = 'font-size:12px;color:var(--cs-muted);padding:2px 0 4px;';
        empty.textContent = '暂无规则';
        container.appendChild(empty);
        return;
      }
      items.forEach(function(item, idx) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;justify-content:space-between;padding:4px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;background:var(--cs-surface,#f8fafc);';
        var label = document.createElement('span');
        label.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--cs-text);';
        label.textContent = (item && (item.name || item.hostPattern)) || ('规则 #' + (idx + 1));
        var actionsWrap = document.createElement('div');
        actionsWrap.style.cssText = 'display:flex;gap:4px;flex:none;';
        if (onShare) {
          var shareBtn = document.createElement('button');
          shareBtn.type = 'button';
          shareBtn.className = 'btn secondary';
          shareBtn.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
          shareBtn.textContent = '分享';
          shareBtn.addEventListener('click', function() { onShare(item); });
          actionsWrap.appendChild(shareBtn);
        }
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn secondary';
        del.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
        del.textContent = '删除';
        del.addEventListener('click', function() { onDelete(idx); });
        actionsWrap.appendChild(del);
        row.appendChild(label);
        row.appendChild(actionsWrap);
        container.appendChild(row);
      });
    }
    appendSection('团队脱敏合规规则', policyRules, function(idx) {
      var next = policyRules.slice();
      next.splice(idx, 1);
      prefs.redactionPolicyRules = next;
      save('prefs', prefs, function() {
        renderEcoPackRules();
        setEcoStatus('已移除脱敏合规规则。', false);
      });
    });
    try {
      chrome.storage.local.get(['customRules'], function(res) {
        var rawSiteRules = res && res.customRules;
        var siteRules = [];
        if (Array.isArray(rawSiteRules)) siteRules = rawSiteRules;
        else { try { siteRules = JSON.parse(rawSiteRules || '[]'); } catch (ignored) {} }
        appendSection('自定义站点规则', siteRules, function(idx) {
          var next = siteRules.slice();
          next.splice(idx, 1);
          chrome.storage.local.set({ customRules: JSON.stringify(next) }, function() {
            renderEcoPackRules();
            setEcoStatus('已移除站点规则。', false);
          });
        }, function(item) {
          var ecoApi = globalThis.ChatSavorEcoPack;
          if (!ecoApi || !item) return;
          var built = ecoApi.exportPack({
            name: '站点规则_' + (item.hostPattern || 'custom'),
            description: '导出的单条站点适配规则',
            siteRules: [item]
          });
          if (!built.ok) { setEcoStatus('分享导出失败：' + built.errors.join('；'), true); return; }
          var blob = new Blob([built.json], { type: 'application/json;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = built.filename;
          a.click();
          setTimeout(function() { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 1000);
          setEcoStatus('已导出分享包：' + built.filename, false);
        });
      });
    } catch (ignored) {}
  }

  function initEcoPackAndCompat() {
    var compat = globalThis.ChatSavorBrowserCompat;
    var hintEl = $('compatCapabilityHint');
    if (compat && hintEl) {
      hintEl.textContent = compat.getVaultCapabilityHint();
    }
    renderEcoPackRules();
    var eco = globalThis.ChatSavorEcoPack;
    var sel = $('ecoPackPreset');
    if (eco && sel) {
      sel.innerHTML = '';
      eco.listBuiltinPacks().forEach(function(p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        sel.appendChild(opt);
      });
    }
    if ($('applyEcoPackPreset')) $('applyEcoPackPreset').addEventListener('click', function() {
      if (!eco || !sel) return;
      var pack = eco.getBuiltinPack(sel.value);
      if (pack) applyEcoPackObject(pack);
    });
    if ($('exportEcoPack')) $('exportEcoPack').addEventListener('click', function() {
      if (!eco) return;
      var built = eco.exportPack({
        name: 'ChatSavor 自定义生态包',
        description: '从设置中心导出的离线模板与脱敏策略包',
        templates: collectTemplatePrefs(),
        redactionRules: Array.isArray(prefs.redactionPolicyRules) ? prefs.redactionPolicyRules : []
      });
      if (!built.ok) {
        setEcoStatus('导出失败：' + built.errors.join('；'), true);
        return;
      }
      var blob = new Blob([built.json], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = built.filename;
      a.click();
      setTimeout(function() { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 1000);
      setEcoStatus('已导出 ' + built.filename, false);
    });
    if ($('importEcoPack') && $('ecoPackFile')) {
      $('importEcoPack').addEventListener('click', function() { $('ecoPackFile').click(); });
      $('ecoPackFile').addEventListener('change', function(ev) {
        var file = ev.target && ev.target.files && ev.target.files[0];
        if (!file || !eco) return;
        var reader = new FileReader();
        reader.onload = function() {
          var check = eco.validatePack(String(reader.result || ''));
          if (!check.ok) {
            setEcoStatus('校验失败：' + check.errors.join('；'), true);
            return;
          }
          applyEcoPackObject(check.pack);
        };
        reader.readAsText(file, 'utf-8');
        ev.target.value = '';
      });
    }
  }

  function initLocalAiAndGraph() {
    var aiApi = globalThis.ChatSavorLocalAI;
    var BYOK_PRESETS = {
      openai: { baseUrl: 'https://api.openai.com', model: 'gpt-4o-mini' },
      deepseek: { baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
      qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode', model: 'qwen-plus' },
      siliconflow: { baseUrl: 'https://api.siliconflow.cn', model: 'Qwen/Qwen2.5-7B-Instruct' }
    };
    var cfg = prefs.localAi || (aiApi ? aiApi.DEFAULT_CONFIG : { enabled: false, provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', model: 'qwen2.5:7b', apiKey: '' });
    var localProfile = cfg.local && typeof cfg.local === 'object'
      ? Object.assign({}, cfg.local)
      : {
        provider: cfg.provider && cfg.provider !== 'byok' ? cfg.provider : 'ollama',
        baseUrl: cfg.provider && cfg.provider !== 'byok' ? (cfg.baseUrl || 'http://127.0.0.1:11434') : 'http://127.0.0.1:11434',
        model: cfg.provider && cfg.provider !== 'byok' ? (cfg.model || 'qwen2.5:7b') : 'qwen2.5:7b'
      };
    var byokProfile = cfg.byok && typeof cfg.byok === 'object'
      ? Object.assign({}, cfg.byok)
      : {
        baseUrl: cfg.provider === 'byok' ? (cfg.baseUrl || 'https://api.openai.com') : 'https://api.openai.com',
        model: cfg.provider === 'byok' ? (cfg.model || 'gpt-4o-mini') : 'gpt-4o-mini',
        apiKey: cfg.apiKey || ''
      };
    var activeAiMode = (cfg.activeMode === 'byok' || cfg.provider === 'byok') ? 'byok' : 'local';

    if ($('localAiEnabled')) $('localAiEnabled').checked = cfg.enabled === true;
    if ($('localAiProvider')) $('localAiProvider').value = localProfile.provider || 'ollama';
    if ($('localAiBaseUrl')) $('localAiBaseUrl').value = localProfile.baseUrl || 'http://127.0.0.1:11434';
    if ($('localAiModel')) $('localAiModel').value = localProfile.model || 'qwen2.5:7b';
    if ($('byokBaseUrl')) $('byokBaseUrl').value = byokProfile.baseUrl || 'https://api.openai.com';
    if ($('byokModel')) $('byokModel').value = byokProfile.model || 'gpt-4o-mini';
    if ($('localAiApiKey')) $('localAiApiKey').value = byokProfile.apiKey || '';

    function syncAiModeUi() {
      var isByok = activeAiMode === 'byok';
      if ($('aiPanelLocal')) $('aiPanelLocal').hidden = isByok;
      if ($('aiPanelByok')) $('aiPanelByok').hidden = !isByok;
      if ($('aiModeTabLocal')) {
        $('aiModeTabLocal').style.background = isByok ? '' : 'var(--cs-accent, #4f46e5)';
        $('aiModeTabLocal').style.color = isByok ? '' : '#fff';
      }
      if ($('aiModeTabByok')) {
        $('aiModeTabByok').style.background = isByok ? 'var(--cs-accent, #4f46e5)' : '';
        $('aiModeTabByok').style.color = isByok ? '#fff' : '';
      }
      if ($('aiActiveModeBadge')) {
        $('aiActiveModeBadge').textContent = isByok ? '当前模式：云端 API Key（BYOK）' : '当前模式：本机离线 AI';
      }
    }
    syncAiModeUi();

    if ($('aiModeTabLocal')) $('aiModeTabLocal').addEventListener('click', function() { activeAiMode = 'local'; syncAiModeUi(); });
    if ($('aiModeTabByok')) $('aiModeTabByok').addEventListener('click', function() { activeAiMode = 'byok'; syncAiModeUi(); });
    if ($('localAiProvider')) {
      $('localAiProvider').addEventListener('change', function() {
        var pv = $('localAiProvider').value;
        if (pv === 'openai-compat' && $('localAiBaseUrl') && /11434/.test($('localAiBaseUrl').value)) {
          $('localAiBaseUrl').value = 'http://127.0.0.1:1234';
        } else if (pv === 'ollama' && $('localAiBaseUrl') && /1234/.test($('localAiBaseUrl').value)) {
          $('localAiBaseUrl').value = 'http://127.0.0.1:11434';
        }
        if ($('localAiBaseUrl')) $('localAiBaseUrl').disabled = (pv === 'prompt-api');
        if ($('localAiModel')) $('localAiModel').disabled = (pv === 'prompt-api');
      });
    }
    document.querySelectorAll('.ai-byok-preset').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var preset = BYOK_PRESETS[btn.getAttribute('data-preset')];
        if (!preset) return;
        if ($('byokBaseUrl')) $('byokBaseUrl').value = preset.baseUrl;
        if ($('byokModel')) $('byokModel').value = preset.model;
        setAiStatus('已填充 ' + btn.textContent + ' 预设，请输入 API Key 后保存。', false);
      });
    });
    if ($('toggleByokKeyVis') && $('localAiApiKey')) {
      $('toggleByokKeyVis').addEventListener('click', function() {
        var inp = $('localAiApiKey');
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        $('toggleByokKeyVis').textContent = show ? '隐藏' : '显示';
      });
    }

    function readAiForm() {
      var curLocal = {
        provider: ($('localAiProvider') && $('localAiProvider').value) || 'ollama',
        baseUrl: ($('localAiBaseUrl') && $('localAiBaseUrl').value || '').trim() || 'http://127.0.0.1:11434',
        model: ($('localAiModel') && $('localAiModel').value || '').trim() || 'qwen2.5:7b'
      };
      var curByok = {
        baseUrl: ($('byokBaseUrl') && $('byokBaseUrl').value || '').trim() || 'https://api.openai.com',
        model: ($('byokModel') && $('byokModel').value || '').trim() || 'gpt-4o-mini',
        apiKey: ($('localAiApiKey') && $('localAiApiKey').value || '').trim()
      };
      var isByok = activeAiMode === 'byok';
      return {
        enabled: Boolean($('localAiEnabled') && $('localAiEnabled').checked),
        activeMode: activeAiMode,
        provider: isByok ? 'byok' : curLocal.provider,
        baseUrl: isByok ? curByok.baseUrl : curLocal.baseUrl,
        model: isByok ? curByok.model : curLocal.model,
        apiKey: isByok ? curByok.apiKey : '',
        local: curLocal,
        byok: curByok
      };
    }
    function setAiStatus(text, isErr) {
      var el = $('localAiStatus');
      if (!el) return;
      el.textContent = text || '';
      el.style.color = isErr ? 'var(--cs-danger, #ef4444)' : 'var(--cs-muted)';
    }

    if ($('saveLocalAi')) $('saveLocalAi').addEventListener('click', function() {
      var next = readAiForm();
      var isLoopbackOk = ecoAiMod && typeof ecoAiMod.isSafeLoopbackUrl === 'function'
        ? ecoAiMod.isSafeLoopbackUrl(next.baseUrl)
        : (aiApi ? aiApi.isAllowedEndpoint(next.baseUrl) : true);
      if (next.activeMode === 'byok') {
        if (!aiApi || !aiApi.isAllowedByokEndpoint(next.byok.baseUrl)) {
          setAiStatus('BYOK 安全限制：云端端点必须使用 HTTPS（本机回环可用 HTTP）。', true);
          return;
        }
        if (next.enabled && !next.byok.apiKey) {
          setAiStatus('启用 BYOK 模式请填写 API Key。', true);
          return;
        }
      } else if (next.local.provider !== 'prompt-api' && !isLoopbackOk) {
        setAiStatus('安全限制：本机模式仅允许回环地址（127.0.0.1 / localhost / [::1]）。', true);
        return;
      }
      prefs.localAi = next;
      save('prefs', prefs, function() {
        var modeLabel = next.activeMode === 'byok' ? '云端 BYOK API' : '本机离线 AI';
        setAiStatus(next.enabled ? ('已保存并启用「' + modeLabel + '」配置（两套配置独立保存）。') : '已保存两套配置（当前保持关闭，零网络请求）。', false);
      });
    });

    if ($('testLocalAi')) $('testLocalAi').addEventListener('click', function() {
      if (!aiApi) { setAiStatus('AI 模块未加载。', true); return; }
      var next = readAiForm();
      setAiStatus(next.activeMode === 'byok' ? '正在测试云端 BYOK 端点…' : '正在测试本机连接…', false);
      aiApi.testConnection(next).then(function(res) {
        if (res && res.ok) {
          setAiStatus('连接成功！检测到 ' + (res.models ? res.models.length : 0) + ' 个模型。', false);
        } else {
          setAiStatus('未连通（已安全降级）：' + ((res && res.error) || '请确认服务已启动或 Key 正确'), true);
        }
      });
    });

    function openRecordPreview(item) {
      if (!item) return;
      var html = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' +
        String(item.title || '预览').replace(/[<>&"]/g, '') +
        '</title><style>body{font-family:system-ui,-apple-system,sans-serif;max-width:820px;margin:28px auto;padding:0 20px;line-height:1.7;color:#1e293b}pre{white-space:pre-wrap;word-break:break-word;background:#f1f5f9;padding:12px;border-radius:8px}</style></head><body><h1>' +
        String(item.title || '未命名笔记').replace(/[<>&"]/g, '') + '</h1><pre>' +
        String(item.markdown || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre></body></html>';
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var win = window.open(url, '_blank');
      if (!win) message('浏览器拦截了二次预览窗口，请允许弹出式窗口后重试。');
      setTimeout(function() { URL.revokeObjectURL(url); }, 60000);
    }

    function addTagToRecord(rec, newTag) {
      var clean = String(newTag || '').trim();
      if (!rec || !clean) return Promise.resolve();
      var tags = Array.isArray(rec.tags) ? rec.tags.slice() : [];
      if (tags.indexOf(clean) === -1) tags.push(clean);
      return new Promise(function(resolve) {
        persistRecords(function(api2) { return api2.updateRecord(rec.id, { tags: tags }); }, function() {
          renderHistory();
          resolve();
        });
      });
    }

    function renderSrsForecastChart(cards, streak) {
      var box = $('srsForecastBox');
      var srsApi = globalThis.ChatSavorSrsReview;
      if (!box || !srsApi || typeof srsApi.getForecast !== 'function') return;
      var buckets = srsApi.getForecast(cards || [], 7, Date.now());
      var maxCount = Math.max(1, buckets.reduce(function(m, b) { return Math.max(m, b.count); }, 0));
      var w = 360; var h = 76; var barW = 36; var gap = 14;
      var svgParts = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="未来7天SRS到期复习量">'
      ];
      buckets.forEach(function(b, i) {
        var barH = Math.max(2, Math.round((b.count / maxCount) * 40));
        var x = 10 + i * (barW + gap);
        var y = 48 - barH;
        var fill = i === 0 ? '#4f46e5' : '#94a3b8';
        svgParts.push('<rect x="' + x + '" y="' + y + '" width="' + barW + '" height="' + barH + '" rx="3" fill="' + fill + '"/>');
        svgParts.push('<text x="' + (x + barW / 2) + '" y="' + (y - 3) + '" text-anchor="middle" font-size="9" fill="#64748b">' + b.count + '</text>');
        svgParts.push('<text x="' + (x + barW / 2) + '" y="64" text-anchor="middle" font-size="9" fill="#64748b">' + b.label + '</text>');
      });
      svgParts.push('</svg>');
      box.innerHTML = '<div style="margin-bottom:4px;">未来 7 天 SRS 到期复习量' + (streak ? (' · 连续复习 <strong>' + streak + '</strong> 天') : '') + '</div>' + svgParts.join('');
    }

    if (globalThis.ChatSavorOptionsGraph && typeof globalThis.ChatSavorOptionsGraph.mount === 'function') {
      globalThis.ChatSavorOptionsGraph.mount({
        $: $,
        fetchRecords: fetchRecords,
        message: message,
        openPreview: openRecordPreview,
        onAddTag: addTagToRecord,
        onInsertLink: function(rec, targetTitle) {
          if (!rec || !targetTitle) return Promise.resolve();
          var linkToken = '[[' + targetTitle + ']]';
          var curMd = String(rec.markdown || '');
          if (curMd.indexOf(linkToken) !== -1) return Promise.resolve();
          var nextMd = curMd.trim() + '\n\n相关：' + linkToken;
          return new Promise(function(resolve) {
            persistRecords(function(api2) { return api2.updateRecord(rec.id, { markdown: nextMd }); }, function() {
              rec.markdown = nextMd;
              renderHistory();
              resolve();
            });
          });
        },
        onFilterByQuery: function(q) {
          if ($('historySearch')) $('historySearch').value = q;
          renderHistory(q);
          message('已按「' + q + '」筛选历史记录。');
        }
      });
    }

    if (globalThis.ChatSavorOptionsRag && typeof globalThis.ChatSavorOptionsRag.mount === 'function') {
      globalThis.ChatSavorOptionsRag.mount({
        $: $,
        fetchRecords: fetchRecords,
        loadHighlights: function() {
          var hs = highlightStoreApi();
          return hs && typeof hs.listAll === 'function' ? Promise.resolve(hs.listAll()).catch(function() { return []; }) : Promise.resolve([]);
        },
        getLocalAiConfig: function() { return prefs && prefs.localAi ? prefs.localAi : { enabled: false }; },
        onSaveNote: function(note) {
          var api2 = historyApi();
          if (api2 && typeof api2.addRecord === 'function') {
            return Promise.resolve(api2.addRecord(note)).then(function() { renderHistory(); });
          }
          return Promise.resolve();
        },
        onAddToBasket: function(item) {
          var bs = globalThis.ChatSavorBasketStore;
          if (bs && typeof bs.addItem === 'function') return bs.addItem(item);
          return Promise.resolve();
        },
        message: message
      });
    }

    if (globalThis.ChatSavorOptionsAutoRules && typeof globalThis.ChatSavorOptionsAutoRules.mountPresets === 'function') {
      globalThis.ChatSavorOptionsAutoRules.mountPresets({
        $: $,
        getRules: function() { return Array.isArray(prefs.autoRules) ? prefs.autoRules : []; },
        setRules: function(next, done) {
          prefs.autoRules = next;
          save('prefs', prefs, function() {
            if (typeof renderAutoRulesList === 'function') renderAutoRulesList();
            if (typeof done === 'function') done();
          });
        },
        message: message
      });
    }

    if (globalThis.ChatSavorOptionsKbHealth && typeof globalThis.ChatSavorOptionsKbHealth.mount === 'function') {
      globalThis.ChatSavorOptionsKbHealth.mount({
        $: $,
        load: load,
        fetchRecords: fetchRecords,
        message: message,
        applyTagPatches: function(patches) {
          return new Promise(function(resolve) {
            persistRecords(function(api2) {
              var p = Promise.resolve();
              (patches || []).forEach(function(pt) {
                p = p.then(function() { return api2.updateRecord(pt.id, { tags: pt.tags }); });
              });
              return p;
            }, function() {
              renderHistory();
              resolve();
            });
          });
        },
        onCreatePlaceholder: function(targetTitle) {
          var api2 = historyApi();
          if (api2 && typeof api2.addRecord === 'function') {
            return Promise.resolve(api2.addRecord({
              title: targetTitle,
              platform: 'LocalNote',
              tags: ['placeholder'],
              markdown: '# ' + targetTitle + '\n\n> 由断链体检自动创建的占位笔记，待补充正文。'
            })).then(function() { renderHistory(); });
          }
          return Promise.resolve();
        }
      });
    }

    if (globalThis.ChatSavorOptionsPrompts && typeof globalThis.ChatSavorOptionsPrompts.mount === 'function') {
      globalThis.ChatSavorOptionsPrompts.mount({
        $: $,
        load: load,
        save: save,
        message: message
      });
    }

    if (globalThis.ChatSavorOptionsCollections && typeof globalThis.ChatSavorOptionsCollections.mount === 'function') {
      globalThis.ChatSavorOptionsCollections.mount({
        $: $,
        load: load,
        save: save,
        fetchRecords: fetchRecords,
        downloadBlob: downloadBlob,
        message: message,
        openPreview: openRecordPreview
      });
    }

    if (globalThis.ChatSavorOptionsBackup && typeof globalThis.ChatSavorOptionsBackup.mountOnboarding === 'function') {
      globalThis.ChatSavorOptionsBackup.mountOnboarding({
        $: $,
        load: load,
        save: save,
        message: message,
        applyPresetById: function(presetId) {
          var presets = globalThis.ChatSavorPresets;
          if (!presets || typeof presets.getAll !== 'function') return;
          var found = (presets.getAll([]) || []).find(function(p) { return p && p.id === presetId; });
          if (!found || !found.patch) return;
          Object.keys(found.patch).forEach(function(k) { prefs[k] = found.patch[k]; });
          save('prefs', prefs, function() {
            message('已应用「' + found.name + '」预设并保存。');
          });
        }
      });
    }

    function renderAutoRulesList() {
      var listEl = $('autoRulesList');
      if (!listEl) return;
      listEl.innerHTML = '';
      var rules = Array.isArray(prefs.autoRules) ? prefs.autoRules : [];
      if (!rules.length) {
        listEl.textContent = '暂无自动化规则（可点击上方载入默认关闭的示例规则）。';
        return;
      }
      rules.forEach(function(rule, idx) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;';
        var label = document.createElement('label');
        label.style.cssText = 'display:inline-flex;align-items:center;gap:6px;color:var(--cs-text);';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = rule && rule.enabled === true;
        cb.addEventListener('change', function() {
          prefs.autoRules[idx].enabled = cb.checked;
          save('prefs', prefs);
        });
        var span = document.createElement('span');
        span.textContent = (rule && rule.name) || ('规则 #' + (idx + 1));
        label.appendChild(cb);
        label.appendChild(span);
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn secondary';
        del.style.cssText = 'padding:2px 8px;font-size:11px;';
        del.textContent = '删除';
        del.addEventListener('click', function() {
          prefs.autoRules.splice(idx, 1);
          save('prefs', prefs, renderAutoRulesList);
        });
        row.appendChild(label);
        row.appendChild(del);
        listEl.appendChild(row);
      });
    }
    renderAutoRulesList();
    if ($('addAutoRuleBtn')) $('addAutoRuleBtn').addEventListener('click', function() {
      var ruleApi = globalThis.ChatSavorAutoRules;
      var statusEl = $('autoRulesStatus');
      if (!ruleApi) return;
      var name = ($('autoRuleName') && $('autoRuleName').value || '').trim();
      var splitList = function(id) {
        return ($(id) && $(id).value || '').split(/[,，]/).map(function(s) { return s.trim(); }).filter(Boolean);
      };
      var candidate = {
        id: 'rule_' + Date.now(),
        name: name,
        enabled: true,
        priority: 10,
        when: {
          platform: splitList('autoRulePlatform'),
          keywords: splitList('autoRuleKeywords'),
          hasCode: Boolean($('autoRuleHasCode') && $('autoRuleHasCode').checked) ? true : null,
          hasMath: Boolean($('autoRuleHasMath') && $('autoRuleHasMath').checked) ? true : null
        },
        then: {
          subDir: ($('autoRuleSubDir') && $('autoRuleSubDir').value || '').trim(),
          addTags: splitList('autoRuleAddTags'),
          forceRedaction: Boolean($('autoRuleForceRedact') && $('autoRuleForceRedact').checked)
        }
      };
      var validated = ruleApi.validateRule(candidate);
      if (!validated.ok) {
        if (statusEl) statusEl.textContent = '规则校验失败：' + validated.error;
        return;
      }
      prefs.autoRules = Array.isArray(prefs.autoRules) ? prefs.autoRules : [];
      prefs.autoRules.push(validated.rule);
      save('prefs', prefs, function() {
        ['autoRuleName', 'autoRulePlatform', 'autoRuleKeywords', 'autoRuleSubDir', 'autoRuleAddTags'].forEach(function(id) {
          if ($(id)) $(id).value = '';
        });
        ['autoRuleHasCode', 'autoRuleHasMath', 'autoRuleForceRedact'].forEach(function(id) {
          if ($(id)) $(id).checked = false;
        });
        renderAutoRulesList();
        if (statusEl) statusEl.textContent = '已新增规则：' + validated.rule.name;
      });
    });

    if ($('loadExampleAutoRules')) $('loadExampleAutoRules').addEventListener('click', function() {
      var api = globalThis.ChatSavorAutoRules;
      if (!api) return;
      var existing = Array.isArray(prefs.autoRules) ? prefs.autoRules : [];
      var seen = {};
      existing.forEach(function(r) { if (r && r.id) seen[r.id] = true; });
      api.listExampleRules().forEach(function(r) { if (!seen[r.id]) existing.push(r); });
      prefs.autoRules = existing;
      save('prefs', prefs, function() {
        renderAutoRulesList();
        if ($('autoRulesStatus')) $('autoRulesStatus').textContent = '已载入示例规则（默认关闭，勾选后生效）。';
      });
    });
    if ($('simulateAutoRules')) $('simulateAutoRules').addEventListener('click', function() {
      var api = globalThis.ChatSavorAutoRules;
      var db = globalThis.ChatSavorHistoryDB;
      if (!api) return;
      var loader = db && typeof db.listAll === 'function' ? db.listAll() : Promise.resolve([]);
      Promise.resolve(loader).then(function(records) {
        var res = api.simulateRules(records || [], Array.isArray(prefs.autoRules) ? prefs.autoRules : []);
        if ($('autoRulesStatus')) $('autoRulesStatus').textContent = '试跑完成：共检查 ' + res.totalRecords + ' 条历史，命中 ' + res.hitCount + ' 条。';
      });
    });

    if ($('quickHotkeyAction')) $('quickHotkeyAction').value = prefs.quickHotkeyAction || 'preview';
    if ($('saveQuickHotkey')) $('saveQuickHotkey').addEventListener('click', function() {
      prefs.quickHotkeyAction = ($('quickHotkeyAction') && $('quickHotkeyAction').value) || 'preview';
      save('prefs', prefs, function() {
        if ($('autoRulesStatus')) $('autoRulesStatus').textContent = '已保存 Alt+Shift+S 快捷动作：' + prefs.quickHotkeyAction;
      });
    });

    var editingWorkflowId = null;
    function renderCustomWorkflowsList() {
      var listEl = $('customWorkflowList');
      if (!listEl) return;
      listEl.textContent = '';
      var flows = Array.isArray(prefs.customWorkflows) ? prefs.customWorkflows : [];
      if (!flows.length) {
        listEl.textContent = '暂无自定义工作流（内置 4 套旗舰流已默认可用）。';
        return;
      }
      flows.forEach(function(wf, idx) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--cs-border);border-radius:8px;margin-bottom:6px;background:var(--cs-bg);';
        var label = document.createElement('span');
        label.style.cssText = 'flex:1;color:var(--cs-text);';
        label.textContent = '★ ' + wf.name + '（' + (wf.description || (wf.steps || []).length + ' 步') + '）';
        var editBtn = document.createElement('button');
        editBtn.type = 'button'; editBtn.className = 'btn secondary wf-btn-edit';
        editBtn.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
        editBtn.textContent = '编辑';
        editBtn.addEventListener('click', function() {
          editingWorkflowId = wf.id;
          if ($('wfName')) $('wfName').value = wf.name || '';
          var stepTypes = {};
          var prefPatch = {};
          var target = 'obsidian';
          (Array.isArray(wf.steps) ? wf.steps : []).forEach(function(s) {
            if (!s) return;
            stepTypes[s.type] = true;
            if (s.type === 'prefs' && s.patch) Object.assign(prefPatch, s.patch);
            if (s.type === 'output' && s.target) target = s.target;
          });
          if ($('wfTarget')) $('wfTarget').value = target;
          if ($('wfFormat')) $('wfFormat').value = wf.format || '';
          if ($('wfStepRedact')) $('wfStepRedact').checked = !!stepTypes.redact;
          if ($('wfStepClean')) $('wfStepClean').checked = !!stepTypes['clean-copy'];
          if ($('wfStepPreflight')) $('wfStepPreflight').checked = !!stepTypes['preflight-math'];
          if ($('wfStepIncludeQ')) $('wfStepIncludeQ').checked = !!prefPatch.includeQuestion;
          if ($('wfStepFrontmatter')) $('wfStepFrontmatter').checked = !!prefPatch.frontmatter;
          if ($('addCustomWorkflowBtn')) $('addCustomWorkflowBtn').textContent = '保存修改';
          if ($('cancelCustomWorkflowBtn')) $('cancelCustomWorkflowBtn').hidden = false;
          if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '正在编辑「' + wf.name + '」，修改后点击「保存修改」。';
        });
        var dupBtn = document.createElement('button');
        dupBtn.type = 'button'; dupBtn.className = 'btn secondary wf-btn-dup';
        dupBtn.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
        dupBtn.textContent = '复制';
        dupBtn.addEventListener('click', function() {
          var next = flows.slice();
          var clone = Object.assign({}, wf, {
            id: 'custom-' + Date.now().toString(36) + '-' + idx,
            name: (String(wf.name || '工作流').slice(0, 34)) + ' (副本)',
            steps: Array.isArray(wf.steps) ? wf.steps.slice() : []
          });
          next.splice(idx + 1, 0, clone);
          prefs.customWorkflows = next;
          save('prefs', prefs, function() {
            renderCustomWorkflowsList();
            if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '已复制工作流「' + clone.name + '」。';
          });
        });
        var upBtn = document.createElement('button');
        upBtn.type = 'button'; upBtn.className = 'btn secondary wf-btn-up';
        upBtn.style.cssText = 'padding:2px 6px;font-size:11px;flex:none;';
        upBtn.textContent = '↑';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', function() {
          if (idx === 0) return;
          var wfMod = globalThis.ChatSavorOptionsWorkflows;
          var next = wfMod && typeof wfMod.moveWorkflow === 'function' ? wfMod.moveWorkflow(flows, idx, -1) : flows.slice();
          if (!wfMod) { var tmp = next[idx - 1]; next[idx - 1] = next[idx]; next[idx] = tmp; }
          prefs.customWorkflows = next;
          save('prefs', prefs, renderCustomWorkflowsList);
        });
        var downBtn = document.createElement('button');
        downBtn.type = 'button'; downBtn.className = 'btn secondary wf-btn-down';
        downBtn.style.cssText = 'padding:2px 6px;font-size:11px;flex:none;';
        downBtn.textContent = '↓';
        downBtn.disabled = idx === flows.length - 1;
        downBtn.addEventListener('click', function() {
          if (idx >= flows.length - 1) return;
          var wfMod = globalThis.ChatSavorOptionsWorkflows;
          var next = wfMod && typeof wfMod.moveWorkflow === 'function' ? wfMod.moveWorkflow(flows, idx, 1) : flows.slice();
          if (!wfMod) { var tmp = next[idx + 1]; next[idx + 1] = next[idx]; next[idx] = tmp; }
          prefs.customWorkflows = next;
          save('prefs', prefs, renderCustomWorkflowsList);
        });
        var delBtn = document.createElement('button');
        delBtn.type = 'button'; delBtn.className = 'btn secondary';
        delBtn.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', function() {
          var next = flows.slice();
          next.splice(idx, 1);
          prefs.customWorkflows = next;
          save('prefs', prefs, function() {
            renderCustomWorkflowsList();
            if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '已删除自定义工作流。';
          });
        });
        row.appendChild(label);
        row.appendChild(editBtn);
        row.appendChild(dupBtn);
        row.appendChild(upBtn);
        row.appendChild(downBtn);
        row.appendChild(delBtn);
        listEl.appendChild(row);
      });
    }
    renderCustomWorkflowsList();
    if ($('cancelCustomWorkflowBtn')) $('cancelCustomWorkflowBtn').addEventListener('click', function() {
      editingWorkflowId = null;
      if ($('wfName')) $('wfName').value = '';
      if ($('wfFormat')) $('wfFormat').value = '';
      if ($('addCustomWorkflowBtn')) $('addCustomWorkflowBtn').textContent = '新增工作流';
      $('cancelCustomWorkflowBtn').hidden = true;
      if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '已取消编辑。';
    });
    if ($('exportWorkflowsBtn')) $('exportWorkflowsBtn').addEventListener('click', function() {
      var flows = Array.isArray(prefs.customWorkflows) ? prefs.customWorkflows : [];
      var payload = { type: 'chatsavor-workflows', exportedAt: new Date().toISOString(), workflows: flows };
      var fn = 'chatsavor-workflows-' + new Date().toISOString().slice(0, 10) + '.json';
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }), fn);
      if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '已导出 ' + flows.length + ' 个自定义工作流到 ' + fn + '。';
    });
    if ($('importWorkflowsBtn') && $('importWorkflowsFile')) {
      $('importWorkflowsBtn').addEventListener('click', function() { $('importWorkflowsFile').click(); });
      $('importWorkflowsFile').addEventListener('change', function(ev) {
        var file = ev.target.files && ev.target.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function() {
          try {
            var parsed = JSON.parse(reader.result);
            var wfApi = globalThis.ChatSavorWorkflow;
            var wfMod = globalThis.ChatSavorOptionsWorkflows;
            var merged = wfMod && typeof wfMod.mergeIncomingWorkflows === 'function'
              ? wfMod.mergeIncomingWorkflows(prefs.customWorkflows, parsed, wfApi && wfApi.normalizeWorkflow)
              : { workflows: Array.isArray(prefs.customWorkflows) ? prefs.customWorkflows.slice() : [], added: 0 };
            prefs.customWorkflows = merged.workflows;
            save('prefs', prefs, function() {
              renderCustomWorkflowsList();
              if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '已导入 ' + merged.added + ' 个自定义工作流（跳过重复或无效条目）。';
            });
          } catch (err) {
            if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '导入失败：文件不是合法 JSON。';
          }
        };
        reader.readAsText(file);
        ev.target.value = '';
      });
    }
    if ($('addCustomWorkflowBtn')) $('addCustomWorkflowBtn').addEventListener('click', function() {
      var name = ($('wfName') && $('wfName').value || '').trim();
      if (!name) {
        if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = '请先输入工作流名称。';
        return;
      }
      var target = ($('wfTarget') && $('wfTarget').value) || 'obsidian';
      var format = ($('wfFormat') && $('wfFormat').value) || '';
      var steps = [];
      if ($('wfStepRedact') && $('wfStepRedact').checked) steps.push({ type: 'redact' });
      if ($('wfStepClean') && $('wfStepClean').checked) steps.push({ type: 'clean-copy' });
      if ($('wfStepPreflight') && $('wfStepPreflight').checked) steps.push({ type: 'preflight-math' });
      steps.push({
        type: 'prefs',
        patch: {
          includeQuestion: !!($('wfStepIncludeQ') && $('wfStepIncludeQ').checked),
          frontmatter: !!($('wfStepFrontmatter') && $('wfStepFrontmatter').checked)
        }
      });
      steps.push({ type: 'output', target: target });
      var list = Array.isArray(prefs.customWorkflows) ? prefs.customWorkflows.slice() : [];
      var targetId = editingWorkflowId || ('custom-' + Date.now().toString(36));
      var entry = {
        id: targetId,
        name: name.slice(0, 40),
        description: steps.length + ' 步 → ' + target + (format ? (' (.' + format + ')') : ''),
        steps: steps
      };
      if (format) entry.format = format;
      var existIdx = list.findIndex(function(w) { return w && w.id === targetId; });
      if (existIdx >= 0) list[existIdx] = entry;
      else list.push(entry);
      var wasEditing = !!editingWorkflowId;
      editingWorkflowId = null;
      prefs.customWorkflows = list;
      save('prefs', prefs, function() {
        if ($('wfName')) $('wfName').value = '';
        if ($('wfFormat')) $('wfFormat').value = '';
        if ($('addCustomWorkflowBtn')) $('addCustomWorkflowBtn').textContent = '新增工作流';
        if ($('cancelCustomWorkflowBtn')) $('cancelCustomWorkflowBtn').hidden = true;
        renderCustomWorkflowsList();
        if ($('customWorkflowStatus')) $('customWorkflowStatus').textContent = (wasEditing ? '已更新' : '已保存') + '自定义工作流「' + name + '」。';
      });
    });

    function loadBasketItemsForSearch() {
      return new Promise(function(resolve) {
        try {
          if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
            chrome.storage.local.get([BASKETS_STORAGE_KEY, 'chatsavor_baskets'], function(res) {
              var raw = (res && (res[BASKETS_STORAGE_KEY] || res.chatsavor_baskets)) || [];
              var wfMod = globalThis.ChatSavorOptionsWorkflows;
              if (wfMod && typeof wfMod.flattenBasketItems === 'function') {
                resolve(wfMod.flattenBasketItems(raw));
              } else {
                resolve([]);
              }
            });
            return;
          }
        } catch (ignored) {}
        resolve([]);
      });
    }
    var lastUnifiedResult = null;
    var unifiedActiveType = '';
    function appendSafeMarked(container, text, query) {
      var raw = String(text == null ? '' : text);
      var q = String(query || '').trim().split(/\s+/)[0] || '';
      if (!q) { container.textContent = raw; return; }
      var lr = raw.toLowerCase(); var lq = q.toLowerCase();
      var cursor = 0; var idx = lr.indexOf(lq, cursor);
      container.textContent = '';
      while (idx !== -1) {
        if (idx > cursor) container.appendChild(document.createTextNode(raw.slice(cursor, idx)));
        var mk = document.createElement('mark');
        mk.className = 'kb-search-hit';
        mk.textContent = raw.slice(idx, idx + q.length);
        container.appendChild(mk);
        cursor = idx + q.length;
        idx = lr.indexOf(lq, cursor);
      }
      if (cursor < raw.length) container.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    function renderOptionsUnifiedView(out, q) {
      var resBox = $('kbUnifiedResults');
      var statBox = $('kbUnifiedStats');
      var chipsBox = $('kbUnifiedChips');
      if (!resBox) return;
      if ($('kbUnifiedClear')) $('kbUnifiedClear').hidden = !(q || unifiedActiveType);
      if (chipsBox) {
        chipsBox.textContent = '';
        if (out && out.total > 0) {
          [
            ['全部 (' + out.total + ')', ''],
            ['历史 (' + out.counts.history + ')', 'history'],
            ['高亮 (' + out.counts.highlight + ')', 'highlight'],
            ['知识篮 (' + out.counts.basket + ')', 'basket']
          ].forEach(function(pair) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn secondary kb-unified-chip' + (unifiedActiveType === pair[1] ? ' is-active' : '');
            btn.style.cssText = 'padding:2px 8px;font-size:11px;';
            btn.textContent = pair[0];
            btn.setAttribute('data-unified-type', pair[1]);
            btn.addEventListener('click', function() {
              unifiedActiveType = (unifiedActiveType === pair[1] && pair[1]) ? '' : pair[1];
              renderOptionsUnifiedView(lastUnifiedResult, q);
            });
            chipsBox.appendChild(btn);
          });
        }
      }
      if (statBox) {
        statBox.textContent = out ? ('命中 ' + out.total + ' 项（历史 ' + out.counts.history + ' · 高亮 ' + out.counts.highlight + ' · 知识篮 ' + out.counts.basket + '）') : '';
      }
      resBox.textContent = '';
      if (!q) return;
      var visible = (out && Array.isArray(out.items) ? out.items : []).filter(function(h) {
        return !unifiedActiveType || h.type === unifiedActiveType;
      });
      if (!visible.length) {
        resBox.textContent = '没有匹配「' + q + '」的历史、高亮或知识篮条目。';
        return;
      }
      var typeLabel = { history: '历史', highlight: '高亮', basket: '知识篮' };
      visible.slice(0, 20).forEach(function(hit) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--cs-border);border-radius:8px;margin-bottom:4px;background:var(--cs-bg);flex-wrap:wrap;';
        var txt = document.createElement('span');
        txt.style.cssText = 'flex:1;min-width:180px;color:var(--cs-text);';
        appendSafeMarked(txt, '[' + (typeLabel[hit.type] || hit.type) + '] ' + (hit.title || '未命名') + (hit.snippet ? (' — ' + hit.snippet) : ''), q);
        row.appendChild(txt);
        if (hit.type === 'highlight' && highlightsMod && typeof highlightsMod.formatHighlightCallout === 'function') {
          var cBtn = document.createElement('button');
          cBtn.type = 'button'; cBtn.className = 'btn secondary kb-unified-callout';
          cBtn.style.cssText = 'padding:2px 8px;font-size:11px;flex:none;';
          cBtn.textContent = '引用卡';
          cBtn.addEventListener('click', function() {
            var cardMd = highlightsMod.formatHighlightCallout(hit.raw || hit);
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(cardMd).then(function() { message('已复制 Obsidian 引用卡片。'); }).catch(function() {});
            }
          });
          row.appendChild(cBtn);
        }
        if (hit.sourceUrl && /^https?:\/\//i.test(hit.sourceUrl)) {
          var link = document.createElement('a');
          link.className = 'btn secondary';
          link.style.cssText = 'padding:2px 8px;font-size:11px;text-decoration:none;flex:none;';
          link.href = hit.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
          link.textContent = '原对话';
          row.appendChild(link);
        }
        resBox.appendChild(row);
      });
    }
    if ($('kbUnifiedClear')) {
      $('kbUnifiedClear').addEventListener('click', function() {
        unifiedActiveType = '';
        lastUnifiedResult = null;
        if ($('kbUnifiedSearch')) $('kbUnifiedSearch').value = '';
        renderOptionsUnifiedView(null, '');
      });
    }
    if ($('kbUnifiedSearch')) {
      $('kbUnifiedSearch').addEventListener('input', function() {
        var us = globalThis.ChatSavorUnifiedSearch;
        if (!us) return;
        var q = String($('kbUnifiedSearch').value || '').trim();
        if (!q) {
          lastUnifiedResult = null;
          renderOptionsUnifiedView(null, '');
          return;
        }
        Promise.all([
          new Promise(function(resolve) { fetchRecords({}, resolve); }),
          loadAllHighlights(),
          loadBasketItemsForSearch()
        ]).then(function(triple) {
          var out = us.searchAll(q, { history: triple[0] || [], highlights: triple[1] || [], basketItems: triple[2] || [] });
          lastUnifiedResult = out;
          renderOptionsUnifiedView(out, q);
        });
      });
    }
    if ($('scanDuplicatesBtn')) {
      $('scanDuplicatesBtn').addEventListener('click', function() {
        var hui = globalThis.ChatSavorOptionsHistoryUI;
        var backupUi = globalThis.ChatSavorOptionsBackup;
        if (!hui || typeof hui.findDuplicateRecords !== 'function') return;
        fetchRecords({}, function(records) {
          var dup = hui.findDuplicateRecords(records || []);
          var dupBox = $('duplicateGroupsView');
          if (!dup.groupCount) {
            if (dupBox) dupBox.hidden = true;
            message('未检测到重复或高度相似的历史记录。');
            if ($('kbUnifiedStats')) $('kbUnifiedStats').textContent = '重复检测：0 组';
            return;
          }
          var hint = '检测到 ' + dup.groupCount + ' 组可能重复的记录（共 ' + dup.duplicateCount + ' 条冗余），可在下方核对并安全合并。';
          message(hint);
          if ($('kbUnifiedStats')) $('kbUnifiedStats').textContent = '重复检测：' + dup.groupCount + ' 组 / ' + dup.duplicateCount + ' 条';
          if (dupBox && backupUi && typeof backupUi.renderDuplicateGroups === 'function') {
            backupUi.renderDuplicateGroups(dupBox, dup.groups, {
              onMergeGroup: function(plan) {
                return new Promise(function(resolve) {
                  persistRecords(function(api2) {
                    var p = Promise.resolve(api2.updateRecord(plan.keeper.id, { tags: plan.mergedTags, starred: plan.starred }));
                    (plan.removeIds || []).forEach(function(rmId) {
                      p = p.then(function() { return api2.deleteRecord(rmId); });
                    });
                    return p;
                  }, function() {
                    message('已保留最新记录并安全合并 ' + plan.removeIds.length + ' 条重复项。');
                    renderHistory();
                    if ($('scanDuplicatesBtn')) $('scanDuplicatesBtn').click();
                    resolve();
                  });
                });
              }
            });
          }
        });
      });
    }
    if ($('kbUnifiedExportBtn')) {
      $('kbUnifiedExportBtn').addEventListener('click', function() {
        var us = globalThis.ChatSavorUnifiedSearch;
        if (!us || typeof us.formatUnifiedMarkdown !== 'function') return;
        var out = lastUnifiedResult;
        if (!out || !out.items || !out.items.length) {
          message('请先输入关键词检索出结果后再导出专题 .md。');
          return;
        }
        var md = us.formatUnifiedMarkdown(out, unifiedActiveType || '');
        var fn = 'chatsavor-unified-' + new Date().toISOString().slice(0, 10) + '.md';
        downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), fn);
        message('已导出专题：' + fn);
      });
    }

    if ($('showBacklinksBtn')) $('showBacklinksBtn').addEventListener('click', function() {
      var kg = globalThis.ChatSavorKnowledgeGraph;
      var box = $('ragSearchResults');
      if (!kg || typeof kg.buildBacklinksIndex !== 'function' || !box) return;
      var db = globalThis.ChatSavorHistoryDB;
      var loader = db && typeof db.listAll === 'function' ? db.listAll() : Promise.resolve([]);
      Promise.resolve(loader).then(function(records) {
        var list = Array.isArray(records) ? records : [];
        var idx = kg.buildBacklinksIndex(list);
        var lines = [];
        list.forEach(function(rec, i) {
          var id = String((rec && rec.id) || i);
          var out = idx.outgoing[id] || [];
          var inc = idx.incoming[id] || [];
          if (!out.length && !inc.length) return;
          lines.push('• ' + ((rec && rec.title) || id) + '（出链 ' + out.length + ' / 入链 ' + inc.length + '）');
        });
        box.innerHTML = '';
        var pre = document.createElement('pre');
        pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;margin:0;padding:8px 10px;border:1px solid var(--cs-border);border-radius:8px;background:var(--cs-surface,#f8fafc);color:var(--cs-text);max-height:220px;overflow:auto;';
        pre.textContent = lines.length ? ('双向引用回链总览：\n' + lines.join('\n')) : '暂无双向引用（可在正文中插入 [[笔记标题]] 双链）。';
        box.appendChild(pre);
      });
    });

    if ($('buildTimelineBtn')) $('buildTimelineBtn').addEventListener('click', function() {
      var tlApi = globalThis.ChatSavorTimeline;
      var tlUi = globalThis.ChatSavorOptionsTimeline;
      var box = $('ragSearchResults');
      var diffBox = $('timelineDiffView');
      var topic = ($('ragSearchInput') && $('ragSearchInput').value || '').trim();
      if (!tlApi || !box) return;
      var db = globalThis.ChatSavorHistoryDB;
      var loader = db && typeof db.listAll === 'function' ? db.listAll() : Promise.resolve([]);
      Promise.resolve(loader).then(function(records) {
        var list = Array.isArray(records) ? records : [];
        var tl = tlApi.buildEvolutionTimeline(topic, list, { limit: 12 });
        box.innerHTML = '';
        var pre = document.createElement('pre');
        pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;margin:0;padding:8px 10px;border:1px solid var(--cs-border);border-radius:8px;background:var(--cs-surface,#f8fafc);color:var(--cs-text);max-height:240px;overflow:auto;';
        pre.textContent = tlApi.formatTimelineMarkdown(tl);
        box.appendChild(pre);
        if (diffBox && tlUi && typeof tlUi.renderDiffViewer === 'function' && tl.entries && tl.entries.length >= 2) {
          var prevEntry = tl.entries[tl.entries.length - 2];
          var nextEntry = tl.entries[tl.entries.length - 1];
          var prevRec = list.find(function(r, idx) { return String((r && r.id) || idx) === String(prevEntry.id); }) || { title: prevEntry.title, markdown: '' };
          var nextRec = list.find(function(r, idx) { return String((r && r.id) || idx) === String(nextEntry.id); }) || { title: nextEntry.title, markdown: '' };
          tlUi.renderDiffViewer(diffBox, prevRec, nextRec, {
            onExportReport: function(reportMd) {
              downloadBlob(new Blob([reportMd], { type: 'text/markdown;charset=utf-8' }), 'chatsavor-diff-' + new Date().toISOString().slice(0, 10) + '.md');
              message('已导出演进变更报告 .md。');
            }
          });
        } else if (diffBox) {
          diffBox.hidden = true;
        }
      });
    });

    if ($('ragSearchBtn')) $('ragSearchBtn').addEventListener('click', function() {
      var rag = globalThis.ChatSavorLocalRag;
      var box = $('ragSearchResults');
      var q = ($('ragSearchInput') && $('ragSearchInput').value || '').trim();
      if (!rag || !box) return;
      if (!q) { box.textContent = '请输入关键词或自然语言问题。'; return; }
      var db = globalThis.ChatSavorHistoryDB;
      var loader = db && typeof db.listAll === 'function' ? db.listAll() : Promise.resolve([]);
      Promise.resolve(loader).then(function(records) {
        var prog = rag.summarizeReadProgress(records || []);
        if ($('readProgressBadge')) $('readProgressBadge').textContent = '已掌握 ' + prog.mastered + ' / ' + prog.total + ' (' + prog.percent + '%)';
        var statusFilter = ($('ragReadStatusFilter') && $('ragReadStatusFilter').value) || '';
        var hits = rag.searchBm25(q, records || [], { limit: 5, readStatus: statusFilter });
        box.innerHTML = '';
        if (!hits.length) { box.textContent = '未命中相关历史记录。'; return; }
        hits.forEach(function(h) {
          var card = document.createElement('div');
          card.style.cssText = 'border:1px solid var(--cs-border);border-radius:8px;padding:6px 10px;margin-bottom:6px;background:var(--cs-surface,#f8fafc);';
          var title = document.createElement('div');
          title.style.cssText = 'font-weight:600;color:var(--cs-text);';
          title.textContent = h.title + ' · ' + h.platform + ' (BM25 ' + h.score + ')';
          var snip = document.createElement('div');
          snip.style.cssText = 'margin-top:2px;color:var(--cs-muted);';
          snip.textContent = h.snippet;
          card.appendChild(title);
          card.appendChild(snip);
          box.appendChild(card);
        });
      });
    });
  }

  // ---------- 划词高亮与批注库 ----------
  function loadAllHighlights() {
    var hlStore = highlightStoreApi();
    if (hlStore && typeof hlStore.listAll === 'function') {
      return Promise.resolve(hlStore.listAll()).catch(function() { return []; });
    }
    return new Promise(function(resolve) {
      load('chatsavor_highlights', [], function(list) {
        resolve(Array.isArray(list) ? list : []);
      });
    });
  }

  function formatHighlightTime(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      var p2 = function(n) { return n < 10 ? '0' + n : String(n); };
      return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    } catch (ignored) { return ''; }
  }

  function buildAllHighlightsMarkdown(records) {
    var lines = ['# ChatSavor 划词高亮与批注精华', ''];
    (records || []).forEach(function(item, idx) {
      var title = item.title || '未命名对话';
      var platform = item.platform || 'AI';
      lines.push('### ' + (idx + 1) + '. ' + platform + ' · ' + title);
      if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) lines.push('来源：' + item.sourceUrl);
      lines.push('');
      lines.push(String(item.quote || '').split(/\r?\n/).map(function(l) { return '> ' + l; }).join('\n'));
      var note = String(item.note || '').trim();
      if (note) lines.push('**批注**：' + note);
      lines.push('');
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  var highlightsMod = globalThis.ChatSavorOptionsHighlights || null;

  function renderHighlights() {
    var container = $('highlightsList');
    if (!container) return Promise.resolve([]);
    return loadAllHighlights().then(function(all) {
      var list = (Array.isArray(all) ? all : []).slice().sort(function(a, b) {
        return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
      });
      var q = ($('highlightsSearch') && $('highlightsSearch').value || '').trim().toLowerCase();
      var color = ($('highlightsColorFilter') && $('highlightsColorFilter').value) || '';
      var onlyNotes = !!($('highlightsOnlyNotes') && $('highlightsOnlyNotes').checked);
      var filtered = (highlightsMod && typeof highlightsMod.filterHighlights === 'function')
        ? highlightsMod.filterHighlights(list, { query: q, color: color, onlyNotes: onlyNotes })
        : list.filter(function(item) {
          if (!item || !item.quote) return false;
          if (color && item.color !== color) return false;
          if (onlyNotes && !String(item.note || '').trim()) return false;
          if (q) {
            var hay = [item.quote, item.note, item.title, item.platform, item.sourceUrl].join(' ').toLowerCase();
            if (hay.indexOf(q) === -1) return false;
          }
          return true;
        });
      if ($('highlightsCountBadge')) {
        var noteSummary = (highlightsMod && typeof highlightsMod.summarizeHighlightStats === 'function')
          ? ('（含批注 ' + highlightsMod.summarizeHighlightStats(list).withNotes + '）')
          : '';
        $('highlightsCountBadge').textContent = (filtered.length === list.length
          ? (list.length + ' 条')
          : (filtered.length + ' / ' + list.length + ' 条')) + noteSummary;
      }
      container.textContent = '';
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'hl-empty';
        empty.textContent = list.length
          ? '没有匹配当前筛选条件的高亮或批注。'
          : '暂无保存的高亮与批注。若是旧版本保存的高亮，请保持对应 AI 对话标签页打开后点击上方「迁移旧版高亮」（或刷新该标签页）。';
        container.appendChild(empty);
        return filtered;
      }
      var hlStore = highlightStoreApi();
      filtered.forEach(function(item) {
        var card = document.createElement('article');
        card.className = 'hl-item';
        card.setAttribute('data-hl-id', item.id);

        var head = document.createElement('div');
        head.className = 'hl-head';
        var dot = document.createElement('span');
        dot.className = 'hl-dot';
        dot.setAttribute('data-color', item.color || 'yellow');
        head.appendChild(dot);
        var badge = document.createElement('span');
        badge.className = 'platform-badge';
        badge.textContent = item.platform || 'Highlight';
        head.appendChild(badge);
        var title = document.createElement('strong');
        title.className = 'history-title';
        title.textContent = item.title || '划词高亮';
        head.appendChild(title);
        var meta = document.createElement('span');
        meta.className = 'history-meta';
        meta.textContent = formatHighlightTime(item.updatedAt || item.createdAt);
        head.appendChild(meta);
        card.appendChild(head);

        var quote = document.createElement('blockquote');
        quote.className = 'hl-quote';
        quote.textContent = item.quote;
        card.appendChild(quote);

        var noteText = String(item.note || '').trim();
        var noteEl = null;
        if (noteText) {
          noteEl = document.createElement('div');
          noteEl.className = 'hl-note';
          noteEl.textContent = '✎ 批注：' + noteText;
          card.appendChild(noteEl);
        }

        var actions = document.createElement('div');
        actions.className = 'hl-actions';

        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'hl-btn-edit';
        editBtn.textContent = noteText ? '编辑批注' : '添加批注';
        editBtn.addEventListener('click', function() {
          var existingEditor = card.querySelector('.hl-note-editor');
          if (existingEditor) { existingEditor.remove(); return; }
          var editorWrap = document.createElement('div');
          editorWrap.className = 'hl-note-editor';
          var textarea = document.createElement('textarea');
          textarea.value = item.note || '';
          textarea.placeholder = '输入批注内容…';
          var editorBtns = document.createElement('div');
          editorBtns.className = 'row';
          var saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'btn';
          saveBtn.textContent = '保存批注';
          var cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn secondary';
          cancelBtn.textContent = '取消';
          saveBtn.addEventListener('click', function() {
            var nextNote = String(textarea.value || '').trim();
            if (hlStore && typeof hlStore.update === 'function') {
              Promise.resolve(hlStore.update(item.id, { note: nextNote })).then(function() {
                message('已保存批注。');
                renderHighlights();
              });
            }
          });
          cancelBtn.addEventListener('click', function() { editorWrap.remove(); });
          editorBtns.appendChild(saveBtn);
          editorBtns.appendChild(cancelBtn);
          editorWrap.appendChild(textarea);
          editorWrap.appendChild(editorBtns);
          card.insertBefore(editorWrap, actions);
          try { textarea.focus(); } catch (ignored) {}
        });
        actions.appendChild(editBtn);

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'hl-btn-copy';
        copyBtn.textContent = '复制';
        copyBtn.addEventListener('click', function() {
          var text = '> ' + String(item.quote || '').split(/\r?\n/).join('\n> ') + (noteText ? ('\n\n**批注**：' + noteText) : '');
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function() { message('已复制高亮与批注。'); }).catch(function() {});
          }
        });
        actions.appendChild(copyBtn);

        var calloutBtn = document.createElement('button');
        calloutBtn.type = 'button';
        calloutBtn.className = 'hl-btn-callout';
        calloutBtn.textContent = '引用卡';
        calloutBtn.title = '复制 Obsidian [!quote] Callout 引用卡片';
        calloutBtn.addEventListener('click', function() {
          var out = (highlightsMod && typeof highlightsMod.formatHighlightCallout === 'function')
            ? highlightsMod.formatHighlightCallout(item)
            : ('> [!quote] ' + (item.title || item.platform || '划词高亮') + '\n> ' + String(item.quote || '').split(/\r?\n/).join('\n> '));
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(out).then(function() { message('已复制 Obsidian 引用卡片。'); }).catch(function() {});
          }
        });
        actions.appendChild(calloutBtn);

        if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
          var link = document.createElement('a');
          link.className = 'hl-btn-link';
          link.href = item.sourceUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = '打开原对话';
          actions.appendChild(link);
        }

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'hl-btn-del';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', function() {
          if (hlStore && typeof hlStore.remove === 'function') {
            Promise.resolve(hlStore.remove(item.id)).then(function() {
              message('已删除该条高亮。');
              renderHighlights();
            });
          }
        });
        actions.appendChild(delBtn);

        card.appendChild(actions);
        container.appendChild(card);
      });
      return filtered;
    });
  }

  if ($('highlightsSearch')) $('highlightsSearch').addEventListener('input', renderHighlights);
  if ($('highlightsColorFilter')) $('highlightsColorFilter').addEventListener('change', renderHighlights);
  if ($('highlightsOnlyNotes')) $('highlightsOnlyNotes').addEventListener('change', renderHighlights);
  if ($('highlightsRefresh')) $('highlightsRefresh').addEventListener('click', function() {
    renderHighlights();
    refreshKbStats();
  });
  function migrateLegacyHighlightsFromOpenTabs() {
    if (typeof chrome === 'undefined' || !chrome.tabs || typeof chrome.tabs.query !== 'function' || typeof chrome.tabs.sendMessage !== 'function') {
      message('当前环境无法扫描其他标签页，请打开原 AI 对话页并刷新一次以自动迁移旧版高亮。');
      return Promise.resolve({ migrated: 0 });
    }
    return new Promise(function(resolve) {
      chrome.tabs.query({}, function(tabs) {
        var targets = (tabs || []).filter(function(t) { return t && t.id && /^https?:\/\//i.test(t.url || ''); });
        if (!targets.length) {
          message('未检测到已打开的 AI 对话标签页。');
          resolve({ migrated: 0 });
          return;
        }
        var total = 0;
        var jobs = targets.map(function(tab) {
          return new Promise(function(done) {
            try {
              chrome.tabs.sendMessage(tab.id, { type: 'CHATSAVOR_COMMAND', command: 'MIGRATE_LEGACY_HIGHLIGHTS' }, function(res) {
                try { void (chrome.runtime && chrome.runtime.lastError); } catch (ignored) {}
                if (res && res.ok && res.migrated > 0) total += res.migrated;
                done();
              });
            } catch (ignored) { done(); }
          });
        });
        Promise.all(jobs).then(function() {
          renderHighlights();
          refreshKbStats();
          message(total > 0 ? ('已从已打开标签页迁移 ' + total + ' 条旧版高亮。') : '扫描完成：未发现新的旧版高亮（如需迁移其他站点，请先打开对应页面再重试）。');
          resolve({ migrated: total });
        });
      });
    });
  }
  if ($('highlightsMigrateLegacy')) $('highlightsMigrateLegacy').addEventListener('click', migrateLegacyHighlightsFromOpenTabs);
  if ($('highlightsExportMd')) $('highlightsExportMd').addEventListener('click', function() {
    renderHighlights().then(function(records) {
      if (!records || !records.length) { message('当前没有可导出的高亮。'); return; }
      var md = buildAllHighlightsMarkdown(records);
      downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), 'chatsavor-highlights-' + new Date().toISOString().slice(0, 10) + '.md');
      message('已导出 ' + records.length + ' 条高亮与批注。');
    });
  });

  function activateKbView(view) {
    var kbPanel = document.querySelector('[data-panel="kb"]');
    var target = (view === 'highlights' || view === 'tools') ? view : 'notes';
    if (kbPanel) kbPanel.setAttribute('data-kb-view', target);
    document.querySelectorAll('.kb-subtab').forEach(function(btn) {
      btn.classList.toggle('is-active', btn.dataset.kbTab === target);
    });
    if (target === 'highlights') renderHighlights();
    else if (target === 'notes') renderHistory($('historySearch') ? $('historySearch').value : '');
  }

  function refreshKbStats() {
    var api2 = historyApi();
    var histPromise = api2 && typeof api2.listAll === 'function'
      ? Promise.resolve(api2.listAll()).catch(function() { return []; })
      : new Promise(function(resolve) { load('history', [], resolve); });
    var hlPromise = loadAllHighlights();
    return Promise.all([histPromise, hlPromise]).then(function(pair) {
      var notes = Array.isArray(pair[0]) ? pair[0] : [];
      var hls = Array.isArray(pair[1]) ? pair[1] : [];
      var starredCount = notes.filter(function(r) { return r && r.starred; }).length;
      var masteredCount = notes.filter(function(r) { return r && r.readStatus === 'mastered'; }).length;
      var masteredPct = notes.length ? Math.round((masteredCount / notes.length) * 100) : 0;
      var platforms = {};
      notes.forEach(function(r) { if (r && r.platform) platforms[r.platform] = true; });
      hls.forEach(function(h) { if (h && h.platform) platforms[h.platform] = true; });
      var withNotesCount = hls.filter(function(h) { return h && String(h.note || '').trim(); }).length;
      if ($('kbStatNotes')) $('kbStatNotes').textContent = String(notes.length);
      if ($('kbTabNotesCount')) $('kbTabNotesCount').textContent = String(notes.length);
      if ($('kbStatMastered')) $('kbStatMastered').textContent = '已掌握 ' + masteredPct + '%';
      if ($('kbStatHighlights')) $('kbStatHighlights').textContent = String(hls.length);
      if ($('kbTabHighlightsCount')) $('kbTabHighlightsCount').textContent = String(hls.length);
      if ($('kbStatWithNotes')) $('kbStatWithNotes').textContent = '含批注 ' + withNotesCount + ' 条';
      if ($('kbStatStarred')) $('kbStatStarred').textContent = String(starredCount);
      if ($('kbStatPlatforms')) $('kbStatPlatforms').textContent = String(Object.keys(platforms).length);
    });
  }

  document.querySelectorAll('.kb-subtab').forEach(function(btn) {
    btn.addEventListener('click', function() {
      activateKbView(btn.dataset.kbTab);
    });
  });
  if ($('kbStatNotesCard')) $('kbStatNotesCard').addEventListener('click', function() {
    activateKbView('notes');
  });
  if ($('kbStatHighlightsCard')) $('kbStatHighlightsCard').addEventListener('click', function() {
    activateKbView('highlights');
  });
  if ($('kbStatStarredCard')) $('kbStatStarredCard').addEventListener('click', function() {
    activateKbView('notes');
    if ($('historyStarred')) {
      $('historyStarred').checked = !$('historyStarred').checked;
      renderHistory($('historySearch') ? $('historySearch').value : '');
    }
  });
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
      chrome.storage.onChanged.addListener(function(changes, area) {
        if (area !== 'local' || !changes) return;
        if (changes.chatsavor_highlights) {
          var editing = document.querySelector('#highlightsList .hl-note-editor');
          if (!editing) renderHighlights();
          refreshKbStats();
        }
      });
    }
  } catch (ignored) {}

  loadPrefs();
  load('historySort', 'newest', function(savedSort) {
    if ($('historySort') && savedSort) $('historySort').value = savedSort;
    renderHistory('');
  });
  renderHighlights();
  refreshKbStats();
  initEcoPackAndCompat();
  initLocalAiAndGraph();
  window.ChatSavorOptions = { load: load, save: save, renderHistory: renderHistory, renderHighlights: renderHighlights, refreshKbStats: refreshKbStats, activateKbView: activateKbView, renderTagChips: renderTagChips, resetHistoryFilters: resetHistoryFilters, exportBackup: exportBackup, applyBackup: applyBackup, activateTab: activateTab, updateTemplatePreview: updateTemplatePreview, updateRedactSandbox: updateRedactSandbox, applyEcoPackObject: applyEcoPackObject, renderEcoPackRules: renderEcoPackRules };
})();
