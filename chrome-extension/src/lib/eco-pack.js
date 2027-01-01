// Declarative offline-first .chatsavor.json ecosystem pack module.
// Supports siteRules, templates, cardThemes, and redactionRules with strict schema validation.
// Zero eval, zero remote fetches, zero executable fields.
(function (root) {
  'use strict';

  var FORMAT_ID = 'chatsavor-eco-pack';
  var SCHEMA_VERSION = 1;
  var MAX_ITEMS_PER_SECTION = 50;
  var MAX_REGEX_LENGTH = 160;
  var FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'script', 'code', 'eval', 'js', 'javascript', 'onclick', 'onerror']);
  var ALLOWED_FONT_RE = /^[a-zA-Z0-9\s,'"_\-\u4e00-\u9fa5]{1,120}$/;
  var SAFE_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgba?\(\s*[\d.,\s%]+\)|linear-gradient\([a-zA-Z0-9#%,.\s\-()]+\))$/;

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function hasForbiddenKeys(obj, depth) {
    if (depth > 6) return true;
    if (!obj || typeof obj !== 'object') return false;
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (FORBIDDEN_KEYS.has(k.toLowerCase())) return true;
      var val = obj[k];
      if (isPlainObject(val) || Array.isArray(val)) {
        if (hasForbiddenKeys(val, depth + 1)) return true;
      }
    }
    return false;
  }

  function sanitizeText(v, maxLen) {
    return String(v == null ? '' : v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim().slice(0, maxLen || 200);
  }

  function isSafeColor(v) {
    if (typeof v !== 'string') return false;
    var s = v.trim();
    if (!s || /url\s*\(|expression\s*\(|javascript:/i.test(s)) return false;
    return SAFE_COLOR_RE.test(s);
  }

  function isSafeSelector(v) {
    if (typeof v !== 'string') return false;
    var s = v.trim();
    if (!s || s.length > 260) return false;
    if (/javascript:|<script|[\x00-\x1f]/i.test(s)) return false;
    return true;
  }

  function validateSiteRule(rule, index, errors) {
    if (!isPlainObject(rule)) {
      errors.push('siteRules[' + index + '] 必须是对象');
      return null;
    }
    var hostPattern = sanitizeText(rule.hostPattern, 120);
    var responseSelector = sanitizeText(rule.responseSelector, 260);
    if (!hostPattern || !/^[a-zA-Z0-9.*\-:]+$/.test(hostPattern)) {
      errors.push('siteRules[' + index + '].hostPattern 不合法');
      return null;
    }
    if (!isSafeSelector(responseSelector)) {
      errors.push('siteRules[' + index + '].responseSelector 不合法');
      return null;
    }
    var out = {
      name: sanitizeText(rule.name || hostPattern, 60),
      hostPattern: hostPattern,
      responseSelector: responseSelector
    };
    if (rule.userSelector) {
      if (!isSafeSelector(rule.userSelector)) {
        errors.push('siteRules[' + index + '].userSelector 不合法');
        return null;
      }
      out.userSelector = sanitizeText(rule.userSelector, 260);
    }
    if (rule.turnSelector) {
      if (!isSafeSelector(rule.turnSelector)) {
        errors.push('siteRules[' + index + '].turnSelector 不合法');
        return null;
      }
      out.turnSelector = sanitizeText(rule.turnSelector, 260);
    }
    return out;
  }

  function validateTemplate(tpl, errors) {
    if (!isPlainObject(tpl)) {
      errors.push('templates 必须是对象');
      return null;
    }
    var out = {};
    if (tpl.filenameTemplate != null) {
      var fn = sanitizeText(tpl.filenameTemplate, 180);
      if (/\.\./.test(fn)) {
        errors.push('templates.filenameTemplate 不允许包含 ..');
        return null;
      }
      out.filenameTemplate = fn;
    }
    if (tpl.frontmatterStyle != null) {
      var style = sanitizeText(tpl.frontmatterStyle, 24).toLowerCase();
      if (['obsidian', 'logseq', 'hugo', 'custom'].indexOf(style) === -1) {
        errors.push('templates.frontmatterStyle 仅支持 obsidian/logseq/hugo/custom');
        return null;
      }
      out.frontmatterStyle = style;
    }
    if (tpl.customFrontmatterTemplate != null) {
      out.customFrontmatterTemplate = String(tpl.customFrontmatterTemplate).slice(0, 2000);
    }
    if (tpl.defaultTags != null) {
      out.defaultTags = sanitizeText(tpl.defaultTags, 240);
    }
    if (tpl.includeQuestion != null) out.includeQuestion = Boolean(tpl.includeQuestion);
    if (tpl.questionStyle != null && ['callout', 'heading', 'quote'].indexOf(tpl.questionStyle) !== -1) {
      out.questionStyle = tpl.questionStyle;
    }
    if (tpl.cotMode != null && ['hide', 'details', 'callout'].indexOf(tpl.cotMode) !== -1) {
      out.cotMode = tpl.cotMode;
    }
    return out;
  }

  function validateCardTheme(theme, index, errors) {
    if (!isPlainObject(theme)) {
      errors.push('cardThemes[' + index + '] 必须是对象');
      return null;
    }
    var out = {
      id: sanitizeText(theme.id || ('custom-' + (index + 1)), 48).replace(/[^a-zA-Z0-9_\-]/g, '-'),
      name: sanitizeText(theme.name || '自定义主题', 48)
    };
    ['bg', 'surface', 'text', 'muted', 'accent', 'border'].forEach(function (field) {
      if (theme[field] != null) {
        if (!isSafeColor(theme[field])) {
          errors.push('cardThemes[' + index + '].' + field + ' 颜色不安全');
        } else {
          out[field] = theme[field].trim();
        }
      }
    });
    if (theme.fontFamily != null) {
      var font = sanitizeText(theme.fontFamily, 120);
      if (!ALLOWED_FONT_RE.test(font)) {
        errors.push('cardThemes[' + index + '].fontFamily 不安全');
      } else {
        out.fontFamily = font;
      }
    }
    if (theme.fontSize != null) {
      var fs = Number(theme.fontSize);
      if (!Number.isFinite(fs) || fs < 12 || fs > 24) {
        errors.push('cardThemes[' + index + '].fontSize 需在 12–24 之间');
      } else {
        out.fontSize = Math.round(fs);
      }
    }
    if (theme.radius != null) {
      var r = Number(theme.radius);
      if (!Number.isFinite(r) || r < 0 || r > 36) {
        errors.push('cardThemes[' + index + '].radius 需在 0–36 之间');
      } else {
        out.radius = Math.round(r);
      }
    }
    return out;
  }

  function validateRedactionRule(rule, index, errors) {
    if (!isPlainObject(rule)) {
      errors.push('redactionRules[' + index + '] 必须是对象');
      return null;
    }
    var name = sanitizeText(rule.name, 60);
    var pattern = String(rule.pattern == null ? '' : rule.pattern);
    var flags = String(rule.flags == null ? 'g' : rule.flags).replace(/[^gimsu]/g, '');
    if (flags.indexOf('g') === -1) flags += 'g';
    if (!name) {
      errors.push('redactionRules[' + index + '].name 不能为空');
      return null;
    }
    if (!pattern || pattern.length > MAX_REGEX_LENGTH) {
      errors.push('redactionRules[' + index + '].pattern 长度需在 1–' + MAX_REGEX_LENGTH);
      return null;
    }
    // Reject obvious catastrophic nested-quantifier shapes like (a+)+
    if (/\([^)]*[+*][^)]*\)[+*]/.test(pattern)) {
      errors.push('redactionRules[' + index + '].pattern 存在潜在 ReDoS 风险');
      return null;
    }
    try {
      new RegExp(pattern, flags);
    } catch (e) {
      errors.push('redactionRules[' + index + '].pattern 正则无效: ' + e.message);
      return null;
    }
    return {
      name: name,
      pattern: pattern,
      flags: flags,
      placeholder: sanitizeText(rule.placeholder || '[REDACTED_POLICY]', 48)
    };
  }

  function validatePack(rawInput) {
    var data = rawInput;
    var errors = [];
    if (typeof rawInput === 'string') {
      try {
        data = JSON.parse(rawInput);
      } catch (e) {
        return { ok: false, errors: ['JSON 解析失败: ' + e.message], pack: null };
      }
    }
    if (!isPlainObject(data)) {
      return { ok: false, errors: ['生态包根节点必须是 JSON 对象'], pack: null };
    }
    if (hasForbiddenKeys(data, 0)) {
      return { ok: false, errors: ['检测到不允许的关键字或潜在脚本字段'], pack: null };
    }
    if (data.format && data.format !== FORMAT_ID) {
      errors.push('未知包格式: ' + sanitizeText(data.format, 48));
    }
    if (data.schemaVersion != null && Number(data.schemaVersion) > SCHEMA_VERSION) {
      errors.push('schemaVersion 过高，当前仅支持 v' + SCHEMA_VERSION);
    }

    var pack = {
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: sanitizeText(data.name || '未命名生态包', 80),
      description: sanitizeText(data.description || '', 240),
      author: sanitizeText(data.author || 'local', 60),
      version: sanitizeText(data.version || '1.0.0', 24),
      siteRules: [],
      templates: null,
      cardThemes: [],
      redactionRules: [],
      autoRules: [],
      customSmartCollections: [],
      customWorkflows: []
    };

    if (Array.isArray(data.siteRules)) {
      data.siteRules.slice(0, MAX_ITEMS_PER_SECTION).forEach(function (item, idx) {
        var clean = validateSiteRule(item, idx, errors);
        if (clean) pack.siteRules.push(clean);
      });
    }
    if (data.templates != null) {
      var cleanTpl = validateTemplate(data.templates, errors);
      if (cleanTpl) pack.templates = cleanTpl;
    }
    if (Array.isArray(data.cardThemes)) {
      data.cardThemes.slice(0, MAX_ITEMS_PER_SECTION).forEach(function (item, idx) {
        var clean = validateCardTheme(item, idx, errors);
        if (clean) pack.cardThemes.push(clean);
      });
    }
    if (Array.isArray(data.redactionRules)) {
      data.redactionRules.slice(0, MAX_ITEMS_PER_SECTION).forEach(function (item, idx) {
        var clean = validateRedactionRule(item, idx, errors);
        if (clean) pack.redactionRules.push(clean);
      });
    }
    if (Array.isArray(data.autoRules)) {
      var autoApi = root && root.ChatSavorAutoRules;
      if (autoApi && typeof autoApi.validateRules === 'function') {
        var autoCheck = autoApi.validateRules(data.autoRules.slice(0, MAX_ITEMS_PER_SECTION));
        if (!autoCheck.ok) errors.push.apply(errors, autoCheck.errors);
        else pack.autoRules = autoCheck.rules;
      } else {
        pack.autoRules = data.autoRules.slice(0, MAX_ITEMS_PER_SECTION).filter(isPlainObject);
      }
    }
    if (Array.isArray(data.customSmartCollections)) {
      pack.customSmartCollections = data.customSmartCollections
        .slice(0, MAX_ITEMS_PER_SECTION)
        .filter(isPlainObject)
        .map(function (c) {
          return {
            id: sanitizeText(c.id || '', 64),
            name: sanitizeText(c.name || '', 60),
            rule: isPlainObject(c.rule) ? c.rule : {}
          };
        })
        .filter(function (c) { return !!c.name; });
    }
    if (Array.isArray(data.customWorkflows)) {
      pack.customWorkflows = data.customWorkflows
        .slice(0, MAX_ITEMS_PER_SECTION)
        .filter(isPlainObject)
        .map(function (w) {
          return {
            id: sanitizeText(w.id || '', 64),
            name: sanitizeText(w.name || '', 60),
            target: sanitizeText(w.target || 'obsidian', 32),
            format: sanitizeText(w.format || '', 24),
            steps: Array.isArray(w.steps) ? w.steps.slice(0, 12).map(function (s) { return sanitizeText(s, 32); }) : []
          };
        })
        .filter(function (w) { return !!w.name; });
    }

    return { ok: errors.length === 0, errors: errors, pack: errors.length === 0 ? pack : null };
  }

  function exportPack(payload) {
    var src = payload || {};
    var candidate = {
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: src.name || 'ChatSavor 生态包',
      description: src.description || '',
      author: src.author || 'local',
      version: src.version || '1.0.0',
      siteRules: Array.isArray(src.siteRules) ? src.siteRules : [],
      templates: isPlainObject(src.templates) ? src.templates : undefined,
      cardThemes: Array.isArray(src.cardThemes) ? src.cardThemes : [],
      redactionRules: Array.isArray(src.redactionRules) ? src.redactionRules : [],
      autoRules: Array.isArray(src.autoRules) ? src.autoRules : [],
      customSmartCollections: Array.isArray(src.customSmartCollections) ? src.customSmartCollections : [],
      customWorkflows: Array.isArray(src.customWorkflows) ? src.customWorkflows : []
    };
    var check = validatePack(candidate);
    if (!check.ok) {
      return { ok: false, errors: check.errors, json: '' };
    }
    return {
      ok: true,
      errors: [],
      filename: (check.pack.name.replace(/[^\w\u4e00-\u9fa5\-]+/g, '_') || 'pack') + '.chatsavor.json',
      pack: check.pack,
      json: JSON.stringify(check.pack, null, 2)
    };
  }

  var BUILTIN_PACKS = [
    {
      id: 'academic-paper',
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: '学术论文归档包',
      description: '章节标题问答排版、隐藏 CoT、学术暖纸主题与按年/平台分目录模板',
      author: 'ChatSavor',
      version: '1.0.0',
      templates: {
        filenameTemplate: 'Academic/{{year}}/{{date}}_{{platform}}_{{title}}',
        frontmatterStyle: 'obsidian',
        defaultTags: 'academic, paper, ai-notes',
        includeQuestion: true,
        questionStyle: 'heading',
        cotMode: 'hide'
      },
      cardThemes: [
        {
          id: 'warm-paper',
          name: '学术暖纸',
          bg: '#f7f3eb',
          surface: '#fffdf8',
          text: '#2d2822',
          muted: '#7a7063',
          accent: '#8b5e34',
          border: '#e5dccb',
          fontFamily: 'Georgia, "Noto Serif SC", serif',
          fontSize: 15,
          radius: 12
        }
      ],
      siteRules: [],
      redactionRules: []
    },
    {
      id: 'dev-code-notes',
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: '程序员代码笔记包',
      description: '折叠思考过程、保留提问卡片，并内置常见内网地址与工号脱敏规则',
      author: 'ChatSavor',
      version: '1.0.0',
      templates: {
        filenameTemplate: 'Dev/{{platform}}/{{date}}_{{title}}',
        frontmatterStyle: 'obsidian',
        defaultTags: 'dev, code, ai-debug',
        includeQuestion: true,
        questionStyle: 'callout',
        cotMode: 'details'
      },
      cardThemes: [
        {
          id: 'slate-terminal',
          name: '极客深空',
          bg: '#0f172a',
          surface: '#1e293b',
          text: '#e2e8f0',
          muted: '#94a3b8',
          accent: '#38bdf8',
          border: '#334155',
          fontFamily: '"JetBrains Mono", "Inter", monospace',
          fontSize: 14,
          radius: 10
        }
      ],
      siteRules: [],
      redactionRules: [
        {
          name: '内网域名',
          pattern: '\\b[a-z0-9\\-]+\\.internal\\.local\\b',
          flags: 'gi',
          placeholder: '[REDACTED_INTERNAL_HOST]'
        }
      ]
    },
    {
      id: 'product-research',
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: '产品调研对比包',
      description: '适合多模型横向评测报告归档，按月归类并默认带来源与标签',
      author: 'ChatSavor',
      version: '1.0.0',
      templates: {
        filenameTemplate: 'Research/{{year}}-{{month}}/{{date}}_{{platform}}_{{title}}',
        frontmatterStyle: 'obsidian',
        defaultTags: 'research, benchmark, compare',
        includeQuestion: true,
        questionStyle: 'callout',
        cotMode: 'callout'
      },
      cardThemes: [],
      siteRules: [],
      redactionRules: []
    },
    {
      id: 'wechat-editorial',
      format: FORMAT_ID,
      schemaVersion: SCHEMA_VERSION,
      name: '公众号长文创作包',
      description: '简洁引用排版、隐藏思考过程，适合排版复制与长图分发',
      author: 'ChatSavor',
      version: '1.0.0',
      templates: {
        filenameTemplate: 'Articles/{{date}}_{{title}}',
        frontmatterStyle: 'hugo',
        defaultTags: 'wechat, article',
        includeQuestion: false,
        questionStyle: 'quote',
        cotMode: 'hide'
      },
      cardThemes: [
        {
          id: 'editorial-clean',
          name: '社论白',
          bg: '#ffffff',
          surface: '#f8fafc',
          text: '#111827',
          muted: '#6b7280',
          accent: '#07c160',
          border: '#e5e7eb',
          fontFamily: '"Noto Sans SC", "Inter", sans-serif',
          fontSize: 15,
          radius: 14
        }
      ],
      siteRules: [],
      redactionRules: []
    }
  ];

  function listBuiltinPacks() {
    return BUILTIN_PACKS.map(function (p) { return JSON.parse(JSON.stringify(p)); });
  }

  function getBuiltinPack(id) {
    var found = BUILTIN_PACKS.find(function (p) { return p.id === id; });
    return found ? JSON.parse(JSON.stringify(found)) : null;
  }

  root.ChatSavorEcoPack = {
    FORMAT_ID: FORMAT_ID,
    SCHEMA_VERSION: SCHEMA_VERSION,
    validatePack: validatePack,
    exportPack: exportPack,
    listBuiltinPacks: listBuiltinPacks,
    getBuiltinPack: getBuiltinPack
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
