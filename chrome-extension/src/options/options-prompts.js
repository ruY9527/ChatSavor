// ChatSavor v6.3.0 — Options Prompt Reuse Library UI.
// Exposed as globalThis.ChatSavorOptionsPrompts. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var load = ctx.load;
    var save = ctx.save;
    var message = ctx.message || function () {};
    var listEl = $('promptLibraryList');
    if (!listEl) return { refresh: function () {} };

    var customPrompts = [];

    function getAll() {
      var api = root.ChatSavorPromptLibrary;
      var builtins = (api && Array.isArray(api.BUILTIN_PROMPTS)) ? api.BUILTIN_PROMPTS : [];
      return builtins.concat(customPrompts);
    }

    function render() {
      var api = root.ChatSavorPromptLibrary;
      var query = ($('promptSearchInput') && $('promptSearchInput').value) || '';
      var items = api ? api.searchPrompts(getAll(), query) : getAll();
      listEl.textContent = '';
      if (!items.length) {
        listEl.textContent = '暂无匹配的 Prompt 模板。';
        return;
      }
      items.forEach(function (p) {
        var row = document.createElement('div');
        row.className = 'prompt-lib-card';
        row.style.cssText = 'border:1px solid var(--cs-border);border-radius:8px;padding:8px 10px;margin-bottom:6px;background:var(--cs-bg);font-size:12px;';
        var head = document.createElement('div');
        head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
        var title = document.createElement('strong');
        title.textContent = p.title + ' · ' + (p.category || '通用') + (p.builtin ? '（内置）' : '');
        head.appendChild(title);
        var actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:6px;';
        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn secondary prompt-copy-btn';
        copyBtn.textContent = '复制模板';
        copyBtn.addEventListener('click', function () {
          if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(p.body).then(function () { message('已复制 Prompt 模板：' + p.title); }).catch(function () {});
          }
        });
        actions.appendChild(copyBtn);
        if (!p.builtin) {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn secondary prompt-del-btn';
          delBtn.textContent = '删除';
          delBtn.addEventListener('click', function () {
            customPrompts = customPrompts.filter(function (c) { return c.id !== p.id; });
            save(api.STORAGE_KEY, customPrompts, function () {
              render();
              message('已删除模板「' + p.title + '」。');
            });
          });
          actions.appendChild(delBtn);
        }
        head.appendChild(actions);
        row.appendChild(head);
        var body = document.createElement('div');
        body.style.cssText = 'color:var(--cs-muted);margin-top:4px;white-space:pre-wrap;';
        body.textContent = p.body;
        row.appendChild(body);
        listEl.appendChild(row);
      });
    }

    function refresh() {
      var api = root.ChatSavorPromptLibrary;
      if (!api) return;
      load(api.STORAGE_KEY, [], function (saved) {
        customPrompts = Array.isArray(saved) ? saved.map(api.normalizePrompt).filter(Boolean) : [];
        render();
      });
    }

    if ($('addPromptBtn')) {
      $('addPromptBtn').addEventListener('click', function () {
        var api = root.ChatSavorPromptLibrary;
        if (!api) return;
        var title = ($('promptTitleInput') && $('promptTitleInput').value || '').trim();
        var category = ($('promptCategoryInput') && $('promptCategoryInput').value || '').trim() || '通用';
        var body = ($('promptBodyInput') && $('promptBodyInput').value || '').trim();
        var item = api.normalizePrompt({ title: title, category: category, body: body, builtin: false });
        if (!item) { message('请填写模板标题与内容。'); return; }
        customPrompts.push(item);
        save(api.STORAGE_KEY, customPrompts, function () {
          if ($('promptTitleInput')) $('promptTitleInput').value = '';
          if ($('promptBodyInput')) $('promptBodyInput').value = '';
          render();
          message('已收藏 Prompt 模板「' + item.title + '」。');
        });
      });
    }
    if ($('promptSearchInput')) {
      $('promptSearchInput').addEventListener('input', render);
    }

    refresh();
    return { refresh: refresh, getCustomPrompts: function () { return customPrompts.slice(); } };
  }

  root.ChatSavorOptionsPrompts = {
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
