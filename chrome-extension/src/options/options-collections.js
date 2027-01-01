// ChatSavor v6.1.0 — Options Smart Collections Workbench UI.
// Exposed as globalThis.ChatSavorOptionsCollections. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  var STORAGE_KEY = 'customSmartCollections';

  function sanitizeId(name) {
    return 'custom-' + String(name || 'col').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').slice(0, 24) + '-' + Date.now().toString(36);
  }

  function safeFilename(name, ext) {
    var base = String(name || 'smart-collection').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'smart-collection';
    return base + '.' + ext;
  }

  function normalizeCollection(raw) {
    var sc = root.ChatSavorSmartCollections;
    if (!raw || typeof raw !== 'object') return null;
    var name = String(raw.name || '').trim().slice(0, 60);
    if (!name) return null;
    return {
      id: String(raw.id || sanitizeId(name)),
      name: name,
      builtin: raw.builtin === true,
      rule: sc && typeof sc.normalizeRule === 'function' ? sc.normalizeRule(raw.rule || {}) : (raw.rule || {})
    };
  }

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var load = ctx.load;
    var save = ctx.save;
    var fetchRecords = ctx.fetchRecords;
    var downloadBlob = ctx.downloadBlob;
    var message = ctx.message || function () {};
    var openPreview = ctx.openPreview || null;

    var panel = $('kbSmartCollectionsPanel');
    var listEl = $('smartCollectionsList');
    var previewEl = $('smartCollectionPreview');
    if (!panel || !listEl) return { refresh: function () {} };

    var customCollections = [];
    var cachedRecords = [];
    var cachedSrsMap = {};
    var editingId = '';
    var activeCollectionId = '';

    function getAllCollections() {
      var sc = root.ChatSavorSmartCollections;
      var builtins = (sc && Array.isArray(sc.BUILTIN_COLLECTIONS) ? sc.BUILTIN_COLLECTIONS : []).map(function (c) {
        return { id: c.id, name: c.name, builtin: true, rule: c.rule };
      });
      return builtins.concat(customCollections.map(normalizeCollection).filter(Boolean));
    }

    function summarizeRule(rule) {
      var r = rule || {};
      var parts = [];
      if (r.days > 0) parts.push('近 ' + r.days + ' 天');
      if (r.platform) parts.push('平台:' + r.platform);
      if (r.tag) parts.push('标签:#' + r.tag);
      if (r.readStatus) parts.push('状态:' + r.readStatus);
      if (r.starredOnly) parts.push('仅星标');
      if (r.srsHardOnly) parts.push('SRS生疏');
      if (r.hasFormula) parts.push('含公式');
      if (r.hasCode) parts.push('含代码');
      if (r.hasImages) parts.push('含图片');
      if (r.keyword) parts.push('关键词:' + r.keyword);
      return parts.length ? parts.join(' · ') : '全部本地笔记';
    }

    function exportCollection(col, format) {
      var sc = root.ChatSavorSmartCollections;
      if (!sc || !col) return;
      var matched = sc.filterRecords(cachedRecords, col.rule, { srsMap: cachedSrsMap });
      if (!matched.length) {
        message('当前专题「' + col.name + '」暂无匹配笔记，无法导出。');
        return;
      }
      if (format === 'md') {
        var md = sc.buildCollectionMarkdown(col.name, matched);
        downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), safeFilename(col.name, 'md'));
        message('已导出专题 Markdown（' + matched.length + ' 篇）。');
        return;
      }
      if (format === 'html') {
        var html = sc.buildCollectionHtml(col.name, matched);
        downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), safeFilename(col.name, 'html'));
        message('已导出富排版离线知识册 HTML（' + matched.length + ' 篇）。');
        return;
      }
      if (format === 'epub') {
        var epub = root.ChatSavorEpub;
        if (!epub || typeof epub.buildEpub !== 'function') {
          message('EPUB 模块未加载。');
          return;
        }
        var combinedMd = sc.buildCollectionMarkdown(col.name, matched);
        var blob = epub.buildEpub(combinedMd, { title: col.name, platform: 'ChatSavor 智能专题' });
        downloadBlob(blob, safeFilename(col.name, 'epub'));
        message('已导出专题 EPUB 电子书（' + matched.length + ' 篇）。');
        return;
      }
      if (format === 'zip') {
        var zipApi = root.ChatSavorZip;
        if (!zipApi || typeof zipApi.pack !== 'function' || typeof sc.buildCollectionZipEntries !== 'function') {
          message('ZIP 打包模块未加载。');
          return;
        }
        var entries = sc.buildCollectionZipEntries(col.name, matched);
        var zipBlob = zipApi.pack(entries, 'application/zip');
        downloadBlob(zipBlob, safeFilename(col.name, 'zip'));
        message('已打包专题 ZIP（含目录索引 + ' + matched.length + ' 篇笔记）。');
      }
    }

    function renderPreview(col, matched) {
      if (!previewEl) return;
      previewEl.textContent = '';
      if (!col) {
        previewEl.hidden = true;
        return;
      }
      previewEl.hidden = false;
      var head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;';
      var title = document.createElement('strong');
      title.textContent = '专题预览：' + col.name + '（共 ' + matched.length + ' 篇）';
      head.appendChild(title);
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn secondary';
      closeBtn.textContent = '收起预览';
      closeBtn.addEventListener('click', function () {
        activeCollectionId = '';
        previewEl.hidden = true;
      });
      head.appendChild(closeBtn);
      previewEl.appendChild(head);

      if (!matched.length) {
        var empty = document.createElement('div');
        empty.style.cssText = 'font-size:12px;color:var(--cs-muted);';
        empty.textContent = '当前规则下暂无匹配的本地笔记。';
        previewEl.appendChild(empty);
        return;
      }

      matched.slice(0, 20).forEach(function (rec, idx) {
        var row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;font-size:12px;';
        var info = document.createElement('span');
        info.textContent = (idx + 1) + '. ' + String(rec.title || '未命名笔记') + (rec.platform ? ' · ' + rec.platform : '');
        row.appendChild(info);
        if (typeof openPreview === 'function') {
          var viewBtn = document.createElement('button');
          viewBtn.type = 'button';
          viewBtn.className = 'btn secondary';
          viewBtn.textContent = '二次预览';
          viewBtn.addEventListener('click', function () { openPreview(rec); });
          row.appendChild(viewBtn);
        }
        previewEl.appendChild(row);
      });
      if (matched.length > 20) {
        var more = document.createElement('div');
        more.style.cssText = 'font-size:11.5px;color:var(--cs-muted);margin-top:4px;';
        more.textContent = '仅预览前 20 篇，导出将包含全部 ' + matched.length + ' 篇。';
        previewEl.appendChild(more);
      }
    }

    function fillFormForEdit(col) {
      var r = col.rule || {};
      editingId = col.id;
      if ($('scName')) $('scName').value = col.name || '';
      if ($('scDays')) $('scDays').value = r.days > 0 ? String(r.days) : '';
      if ($('scPlatform')) $('scPlatform').value = r.platform || '';
      if ($('scTag')) $('scTag').value = r.tag || '';
      if ($('scKeyword')) $('scKeyword').value = r.keyword || '';
      if ($('scReadStatus')) $('scReadStatus').value = r.readStatus || '';
      if ($('scStarredOnly')) $('scStarredOnly').checked = !!r.starredOnly;
      if ($('scHasFormula')) $('scHasFormula').checked = !!r.hasFormula;
      if ($('scHasCode')) $('scHasCode').checked = !!r.hasCode;
      if ($('scHasImages')) $('scHasImages').checked = !!r.hasImages;
      if ($('saveSmartCollectionBtn')) $('saveSmartCollectionBtn').textContent = '保存修改';
      if ($('cancelSmartCollectionBtn')) $('cancelSmartCollectionBtn').hidden = false;
    }

    function resetForm() {
      editingId = '';
      ['scName', 'scDays', 'scPlatform', 'scTag', 'scKeyword', 'scReadStatus'].forEach(function (id) {
        if ($(id)) $(id).value = '';
      });
      ['scStarredOnly', 'scHasFormula', 'scHasCode', 'scHasImages'].forEach(function (id) {
        if ($(id)) $(id).checked = false;
      });
      if ($('saveSmartCollectionBtn')) $('saveSmartCollectionBtn').textContent = '新增自定义专题';
      if ($('cancelSmartCollectionBtn')) $('cancelSmartCollectionBtn').hidden = true;
    }

    function renderList() {
      var sc = root.ChatSavorSmartCollections;
      listEl.textContent = '';
      var all = getAllCollections();
      if ($('smartCollectionsCountBadge')) $('smartCollectionsCountBadge').textContent = all.length + ' 个专题';

      all.forEach(function (col) {
        var matched = sc ? sc.filterRecords(cachedRecords, col.rule, { srsMap: cachedSrsMap }) : [];
        var card = document.createElement('div');
        card.className = 'sc-card';
        card.dataset.collectionId = col.id;
        card.style.cssText = 'border:1px solid var(--cs-border);border-radius:10px;padding:10px 12px;background:var(--cs-bg);margin-bottom:8px;';

        var top = document.createElement('div');
        top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
        var left = document.createElement('div');
        var title = document.createElement('strong');
        title.textContent = col.name;
        var badge = document.createElement('span');
        badge.className = 'platform-badge';
        badge.style.marginLeft = '6px';
        badge.textContent = matched.length + ' 篇';
        var tag = document.createElement('span');
        tag.style.cssText = 'font-size:11px;color:var(--cs-muted);margin-left:6px;';
        tag.textContent = col.builtin ? '内置' : '自定义';
        left.appendChild(title);
        left.appendChild(badge);
        left.appendChild(tag);
        top.appendChild(left);

        var actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';

        function makeBtn(label, cls, handler) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn secondary ' + cls;
          btn.textContent = label;
          btn.addEventListener('click', handler);
          return btn;
        }

        actions.appendChild(makeBtn('预览', 'sc-btn-preview', function () {
          activeCollectionId = col.id;
          renderPreview(col, matched);
        }));
        actions.appendChild(makeBtn('.md', 'sc-btn-md', function () { exportCollection(col, 'md'); }));
        actions.appendChild(makeBtn('富排版 .html', 'sc-btn-html', function () { exportCollection(col, 'html'); }));
        actions.appendChild(makeBtn('.epub', 'sc-btn-epub', function () { exportCollection(col, 'epub'); }));
        actions.appendChild(makeBtn('.zip', 'sc-btn-zip', function () { exportCollection(col, 'zip'); }));

        if (!col.builtin) {
          actions.appendChild(makeBtn('编辑', 'sc-btn-edit', function () { fillFormForEdit(col); }));
          actions.appendChild(makeBtn('删除', 'sc-btn-delete', function () {
            customCollections = customCollections.filter(function (c) { return c.id !== col.id; });
            save(STORAGE_KEY, customCollections, function () {
              if (activeCollectionId === col.id) {
                activeCollectionId = '';
                renderPreview(null, []);
              }
              renderList();
              message('已删除自定义专题「' + col.name + '」。');
            });
          }));
        }

        top.appendChild(actions);
        card.appendChild(top);

        var desc = document.createElement('div');
        desc.style.cssText = 'font-size:11.5px;color:var(--cs-muted);margin-top:4px;';
        desc.textContent = '规则：' + summarizeRule(col.rule);
        card.appendChild(desc);
        listEl.appendChild(card);

        if (activeCollectionId === col.id) {
          renderPreview(col, matched);
        }
      });
    }

    function refresh() {
      load(STORAGE_KEY, [], function (saved) {
        customCollections = Array.isArray(saved) ? saved.map(normalizeCollection).filter(Boolean) : [];
        load('chatsavor_srs_state_v1', {}, function (srsMap) {
          cachedSrsMap = srsMap && typeof srsMap === 'object' ? srsMap : {};
          fetchRecords({}, function (records) {
            cachedRecords = Array.isArray(records) ? records : [];
            renderList();
          });
        });
      });
    }

    if ($('saveSmartCollectionBtn')) {
      $('saveSmartCollectionBtn').addEventListener('click', function () {
        var name = ($('scName') && $('scName').value || '').trim();
        if (!name) {
          message('请输入专题合集名称。');
          return;
        }
        var sc = root.ChatSavorSmartCollections;
        var rule = {
          days: Number($('scDays') && $('scDays').value || 0) || 0,
          platform: ($('scPlatform') && $('scPlatform').value || '').trim(),
          tag: ($('scTag') && $('scTag').value || '').trim(),
          keyword: ($('scKeyword') && $('scKeyword').value || '').trim(),
          readStatus: ($('scReadStatus') && $('scReadStatus').value || '').trim(),
          starredOnly: !!($('scStarredOnly') && $('scStarredOnly').checked),
          hasFormula: !!($('scHasFormula') && $('scHasFormula').checked),
          hasCode: !!($('scHasCode') && $('scHasCode').checked),
          hasImages: !!($('scHasImages') && $('scHasImages').checked)
        };
        var item = normalizeCollection({
          id: editingId || sanitizeId(name),
          name: name,
          builtin: false,
          rule: sc && typeof sc.normalizeRule === 'function' ? sc.normalizeRule(rule) : rule
        });
        if (!item) return;
        if (editingId) {
          customCollections = customCollections.map(function (c) { return c.id === editingId ? item : c; });
        } else {
          customCollections.push(item);
        }
        save(STORAGE_KEY, customCollections, function () {
          var wasEdit = !!editingId;
          resetForm();
          renderList();
          message((wasEdit ? '已更新' : '已新增') + '自定义专题「' + item.name + '」。');
        });
      });
    }

    if ($('cancelSmartCollectionBtn')) {
      $('cancelSmartCollectionBtn').addEventListener('click', resetForm);
    }
    if ($('refreshSmartCollectionsBtn')) {
      $('refreshSmartCollectionsBtn').addEventListener('click', refresh);
    }

    refresh();
    return { refresh: refresh, getCustomCollections: function () { return customCollections.slice(); } };
  }

  root.ChatSavorOptionsCollections = {
    STORAGE_KEY: STORAGE_KEY,
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
