// ChatSavor — lightweight offline bilingual i18n helper (zh / en).
// Exposed as window.ChatSavorI18n.
(function() {
  'use strict';

  var DICT = {
    zh: {
      popupConvertLatest: '转换最新回复',
      popupExportAll: '导出整场对话',
      popupMultiSelect: '多选回复导出',
      popupConvertSelection: '转换选中内容',
      popupReconnect: '重连并显示按钮',
      popupMultiQa: '多问答选择导出',
      popupOpenKb: '知识库',
      popupRulePicker: '站点规则拾取',
      popupToggleMinimap: '展开/收起对话大纲',
      popupCopyDiagnostics: '复制诊断',
      optionsTitle: 'ChatSavor 设置与历史中心',
      optionsSubtitle: '统一管理导出偏好、本地历史与自定义站点规则',
      navPrefs: '导出与偏好',
      navTemplates: '模板、预设与本地库',
      navPrivacy: '隐私脱敏与站点规则',
      navKb: '离线知识库',
      navBackup: '备份与恢复',
      savePrefs: '保存偏好设置',
      presetQuickLabel: '预设速切…',
      defaultVaultLabel: '默认本地库',
    },
    en: {
      popupConvertLatest: 'Convert Latest Reply',
      popupExportAll: 'Export Full Chat',
      popupMultiSelect: 'Multi-Select Replies',
      popupConvertSelection: 'Convert Selection',
      popupReconnect: 'Reconnect & Show Buttons',
      popupMultiQa: 'Multi-QA Selector & Export',
      popupOpenKb: 'Knowledge Base',
      popupRulePicker: 'Site Rule Picker',
      popupToggleMinimap: 'Toggle Conversation Outline',
      popupCopyDiagnostics: 'Copy Diagnostics',
      optionsTitle: 'ChatSavor Settings & Knowledge Base',
      optionsSubtitle: 'Manage export preferences, local history, templates and custom site rules',
      navPrefs: 'Export & Preferences',
      navTemplates: 'Templates, Presets & Vaults',
      navPrivacy: 'Privacy Redaction & Rules',
      navKb: 'Offline Knowledge Base',
      navBackup: 'Backup & Restore',
      savePrefs: 'Save Preferences',
      presetQuickLabel: 'Quick Preset…',
      defaultVaultLabel: 'Default Vault',
    },
  };

  var overrideLang = 'auto';

  function detectBrowserLang() {
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
        var ui = String(chrome.i18n.getUILanguage() || '').toLowerCase();
        if (ui.indexOf('en') === 0) return 'en';
        if (ui.indexOf('zh') === 0) return 'zh';
      }
    } catch (ignored) {}
    return 'zh';
  }

  function getLang() {
    if (overrideLang === 'en' || overrideLang === 'zh') return overrideLang;
    return detectBrowserLang();
  }

  function setLang(lang) {
    overrideLang = (lang === 'en' || lang === 'zh') ? lang : 'auto';
    return getLang();
  }

  function t(key, vars) {
    var lang = getLang();
    var text = (DICT[lang] && DICT[lang][key]) || (DICT.zh && DICT.zh[key]) || key;
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function(k) {
        text = text.replace(new RegExp('\\{\\{' + k + '\\}\\}', 'g'), String(vars[k]));
      });
    }
    return text;
  }

  function applyToDocument(doc) {
    var root = doc || (typeof document !== 'undefined' ? document : null);
    if (!root || !root.querySelectorAll) return;
    Array.from(root.querySelectorAll('[data-i18n]')).forEach(function(el) {
      var key = el.getAttribute('data-i18n');
      if (!key) return;
      el.textContent = t(key);
    });
  }

  var api = { DICT: DICT, getLang: getLang, setLang: setLang, t: t, applyToDocument: applyToDocument };
  if (typeof window !== 'undefined') window.ChatSavorI18n = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorI18n = api;
})();
