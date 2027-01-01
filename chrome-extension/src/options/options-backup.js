// ChatSavor v6.1.0 — Options Onboarding (3-step) & Duplicate Safe Merge UI.
// Exposed as globalThis.ChatSavorOptionsBackup. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  var ONBOARDING_KEY = 'onboardingDismissed';

  function mergeGroupPayload(group) {
    var items = (Array.isArray(group) ? group.slice() : []).sort(function (a, b) {
      return Number(b.timestamp || b.createdAt || 0) - Number(a.timestamp || a.createdAt || 0);
    });
    if (items.length < 2) return null;
    var keeper = items[0];
    var rest = items.slice(1);
    var tagSet = Object.create(null);
    var mergedTags = [];
    var starred = !!keeper.starred;
    items.forEach(function (it) {
      if (it && it.starred) starred = true;
      (Array.isArray(it && it.tags) ? it.tags : []).forEach(function (t) {
        var s = String(t || '').trim();
        if (s && !tagSet[s]) { tagSet[s] = true; mergedTags.push(s); }
      });
    });
    return {
      keeper: keeper,
      removeIds: rest.map(function (r) { return r && r.id; }).filter(Boolean),
      mergedTags: mergedTags,
      starred: starred
    };
  }

  function mountOnboarding(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var load = ctx.load;
    var save = ctx.save;
    var applyPresetById = ctx.applyPresetById || null;
    var message = ctx.message || function () {};

    var card = $('onboardingCard');
    if (!card) return { reopen: function () {} };

    function setVisible(show) {
      card.hidden = !show;
    }

    function dismiss() {
      setVisible(false);
      save(ONBOARDING_KEY, true, function () {
        message('已收起新手引导，可随时点击顶部「新手引导」重新查看。');
      });
    }

    function reopen() {
      setVisible(true);
      save(ONBOARDING_KEY, false, function () {});
    }

    load(ONBOARDING_KEY, false, function (dismissed) {
      setVisible(!dismissed);
    });

    if ($('dismissOnboardingBtn')) {
      $('dismissOnboardingBtn').addEventListener('click', dismiss);
    }
    if ($('reopenOnboardingBtn')) {
      $('reopenOnboardingBtn').addEventListener('click', reopen);
    }
    card.querySelectorAll('[data-onboard-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var presetId = btn.getAttribute('data-onboard-preset');
        if (typeof applyPresetById === 'function' && presetId) {
          applyPresetById(presetId);
        }
      });
    });

    return { reopen: reopen, dismiss: dismiss };
  }

  function renderDuplicateGroups(container, groups, ctx) {
    if (!container) return;
    ctx = ctx || {};
    var onMergeGroup = ctx.onMergeGroup;
    var confirmFn = typeof ctx.confirm === 'function' ? ctx.confirm : function (msg) {
      return typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;
    };

    container.textContent = '';
    if (!Array.isArray(groups) || !groups.length) {
      container.hidden = true;
      return;
    }
    container.hidden = false;

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:12px;';
    var title = document.createElement('strong');
    title.textContent = '重复记录核对（共 ' + groups.length + ' 组 · 需人工确认才会合并）';
    head.appendChild(title);
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn secondary';
    closeBtn.textContent = '收起';
    closeBtn.addEventListener('click', function () { container.hidden = true; });
    head.appendChild(closeBtn);
    container.appendChild(head);

    groups.forEach(function (group, gIdx) {
      var plan = mergeGroupPayload(group);
      if (!plan) return;
      var box = document.createElement('div');
      box.className = 'dup-group-card';
      box.style.cssText = 'border:1px solid var(--cs-border);border-radius:8px;padding:8px 10px;margin-bottom:8px;background:var(--cs-bg);font-size:12px;';

      var gHead = document.createElement('div');
      gHead.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;';
      var gTitle = document.createElement('span');
      gTitle.textContent = '第 ' + (gIdx + 1) + ' 组（' + group.length + ' 条）：' + String(plan.keeper.title || '未命名记录');
      gHead.appendChild(gTitle);

      if (typeof onMergeGroup === 'function') {
        var mergeBtn = document.createElement('button');
        mergeBtn.type = 'button';
        mergeBtn.className = 'btn secondary dup-merge-btn';
        mergeBtn.textContent = '保留最新并合并标签/星标';
        mergeBtn.addEventListener('click', function () {
          var ok = confirmFn('确认保留最新一条记录「' + (plan.keeper.title || '') + '」，合并所有标签与星标，并移除其余 ' + plan.removeIds.length + ' 条旧重复记录？');
          if (!ok) return;
          Promise.resolve(onMergeGroup(plan));
        });
        gHead.appendChild(mergeBtn);
      }
      box.appendChild(gHead);

      group.forEach(function (rec, idx) {
        var row = document.createElement('div');
        row.style.cssText = 'color:var(--cs-muted);padding:2px 0;';
        var len = String(rec.markdown || rec.content || '').length;
        var ts = rec.timestamp ? new Date(rec.timestamp).toISOString().slice(0, 16).replace('T', ' ') : '未知时间';
        var tags = Array.isArray(rec.tags) && rec.tags.length ? (' #' + rec.tags.join(' #')) : '';
        row.textContent = (idx === 0 ? '[最新] ' : '[较旧] ') + ts + ' · ' + len + ' 字' + (rec.starred ? ' · ★星标' : '') + tags;
        box.appendChild(row);
      });

      container.appendChild(box);
    });
  }

  root.ChatSavorOptionsBackup = {
    ONBOARDING_KEY: ONBOARDING_KEY,
    mergeGroupPayload: mergeGroupPayload,
    mountOnboarding: mountOnboarding,
    renderDuplicateGroups: renderDuplicateGroups
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
