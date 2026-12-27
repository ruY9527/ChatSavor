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
      popupInspectDom: '采样结构',
      popupToggleMinimap: '展开/收起对话大纲',
      popupOpenSidepanel: '🧺 打开知识篮 / 多模型对比',
      popupCopyDiagnostics: '复制诊断',
      sidepanelTitle: '知识篮',
      sidepanelNewBasket: '＋新建',
      sidepanelModeCompare: '⚖ 多模型对比',
      sidepanelModeCollection: '📚 专题合集',
      sidepanelCaptureLatest: '＋ 抓取当前页最新回复',
      sidepanelCaptureSelection: '抓选区',
      sidepanelCaptureDigest: '抓精华',
      sidepanelEmptyTitle: '知识篮还是空的',
      sidepanelEmptyDesc: '在 ChatGPT、Claude、DeepSeek、Gemini 等页面点击回复旁的「🧺 入篮」、划词入篮，或直接点上方「抓取当前页最新回复」，跨标签页收集并横向对比多个模型回答。',
      sidepanelBenchmarkPrompt: '评测基准问题（共同提问）',
      sidepanelMetricsMatrix: '📊 客观指标与评分总览',
      sidepanelConsensusTitle: '🔍 共识与差异要点（本地分析）',
      sidepanelDiffHighlight: '高亮共识/差异词',
      sidepanelSplitView: '双模型并排精读',
      sidepanelOptRedact: '隐私脱敏',
      sidepanelOptThinking: '含思考过程',
      sidepanelOptFullBody: '含完整原文',
      sidepanelExportCopy: '📋 复制报告',
      sidepanelExportVault: '存本地库',
      optionsTitle: 'ChatSavor 设置与历史中心',
      optionsSubtitle: '统一管理导出偏好、本地历史与自定义站点规则',
      navPrefs: '导出与偏好',
      navTemplates: '模板、预设与本地库',
      navPrivacy: '隐私脱敏与站点规则',
      navKb: '离线知识库',
      navAutomation: '自动化与本地 AI',
      navBackup: '备份与生态包',
      savePrefs: '保存偏好设置',
      presetQuickLabel: '预设速切…',
      defaultVaultLabel: '默认本地库',
      modalTabPreview: '预览',
      modalTabMarkdown: 'Markdown',
      modalTabFormulas: '公式',
      modalTabCode: '代码',
      modalTabTable: '表格',
      modalTabDiagrams: '图表',
      modalLazyLoading: '正在按需加载模块…',
      modalLazyLoadFailed: '按需模块加载失败，请刷新页面后重试。',
      modalBtnCopyMd: '复制 Markdown',
      modalBtnCopyRich: '复制富文本',
      modalBtnObsidian: '发送到 Obsidian',
      modalBtnVault: '保存到本地库',
      modalBtnCopyCard: '复制长图',
      modalBtnDownloadCard: '下载长图',
      modalDockExport: '导出文档',
      modalDockStructured: '结构化数据',
      modalGenerating: '生成中…',
      modalPreparing: '正在准备{{action}}…',
      modalPdfGenerating: '正在生成 PDF…',
      modalZipPacking: '正在打包…',
      modalZipPacked: '✓ 已打包',
      modalCopied: '✅ 已复制',
      modalExportDone: '✓ 已导出',
      modalMdTriggered: '✅ 已触发 Markdown (.md) 下载，请留意浏览器保存弹窗（系统弹框可能略有延迟）。',
      modalHtmlTriggered: '✅ 已触发 HTML (.html) 下载，请留意浏览器保存弹窗（系统弹框可能略有延迟）。',
      modalPdfSubmitted: '✅ 已提交 PDF 生成，请留意新打开的预览页或保存弹窗。',
      modalDocxDone: '✅ 已生成 Word (.docx)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。',
      modalDocxImagesDone: '✅ 已生成 Word（图片已嵌入为高清 PNG），请留意浏览器保存弹窗（系统弹框可能略有延迟）。',
      modalTexDone: '✅ 已导出 LaTeX (.tex)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。',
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
      popupInspectDom: 'Inspect DOM',
      popupToggleMinimap: 'Toggle Conversation Outline',
      popupOpenSidepanel: '🧺 Open Knowledge Basket & Compare',
      popupCopyDiagnostics: 'Copy Diagnostics',
      sidepanelTitle: 'Knowledge Basket',
      sidepanelNewBasket: '+ New',
      sidepanelModeCompare: '⚖ Multi-Model Compare',
      sidepanelModeCollection: '📚 Collection',
      sidepanelCaptureLatest: '+ Capture Latest Reply',
      sidepanelCaptureSelection: 'Selection',
      sidepanelCaptureDigest: 'Digest',
      sidepanelEmptyTitle: 'Your Knowledge Basket is Empty',
      sidepanelEmptyDesc: 'Click "🧺 Basket" on any AI reply, save highlights, or click "+ Capture Latest Reply" above to collect and compare answers across tabs.',
      sidepanelBenchmarkPrompt: 'Benchmark Prompt (Shared Question)',
      sidepanelMetricsMatrix: '📊 Metrics & Evaluation Matrix',
      sidepanelConsensusTitle: '🔍 Consensus & Unique Terms (Local)',
      sidepanelDiffHighlight: 'Highlight Terms',
      sidepanelSplitView: 'Side-by-Side Split View',
      sidepanelOptRedact: 'Privacy Redact',
      sidepanelOptThinking: 'Include Thinking',
      sidepanelOptFullBody: 'Include Full Text',
      sidepanelExportCopy: '📋 Copy Report',
      sidepanelExportVault: 'Save to Vault',
      optionsTitle: 'ChatSavor Settings & Knowledge Base',
      optionsSubtitle: 'Manage export preferences, local history, templates and custom site rules',
      navPrefs: 'Export & Preferences',
      navTemplates: 'Templates, Presets & Vaults',
      navPrivacy: 'Privacy Redaction & Rules',
      navKb: 'Offline Knowledge Base',
      navAutomation: 'Automation & Local AI',
      navBackup: 'Backup & Eco Packs',
      savePrefs: 'Save Preferences',
      presetQuickLabel: 'Quick Preset…',
      defaultVaultLabel: 'Default Vault',
      modalTabPreview: 'Preview',
      modalTabMarkdown: 'Markdown',
      modalTabFormulas: 'Formulas',
      modalTabCode: 'Code',
      modalTabTable: 'Tables',
      modalTabDiagrams: 'Diagrams',
      modalLazyLoading: 'Loading module on demand…',
      modalLazyLoadFailed: 'Failed to load module on demand. Please reload the page and try again.',
      modalBtnCopyMd: 'Copy Markdown',
      modalBtnCopyRich: 'Copy Rich Text',
      modalBtnObsidian: 'Send to Obsidian',
      modalBtnVault: 'Save to Local Vault',
      modalBtnCopyCard: 'Copy Image Card',
      modalBtnDownloadCard: 'Download Image',
      modalDockExport: 'Export Docs',
      modalDockStructured: 'Structured Data',
      modalGenerating: 'Generating…',
      modalPreparing: 'Preparing {{action}}…',
      modalPdfGenerating: 'Generating PDF…',
      modalZipPacking: 'Packing…',
      modalZipPacked: '✓ Packed',
      modalCopied: '✅ Copied',
      modalExportDone: '✓ Exported',
      modalMdTriggered: '✅ Markdown (.md) download triggered. Check your browser save dialog (it may take a moment).',
      modalHtmlTriggered: '✅ HTML (.html) download triggered. Check your browser save dialog (it may take a moment).',
      modalPdfSubmitted: '✅ PDF generation started. Check the new preview tab or save dialog.',
      modalDocxDone: '✅ Word (.docx) generated. Check your browser save dialog (it may take a moment).',
      modalDocxImagesDone: '✅ Word (.docx) generated with embedded PNG images. Check your browser save dialog.',
      modalTexDone: '✅ LaTeX (.tex) exported. Check your browser save dialog (it may take a moment).',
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
