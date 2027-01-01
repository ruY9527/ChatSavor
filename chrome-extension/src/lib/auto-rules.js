// ChatSavor v3.0.0 — Declarative export automation rules engine (zero eval, offline-first).
// Exposed as globalThis.ChatSavorAutoRules.
(function (root) {
  'use strict';

  var FORBIDDEN_KEYS = { __proto__: true, constructor: true, prototype: true, script: true, code: true, eval: true };
  var MAX_RULES = 50;

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function hasForbiddenKey(obj, depth) {
    if (depth > 5 || !obj || typeof obj !== 'object') return false;
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (FORBIDDEN_KEYS[k.toLowerCase()]) return true;
      if (hasForbiddenKey(obj[k], depth + 1)) return true;
    }
    return false;
  }

  function sanitizeText(v, maxLen) {
    return String(v == null ? '' : v).replace(/[\x00-\x1f]/g, '').trim().slice(0, maxLen || 120);
  }

  function sanitizeSubDir(v) {
    var raw = String(v == null ? '' : v).replace(/\\/g, '/').trim();
    if (!raw) return '';
    return raw.split('/').map(function (seg) {
      var clean = seg.replace(/[<>:"|?*\x00-\x1f]/g, '').trim();
      if (!clean || clean === '.' || clean === '..') return '';
      return clean;
    }).filter(Boolean).join('/');
  }

  function normalizeStringArray(arr, limit, maxLen) {
    if (!Array.isArray(arr)) return [];
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < arr.length && out.length < (limit || 20); i++) {
      var s = sanitizeText(arr[i], maxLen || 60);
      if (!s) continue;
      var k = s.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      out.push(s);
    }
    return out;
  }

  function validateRule(rawRule) {
    if (!isPlainObject(rawRule)) return { ok: false, error: '规则必须是对象', rule: null };
    if (hasForbiddenKey(rawRule, 0)) return { ok: false, error: '规则包含不允许的字段', rule: null };

    var id = sanitizeText(rawRule.id || ('rule_' + Date.now()), 64).replace(/[^a-zA-Z0-9_\-]/g, '-');
    var name = sanitizeText(rawRule.name, 80);
    if (!name) return { ok: false, error: '规则名称不能为空', rule: null };

    var whenRaw = isPlainObject(rawRule.when) ? rawRule.when : {};
    var thenRaw = isPlainObject(rawRule.then) ? rawRule.then : {};
    if (thenRaw.subDir != null && /\.\./.test(String(thenRaw.subDir))) {
      return { ok: false, error: 'subDir 不允许包含 .. 路径穿越', rule: null };
    }

    var rule = {
      id: id,
      name: name,
      enabled: rawRule.enabled !== false,
      priority: Number.isFinite(Number(rawRule.priority)) ? Math.max(-1000, Math.min(1000, Math.round(Number(rawRule.priority)))) : 0,
      when: {
        platform: normalizeStringArray(whenRaw.platform, 20, 40).map(function (p) { return p.toLowerCase(); }),
        hasMath: typeof whenRaw.hasMath === 'boolean' ? whenRaw.hasMath : null,
        hasCode: typeof whenRaw.hasCode === 'boolean' ? whenRaw.hasCode : null,
        hasImage: typeof whenRaw.hasImage === 'boolean' ? whenRaw.hasImage : null,
        minChars: Number.isFinite(Number(whenRaw.minChars)) && Number(whenRaw.minChars) > 0 ? Math.round(Number(whenRaw.minChars)) : 0,
        keywords: normalizeStringArray(whenRaw.keywords, 20, 60),
        tags: normalizeStringArray(whenRaw.tags, 20, 40).map(function (t) { return t.toLowerCase(); })
      },
      then: {
        presetId: sanitizeText(thenRaw.presetId, 48),
        vaultProfileId: sanitizeText(thenRaw.vaultProfileId, 64),
        subDir: sanitizeSubDir(thenRaw.subDir),
        addTags: normalizeStringArray(thenRaw.addTags, 20, 40),
        forceRedaction: thenRaw.forceRedaction === true,
        attachAudit: thenRaw.attachAudit === true
      }
    };
    return { ok: true, error: '', rule: rule };
  }

  function validateRules(list) {
    if (!Array.isArray(list)) return { ok: false, errors: ['规则列表必须是数组'], rules: [] };
    var errors = [];
    var rules = [];
    list.slice(0, MAX_RULES).forEach(function (item, idx) {
      var res = validateRule(item);
      if (res.ok) rules.push(res.rule);
      else errors.push('rules[' + idx + ']: ' + res.error);
    });
    return { ok: errors.length === 0, errors: errors, rules: rules };
  }

  function ruleMatchesContext(rule, ctx) {
    if (!rule || !rule.enabled) return false;
    var w = rule.when || {};
    var c = ctx || {};
    var platform = String(c.platform || c.platformId || '').toLowerCase();
    var md = String(c.markdown || '');
    var lowerMd = md.toLowerCase();
    var chars = typeof c.chars === 'number' ? c.chars : md.length;
    var hasCode = typeof c.hasCode === 'boolean' ? c.hasCode : /```|~~~/.test(md);
    var hasMath = typeof c.hasMath === 'boolean' ? c.hasMath : /\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\[|\\\(|\\begin\{/.test(md);
    var hasImage = typeof c.hasImage === 'boolean' ? c.hasImage : /!\[[^\]]*\]\(/.test(md);
    var ctxTags = Array.isArray(c.tags) ? c.tags.map(function (t) { return String(t).toLowerCase(); }) : [];

    if (w.platform && w.platform.length && w.platform.indexOf(platform) === -1) return false;
    if (typeof w.hasMath === 'boolean' && w.hasMath !== hasMath) return false;
    if (typeof w.hasCode === 'boolean' && w.hasCode !== hasCode) return false;
    if (typeof w.hasImage === 'boolean' && w.hasImage !== hasImage) return false;
    if (w.minChars > 0 && chars < w.minChars) return false;
    if (w.keywords && w.keywords.length) {
      var anyKw = w.keywords.some(function (kw) { return lowerMd.indexOf(kw.toLowerCase()) !== -1; });
      if (!anyKw) return false;
    }
    if (w.tags && w.tags.length) {
      var anyTag = w.tags.some(function (t) { return ctxTags.indexOf(t) !== -1; });
      if (!anyTag) return false;
    }
    return true;
  }

  function matchRules(context, rules) {
    var list = Array.isArray(rules) ? rules : [];
    return list
      .filter(function (r) { return ruleMatchesContext(r, context); })
      .sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });
  }

  function resolveActions(matchedRules) {
    var merged = {
      presetId: '',
      vaultProfileId: '',
      subDir: '',
      addTags: [],
      forceRedaction: false,
      attachAudit: false,
      matchedIds: [],
      matchedNames: []
    };
    var seenTags = Object.create(null);
    var sorted = (Array.isArray(matchedRules) ? matchedRules.slice() : []).sort(function (a, b) {
      return (b.priority || 0) - (a.priority || 0);
    });
    sorted.forEach(function (r) {
      if (!r || !r.then) return;
      merged.matchedIds.push(r.id);
      merged.matchedNames.push(r.name);
      var t = r.then;
      if (!merged.presetId && t.presetId) merged.presetId = t.presetId;
      if (!merged.vaultProfileId && t.vaultProfileId) merged.vaultProfileId = t.vaultProfileId;
      if (!merged.subDir && t.subDir) merged.subDir = t.subDir;
      if (t.forceRedaction) merged.forceRedaction = true;
      if (t.attachAudit) merged.attachAudit = true;
      if (Array.isArray(t.addTags)) {
        t.addTags.forEach(function (tag) {
          var key = String(tag).toLowerCase();
          if (tag && !seenTags[key]) {
            seenTags[key] = true;
            merged.addTags.push(tag);
          }
        });
      }
    });
    return merged;
  }

  function simulateRules(records, rules) {
    var list = Array.isArray(records) ? records : [];
    var hits = [];
    list.forEach(function (rec, idx) {
      var matched = matchRules(rec, rules);
      if (matched.length) {
        hits.push({
          index: idx,
          id: rec && rec.id || String(idx),
          title: (rec && rec.title) || '未命名对话',
          matchedRules: matched.map(function (r) { return r.name; }),
          actions: resolveActions(matched)
        });
      }
    });
    return { totalRecords: list.length, hitCount: hits.length, hits: hits };
  }

  var BUILTIN_EXAMPLE_RULES = [
    {
      id: 'example-deepseek-academic',
      name: 'DeepSeek 公式对话归档至 Papers',
      enabled: false,
      priority: 100,
      when: { platform: ['deepseek'], hasMath: true, minChars: 200, keywords: [], tags: [] },
      then: { presetId: 'academic', subDir: 'Papers', addTags: ['paper', 'math'], forceRedaction: false, attachAudit: false }
    },
    {
      id: 'example-secret-audit',
      name: '含密钥或内网字样强制脱敏并附审计',
      enabled: false,
      priority: 200,
      when: { platform: [], keywords: ['api_key', 'password', 'secret', 'internal.local'], tags: [] },
      then: { forceRedaction: true, attachAudit: true, addTags: ['redacted'] }
    }
  ];

  var PRESET_RULE_TEMPLATES = [
    {
      id: 'tpl-code-vault',
      name: '含代码自动归入 Notes/Code',
      enabled: true,
      priority: 80,
      when: { platform: [], hasCode: true, keywords: [], tags: [] },
      then: { subDir: 'Notes/Code', addTags: ['code'] }
    },
    {
      id: 'tpl-math-academic',
      name: '含公式自动打 #math 并切学术预设',
      enabled: true,
      priority: 90,
      when: { platform: [], hasMath: true, keywords: [], tags: [] },
      then: { presetId: 'academic', subDir: 'Papers', addTags: ['math', 'paper'] }
    },
    {
      id: 'tpl-secret-redact',
      name: '含密钥或内网字样强制脱敏并附审计',
      enabled: true,
      priority: 200,
      when: { platform: [], keywords: ['api_key', 'password', 'secret', 'sk-', 'internal.local'], tags: [] },
      then: { forceRedaction: true, attachAudit: true, addTags: ['redacted'] }
    },
    {
      id: 'tpl-long-readlater',
      name: '超长对话 (>5000字) 自动标记待读',
      enabled: true,
      priority: 50,
      when: { platform: [], minChars: 5000, keywords: [], tags: [] },
      then: { subDir: 'Reading', addTags: ['deep-dive', 'read-later'] }
    },
    {
      id: 'tpl-deepseek-research',
      name: 'DeepSeek 深度回复归档 Research',
      enabled: true,
      priority: 70,
      when: { platform: ['deepseek'], minChars: 800, keywords: [], tags: [] },
      then: { subDir: 'Research/DeepSeek', addTags: ['deepseek'] }
    },
    {
      id: 'tpl-image-assets',
      name: '含图片回复归入 AssetsNotes',
      enabled: true,
      priority: 40,
      when: { platform: [], hasImage: true, keywords: [], tags: [] },
      then: { subDir: 'AssetsNotes', addTags: ['has-image'] }
    }
  ];

  function listExampleRules() {
    return JSON.parse(JSON.stringify(BUILTIN_EXAMPLE_RULES));
  }

  function listPresetTemplates() {
    return JSON.parse(JSON.stringify(PRESET_RULE_TEMPLATES));
  }

  root.ChatSavorAutoRules = {
    validateRule: validateRule,
    validateRules: validateRules,
    matchRules: matchRules,
    resolveActions: resolveActions,
    simulateRules: simulateRules,
    listExampleRules: listExampleRules,
    listPresetTemplates: listPresetTemplates
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
