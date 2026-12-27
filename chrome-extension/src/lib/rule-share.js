// ChatSavor — Safe custom site rule sharing (.chatsavor-rule.json) validator (v5.9.0).
// Exposed as globalThis.ChatSavorRuleShare. Zero-dependency, 100% offline.
(function (root) {
  'use strict';

  var HOST_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

  function isSafeSelector(sel) {
    var s = String(sel || '').trim();
    if (!s || s.length > 240) return false;
    if (/[<>]|javascript:|expression\(|url\(/i.test(s)) return false;
    return true;
  }

  function validateRule(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var host = String(raw.hostPattern || '').trim().toLowerCase().replace(/^\*\./, '');
    if (!HOST_RE.test(host)) return null;
    if (!isSafeSelector(raw.responseSelector)) return null;
    var out = {
      hostPattern: host,
      responseSelector: String(raw.responseSelector).trim()
    };
    if (raw.userSelector && isSafeSelector(raw.userSelector)) {
      out.userSelector = String(raw.userSelector).trim();
    }
    if (raw.name) out.name = String(raw.name).trim().slice(0, 60);
    return out;
  }

  function exportRulesJson(rules) {
    var clean = (Array.isArray(rules) ? rules : []).map(validateRule).filter(Boolean);
    return JSON.stringify({
      schema: 'chatsavor-rule/v1',
      exportedAt: new Date().toISOString(),
      count: clean.length,
      rules: clean
    }, null, 2);
  }

  function importRulesJson(rawJson, existingRules) {
    var parsed;
    try {
      parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
    } catch (ignored) {
      return { ok: false, error: 'INVALID_JSON', rules: [], added: 0 };
    }
    var incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed && parsed.rules) ? parsed.rules : []);
    var current = (Array.isArray(existingRules) ? existingRules : []).slice();
    var seen = Object.create(null);
    current.forEach(function (r) {
      if (r && r.hostPattern) seen[String(r.hostPattern).toLowerCase()] = true;
    });
    var added = 0;
    var rejected = 0;
    incoming.forEach(function (raw) {
      var norm = validateRule(raw);
      if (!norm) { rejected += 1; return; }
      if (seen[norm.hostPattern]) return;
      seen[norm.hostPattern] = true;
      current.push(norm);
      added += 1;
    });
    return { ok: true, rules: current, added: added, rejected: rejected };
  }

  root.ChatSavorRuleShare = {
    isSafeSelector: isSafeSelector,
    validateRule: validateRule,
    exportRulesJson: exportRulesJson,
    importRulesJson: importRulesJson
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
