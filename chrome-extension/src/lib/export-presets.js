// ChatSavor — one-click export presets (scenario profiles).
// Exposed as window.ChatSavorPresets. Loaded before content/core.js and options.js.
// Adapters are plain pref patches: applying a preset only writes preference keys,
// so nothing here can alter an export contract on its own.
(function () {
  'use strict';

  // applied keys use the same names as the shared `prefs` object.
  var BUILTIN = [
    {
      id: 'obsidian-archive',
      name: 'Obsidian 归档',
      description: 'Frontmatter 开 · Callout 提问 · 折叠思考 · 写入本地库',
      builtin: true,
      prefs: {
        frontmatter: true,
        questionStyle: 'callout',
        cotMode: 'callout',
        includeQuestion: false,
        theme: 'auto',
        vaultWriteMode: 'create',
      },
    },
    {
      id: 'academic-paper',
      name: '学术论文稿',
      description: 'Frontmatter 关 · Heading 提问 · 隐藏思考 · 学术暖纸长图',
      builtin: true,
      prefs: {
        frontmatter: false,
        questionStyle: 'heading',
        cotMode: 'omit',
        includeQuestion: false,
        theme: 'light',
        cardLayout: 'standard',
        cardTheme: 'paper',
      },
    },
    {
      id: 'social-share',
      name: '社交分享卡',
      description: 'Frontmatter 关 · Callout 提问 · 隐藏思考 · 3:4 卡片长图',
      builtin: true,
      prefs: {
        frontmatter: false,
        questionStyle: 'callout',
        cotMode: 'omit',
        includeQuestion: false,
        theme: 'auto',
        cardLayout: 'xhs-3x4',
        cardTheme: 'light',
      },
    },
  ];

  // Keys a preset is allowed to overwrite — keeps stray JSON fields harmless.
  var APPLICABLE = [
    'frontmatter', 'questionStyle', 'cotMode', 'includeQuestion', 'theme',
    'vaultWriteMode', 'vaultDailySubDir', 'vaultAppendFilename',
    'filenameTemplate', 'frontmatterStyle', 'customTags',
    'cardLayout', 'cardTheme', 'showPageNumber', 'footerSignature',
  ];

  var STORAGE_KEY = 'exportProfiles';

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalize(profile, index) {
    var source = profile && typeof profile === 'object' ? profile : {};
    var id = String(source.id || ('custom-' + (index + 1))).trim() || ('custom-' + (index + 1));
    var prefs = {};
    if (source.prefs && typeof source.prefs === 'object') {
      APPLICABLE.forEach(function (key) {
        if (source.prefs[key] !== undefined) prefs[key] = source.prefs[key];
      });
    }
    return {
      id: id,
      name: String(source.name || id),
      description: String(source.description || ''),
      builtin: source.builtin === true,
      prefs: prefs,
    };
  }

  function builtinProfiles() {
    return clone(BUILTIN).map(normalize);
  }

  function mergeProfiles(custom) {
    var out = builtinProfiles();
    (Array.isArray(custom) ? custom : []).forEach(function (entry, index) {
      var profile = normalize(entry, index);
      if (!profile.id) return;
      var existing = out.filter(function (item) { return item.id === profile.id; })[0];
      if (existing) {
        // A stored entry may only override its own custom twin, never a built-in.
        if (existing.builtin) return;
        out[out.indexOf(existing)] = profile;
      } else {
        out.push(profile);
      }
    });
    return out;
  }

  function storageLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome && chrome.storage && chrome.storage.local) return chrome.storage.local;
    } catch (ignored) {}
    return null;
  }

  // Read-only list for UI rendering (built-ins first, then user presets).
  function listProfiles(callback) {
    var done = typeof callback === 'function' ? callback : function () {};
    var store = storageLocal();
    if (!store) { done(mergeProfiles([])); return Promise.resolve(mergeProfiles([])); }
    return new Promise(function (resolve) {
      try {
        store.get(STORAGE_KEY, function (result) {
          var raw = result && result[STORAGE_KEY];
          var custom = [];
          if (Array.isArray(raw)) custom = raw;
          else if (typeof raw === 'string') { try { custom = JSON.parse(raw) || []; } catch (ignored) { custom = []; } }
          var merged = mergeProfiles(custom);
          done(merged);
          resolve(merged);
        });
      } catch (ignored) {
        var fallback = mergeProfiles([]);
        done(fallback);
        resolve(fallback);
      }
    });
  }

  function saveCustomProfiles(list, callback) {
    var store = storageLocal();
    var custom = (list || []).map(normalize).filter(function (profile) { return !profile.builtin; });
    if (!store) { if (callback) callback(custom); return Promise.resolve(custom); }
    return new Promise(function (resolve) {
      var payload = {};
      payload[STORAGE_KEY] = custom;
      try {
        store.set(payload, function () { if (callback) callback(custom); resolve(custom); });
      } catch (ignored) { resolve(custom); }
    });
  }

  function findProfile(id, callback) {
    return listProfiles().then(function (list) {
      var found = list.filter(function (profile) { return profile.id === id; })[0] || null;
      if (typeof callback === 'function') callback(found);
      return found;
    });
  }

  // Returns the pref patch for one preset; unknown ids give an empty patch.
  function presetPatch(profile) {
    var target = typeof profile === 'string' ? null : profile;
    if (!target) return {};
    return normalize(target).prefs;
  }

  // Applies a preset onto an existing prefs object without mutating the input.
  function applyToPrefs(profile, prefs) {
    var base = Object.assign({}, prefs || {});
    var patch = presetPatch(profile);
    Object.keys(patch).forEach(function (key) { base[key] = patch[key]; });
    return base;
  }

  var api = {
    BUILTIN: BUILTIN,
    STORAGE_KEY: STORAGE_KEY,
    APPLICABLE: APPLICABLE,
    builtinProfiles: builtinProfiles,
    mergeProfiles: mergeProfiles,
    listProfiles: listProfiles,
    saveCustomProfiles: saveCustomProfiles,
    findProfile: findProfile,
    presetPatch: presetPatch,
    applyToPrefs: applyToPrefs,
  };

  if (typeof window !== 'undefined') window.ChatSavorPresets = api;
  else if (typeof globalThis !== 'undefined') globalThis.ChatSavorPresets = api;
})();
