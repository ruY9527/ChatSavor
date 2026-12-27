// ChatSavor Prefs Store — cross-origin preference cache synced with chrome.storage.local
// Exposed as window.ChatSavorPrefs
window.ChatSavorPrefs = (function() {
  'use strict';

  var DEFAULTS = {
    frontmatter: false,
    cotMode: 'omit',
    vault: '',
    vaultDir: '',
    includeQuestion: false,
    questionStyle: 'callout',
    theme: 'auto',
    historyEnabled: true,
    vaultWriteMode: 'create',
    vaultDailySubDir: '',
    vaultAppendFilename: '',
    filenameTemplate: '',
    frontmatterStyle: 'obsidian',
    customTags: '',
    customFrontmatterTemplate: '',
    cardLayout: 'standard',
    cardTheme: 'light',
    showPageNumber: true,
    footerSignature: '',
    redaction: false,
    redactMode: 'placeholder',
    redactWords: '',
    quickAction: 'copy-md',
    activeVaultProfile: '',
    lang: 'auto',
    wideModal: false,
    customCardTheme: null,
    minimapEnabled: true,
    minimapMinTurns: 3,
    minimapDefaultExpanded: false,
    highlighterEnabled: true,
    sidePanelActionClick: false,
    localAi: null,
    autoRules: [],
    redactionPolicyRules: [],
    customWorkflows: [],
    researchDockCompact: false,
  };

  var cached = {};
  Object.keys(DEFAULTS).forEach(function(k) { cached[k] = DEFAULTS[k]; });

  function legacyKey(key) {
    return key === 'vault' ? 'chatsavor_obsidian_vault' : 'chatsavor_' + key;
  }

  function apply(value) {
    if (!value || typeof value !== 'object') return;
    Object.keys(DEFAULTS).forEach(function(key) {
      if (value[key] !== undefined && value[key] !== null) cached[key] = value[key];
    });
  }

  function syncFromStorage(callback) {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
        chrome.storage.local.get('prefs', function(result) {
          var parsed = null;
          try { parsed = JSON.parse(result && result.prefs || 'null'); } catch (ignored) {}
          apply(parsed);
          Object.keys(DEFAULTS).forEach(function(key) {
            if (parsed && parsed[key] !== undefined) return;
            try {
              var legacy = localStorage.getItem(legacyKey(key));
              if (legacy !== null) cached[key] = legacy;
            } catch (ignored) {}
          });
          if (callback) callback(getAll());
        });
        return;
      }
    } catch (ignored) {}
    Object.keys(DEFAULTS).forEach(function(key) {
      try {
        var legacy = localStorage.getItem(legacyKey(key));
        if (legacy !== null) cached[key] = legacy;
      } catch (ignored) {}
    });
    if (callback) callback(getAll());
  }

  function persist(key, value) {
    cached[key] = value;
    try { localStorage.setItem(legacyKey(key), String(value)); } catch (ignored) {}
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

  function persistPatch(patch) {
    if (!patch || typeof patch !== 'object') return;
    Object.keys(patch).forEach(function(key) {
      if (key in DEFAULTS) {
        cached[key] = patch[key];
        try { localStorage.setItem(legacyKey(key), String(patch[key])); } catch (ignored) {}
      }
    });
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.get('prefs', function(result) {
          var parsed = {};
          try { parsed = JSON.parse(result && result.prefs || '{}') || {}; } catch (ignored) {}
          Object.keys(patch).forEach(function(key) {
            if (key in DEFAULTS) parsed[key] = patch[key];
          });
          chrome.storage.local.set({ prefs: JSON.stringify(parsed) });
        });
      }
    } catch (ignored) {}
  }

  function get(key) { return cached[key]; }
  function getAll() { return JSON.parse(JSON.stringify(cached)); }

  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(function(changes, area) {
        if (area !== 'local' || !changes || !changes.prefs || !changes.prefs.newValue) return;
        try { apply(JSON.parse(changes.prefs.newValue)); } catch (ignored) {}
      });
    }
  } catch (ignored) {}

  syncFromStorage();

  return {
    DEFAULTS: DEFAULTS,
    apply: apply,
    syncFromStorage: syncFromStorage,
    persist: persist,
    persistPatch: persistPatch,
    get: get,
    getAll: getAll,
    raw: cached,
  };
})();
