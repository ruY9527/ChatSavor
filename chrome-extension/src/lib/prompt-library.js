// ChatSavor v6.3.0 — Local Prompt Reuse Library.
// 100% offline, zero eval, pure {{var}} template substitution.
// Exposed as globalThis.ChatSavorPromptLibrary.
(function (root) {
  'use strict';

  var STORAGE_KEY = 'chatsavor_prompt_library_v1';

  var BUILTIN_PROMPTS = [
    {
      id: 'builtin-deepen',
      title: '深入拆解关键假设',
      category: '分析',
      body: '针对「{{topic}}」，请列出前序回答中隐含的 3 个关键假设，并逐一给出反例与验证方法。',
      builtin: true
    },
    {
      id: 'builtin-critique',
      title: '红队审校与查漏',
      category: '审校',
      body: '以严格评审视角检查关于「{{topic}}」的结论，指出逻辑漏洞、边界条件与可能过时的信息。',
      builtin: true
    },
    {
      id: 'builtin-action',
      title: '转为可执行清单',
      category: '落地',
      body: '把「{{topic}}」整理为分阶段可执行 Checklist（含前置条件、风险点与验收指标）。',
      builtin: true
    }
  ];

  function normalizePrompt(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var title = String(raw.title || '').trim().slice(0, 60);
    var body = String(raw.body || '').trim().slice(0, 4000);
    if (!title || !body) return null;
    return {
      id: String(raw.id || ('pm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6))),
      title: title,
      category: String(raw.category || '通用').trim().slice(0, 24) || '通用',
      body: body,
      builtin: raw.builtin === true,
      updatedAt: Number(raw.updatedAt) || Date.now()
    };
  }

  function renderPrompt(templateBody, vars) {
    var src = String(templateBody || '');
    var map = vars && typeof vars === 'object' ? vars : {};
    return src.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, function (full, key) {
      if (Object.prototype.hasOwnProperty.call(map, key) && map[key] != null) {
        return String(map[key]);
      }
      return full;
    });
  }

  function searchPrompts(list, query) {
    var arr = Array.isArray(list) ? list : [];
    var q = String(query || '').trim().toLowerCase();
    if (!q) return arr.slice();
    return arr.filter(function (p) {
      if (!p) return false;
      var hay = [p.title, p.category, p.body].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function exportPromptsJson(list) {
    var clean = (Array.isArray(list) ? list : []).map(normalizePrompt).filter(function (p) { return p && !p.builtin; });
    return JSON.stringify({
      schema: 'chatsavor-prompts/v1',
      exportedAt: new Date().toISOString(),
      count: clean.length,
      prompts: clean
    }, null, 2);
  }

  function importPromptsJson(rawJson, existing) {
    var parsed;
    try {
      parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    } catch (ignored) {
      return { ok: false, error: 'INVALID_JSON', prompts: [], added: 0 };
    }
    var incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.prompts) ? parsed.prompts : []);
    var base = (Array.isArray(existing) ? existing : []).map(normalizePrompt).filter(Boolean);
    var seen = Object.create(null);
    base.forEach(function (p) { seen[p.title.toLowerCase()] = true; });
    var added = 0;
    incoming.forEach(function (raw) {
      var item = normalizePrompt(Object.assign({}, raw, { builtin: false }));
      if (!item || seen[item.title.toLowerCase()]) return;
      seen[item.title.toLowerCase()] = true;
      base.push(item);
      added += 1;
    });
    return { ok: true, prompts: base, added: added };
  }

  root.ChatSavorPromptLibrary = {
    STORAGE_KEY: STORAGE_KEY,
    BUILTIN_PROMPTS: BUILTIN_PROMPTS,
    normalizePrompt: normalizePrompt,
    renderPrompt: renderPrompt,
    searchPrompts: searchPrompts,
    exportPromptsJson: exportPromptsJson,
    importPromptsJson: importPromptsJson
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
