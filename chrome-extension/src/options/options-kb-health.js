// ChatSavor v6.3.0 — Options Knowledge Base Health & Tag Governance UI.
// Exposed as globalThis.ChatSavorOptionsKbHealth. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var fetchRecords = ctx.fetchRecords;
    var load = ctx.load;
    var applyTagPatches = ctx.applyTagPatches || null;
    var onCreatePlaceholder = ctx.onCreatePlaceholder || null;
    var message = ctx.message || function () {};
    var confirmFn = typeof ctx.confirm === 'function' ? ctx.confirm : function (msg) {
      return typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(msg) : true;
    };

    var box = $('kbHealthDashboard');
    if (!box) return { refresh: function () {} };

    function renderMetrics(report) {
      var grid = $('kbHealthMetrics');
      if (!grid) return;
      grid.textContent = '';
      var items = [
        {
          label: '总笔记',
          value: report.totalNotes,
          title: '点击查看全部笔记',
          onClick: function () {
            var tab = document.querySelector('[data-kb-tab="notes"]');
            if (tab) tab.click();
          }
        },
        {
          label: '掌握率',
          value: report.masteryPercent + '%',
          title: '点击查看笔记掌握进度',
          onClick: function () {
            var badge = $('readProgressBadge');
            if (badge && badge.scrollIntoView) badge.scrollIntoView({ behavior: 'smooth', block: 'center' });
            message('当前知识库总体掌握率：' + report.masteryPercent + '%。');
          }
        },
        {
          label: '孤立笔记',
          value: report.orphanCount,
          title: '点击打开知识图谱孤立笔记清单',
          onClick: function () {
            var btn = $('knowledgeGraphOrphansBtn');
            var panel = $('kbGraphPanel');
            if (panel) panel.open = true;
            if (btn) btn.click();
            if (btn && btn.scrollIntoView) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        },
        {
          label: '失效双链',
          value: report.brokenLinkCount,
          title: '点击定位失效 [[双链]] 列表',
          onClick: function () {
            var el = $('kbHealthBrokenLinks');
            if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            message(report.brokenLinkCount ? ('共检测到 ' + report.brokenLinkCount + ' 条失效双链，可点击下方「创建占位笔记」修复。') : '当前无失效双链。');
          }
        },
        {
          label: '未打标签',
          value: report.untaggedCount,
          title: '点击触发无标签笔记智能补标',
          onClick: function () {
            var btn = $('kbAutoTagUntaggedBtn');
            if (btn) btn.click();
          }
        },
        {
          label: '待复习 SRS',
          value: report.dueSrsCount,
          title: '点击查看 SRS 复习提示（Alt+Shift+B 打开侧边栏复习）',
          onClick: function () {
            message('今日待复习 SRS 卡片 ' + report.dueSrsCount + ' 张，按 Alt+Shift+B 打开侧边栏「每日回顾 (SRS)」即可开始复习。');
          }
        }
      ];
      items.forEach(function (it) {
        var card = document.createElement('button');
        card.type = 'button';
        card.className = 'kb-health-metric';
        card.title = it.title || '';
        card.style.cssText = 'padding:8px 10px;border:1px solid var(--cs-border);border-radius:8px;background:var(--cs-bg);text-align:center;cursor:pointer;font:inherit;width:100%;';
        var val = document.createElement('div');
        val.style.cssText = 'font-size:16px;font-weight:700;color:var(--cs-text);';
        val.textContent = String(it.value);
        var lab = document.createElement('div');
        lab.style.cssText = 'font-size:11px;color:var(--cs-muted);margin-top:2px;';
        lab.textContent = it.label;
        card.appendChild(val);
        card.appendChild(lab);
        card.addEventListener('click', it.onClick);
        grid.appendChild(card);
      });
    }

    function renderBrokenLinks(broken) {
      var el = $('kbHealthBrokenLinks');
      if (!el) return;
      el.textContent = '';
      if (!broken.length) {
        el.textContent = '✓ 当前无失效 [[双链]]。';
        return;
      }
      broken.slice(0, 12).forEach(function (b) {
        var row = document.createElement('div');
        row.className = 'kb-broken-link-row';
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;font-size:12px;';
        var info = document.createElement('span');
        info.textContent = b.sourceTitle + ' → [[' + b.targetTitle + ']]（未找到目标）';
        row.appendChild(info);
        if (typeof onCreatePlaceholder === 'function') {
          var mkBtn = document.createElement('button');
          mkBtn.type = 'button';
          mkBtn.className = 'btn secondary kb-create-placeholder-btn';
          mkBtn.textContent = '创建占位笔记';
          mkBtn.addEventListener('click', function () {
            Promise.resolve(onCreatePlaceholder(b.targetTitle)).then(function () {
              message('已创建占位笔记「' + b.targetTitle + '」，断链已修复。');
              refresh();
            });
          });
          row.appendChild(mkBtn);
        }
        el.appendChild(row);
      });
    }

    function refresh() {
      var api = root.ChatSavorKbHealth;
      if (!api) return;
      load('chatsavor_srs_state_v1', {}, function (srsMap) {
        fetchRecords({}, function (records) {
          var list = Array.isArray(records) ? records : [];
          var report = api.buildHealthReport(list, srsMap || {});
          renderMetrics(report);
          renderBrokenLinks(report.brokenLinks);
          var tagHint = $('kbHealthTagsSummary');
          if (tagHint) {
            tagHint.textContent = report.tags.length
              ? ('现有标签：' + report.tags.slice(0, 10).map(function (t) { return '#' + t.tag + '(' + t.count + ')'; }).join(' · '))
              : '暂无标签。';
          }
        });
      });
    }

    if ($('kbHealthRefreshBtn')) {
      $('kbHealthRefreshBtn').addEventListener('click', refresh);
    }

    if ($('kbTagRenameBtn')) {
      $('kbTagRenameBtn').addEventListener('click', function () {
        var api = root.ChatSavorKbHealth;
        var from = ($('kbTagRenameFrom') && $('kbTagRenameFrom').value || '').trim();
        var to = ($('kbTagRenameTo') && $('kbTagRenameTo').value || '').trim();
        if (!api || !from || !to) { message('请填写原标签与目标标签名称。'); return; }
        fetchRecords({}, function (records) {
          var patches = api.planTagRename(records || [], from, to);
          if (!patches.length) { message('未找到包含 #' + from + ' 的笔记。'); return; }
          if (!confirmFn('确认将 ' + patches.length + ' 篇笔记中的 #' + from + ' 合并/重命名为 #' + to + '？')) return;
          if (typeof applyTagPatches === 'function') {
            Promise.resolve(applyTagPatches(patches)).then(function () {
              message('已完成标签治理：更新 ' + patches.length + ' 篇笔记。');
              if ($('kbTagRenameFrom')) $('kbTagRenameFrom').value = '';
              if ($('kbTagRenameTo')) $('kbTagRenameTo').value = '';
              refresh();
            });
          }
        });
      });
    }

    if ($('kbAutoTagUntaggedBtn')) {
      $('kbAutoTagUntaggedBtn').addEventListener('click', function () {
        var api = root.ChatSavorKbHealth;
        if (!api || typeof applyTagPatches !== 'function') return;
        fetchRecords({}, function (records) {
          var patches = [];
          (records || []).forEach(function (rec) {
            if (!rec || (Array.isArray(rec.tags) && rec.tags.length)) return;
            var sug = api.recommendTagsForRecord(rec);
            if (sug.length) patches.push({ id: rec.id, tags: sug });
          });
          if (!patches.length) { message('没有需要自动补标签的笔记。'); return; }
          if (!confirmFn('将为 ' + patches.length + ' 篇无标签笔记自动推荐并写入关键词标签，是否继续？')) return;
          Promise.resolve(applyTagPatches(patches)).then(function () {
            message('已为 ' + patches.length + ' 篇无标签笔记写入推荐标签。');
            refresh();
          });
        });
      });
    }

    refresh();
    return { refresh: refresh };
  }

  root.ChatSavorOptionsKbHealth = {
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
