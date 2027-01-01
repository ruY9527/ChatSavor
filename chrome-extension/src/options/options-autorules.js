// ChatSavor v6.2.0 — Options Auto-Rules Preset Template Library UI.
// Exposed as globalThis.ChatSavorOptionsAutoRules. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  function mountPresets(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var box = $('autoRulePresetTemplates');
    var getRules = ctx.getRules || function () { return []; };
    var setRules = ctx.setRules || function () {};
    var message = ctx.message || function () {};
    var api = root.ChatSavorAutoRules;
    if (!box || !api || typeof api.listPresetTemplates !== 'function') return;

    box.textContent = '';
    var templates = api.listPresetTemplates();
    templates.forEach(function (tpl) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn secondary auto-rule-tpl-btn';
      btn.dataset.templateId = tpl.id;
      btn.textContent = '＋ ' + tpl.name;
      btn.addEventListener('click', function () {
        var current = (getRules() || []).slice();
        if (current.some(function (r) { return r && r.id === tpl.id; })) {
          message('规则模板「' + tpl.name + '」已存在，无需重复载入。');
          return;
        }
        current.push(tpl);
        setRules(current, function () {
          message('已载入规则模板「' + tpl.name + '」并启用。');
        });
      });
      box.appendChild(btn);
    });
  }

  root.ChatSavorOptionsAutoRules = {
    mountPresets: mountPresets
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
