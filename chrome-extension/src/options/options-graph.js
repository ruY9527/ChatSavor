// ChatSavor v6.1.0 — Options Knowledge Graph 2.0 interactive panel.
// Exposed as globalThis.ChatSavorOptionsGraph. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  function sanitizeSvg(rawSvg) {
    return String(rawSvg || '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\b(href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
  }

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var fetchRecords = ctx.fetchRecords;
    var message = ctx.message || function () {};
    var openPreview = ctx.openPreview || null;
    var onAddTag = ctx.onAddTag || null;
    var onInsertLink = ctx.onInsertLink || null;
    var onFilterByQuery = ctx.onFilterByQuery || null;

    var renderBtn = $('renderKnowledgeGraph');
    var view = $('knowledgeGraphView');
    if (!renderBtn || !view) return { render: function () {} };

    var lastRecords = [];
    var lastBacklinks = { outgoing: Object.create(null), incoming: Object.create(null) };
    var showingOrphans = false;

    function buildClusterLookup(records) {
      var kg = root.ChatSavorKnowledgeGraph;
      var map = Object.create(null);
      if (!kg || typeof kg.clusterByTopic !== 'function') return map;
      var clusters = kg.clusterByTopic(records || []);
      Object.keys(clusters).forEach(function (topic) {
        (clusters[topic] || []).forEach(function (item) {
          map['note:' + item.id] = topic;
        });
      });
      return map;
    }

    function renderNodeDetail(nodeEl) {
      var detail = $('knowledgeGraphDetail');
      if (!detail || !nodeEl) return;
      var nodeId = nodeEl.getAttribute('data-id') || '';
      var nodeType = nodeEl.getAttribute('data-type') || '';
      var nodeLabel = nodeEl.getAttribute('data-label') || nodeId;
      var nodeCluster = nodeEl.getAttribute('data-cluster') || '';
      detail.textContent = '';
      detail.hidden = false;

      var head = document.createElement('div');
      head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;';
      var title = document.createElement('strong');
      title.textContent = '[' + (nodeType === 'note' ? '笔记' : nodeType === 'tag' ? '标签' : '平台') + '] ' + nodeLabel;
      head.appendChild(title);
      if (nodeCluster) {
        var clusterPill = document.createElement('span');
        clusterPill.className = 'platform-badge';
        clusterPill.textContent = '主题：' + nodeCluster;
        head.appendChild(clusterPill);
      }
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn secondary';
      closeBtn.textContent = '关闭';
      closeBtn.addEventListener('click', function () { detail.hidden = true; });
      head.appendChild(closeBtn);
      detail.appendChild(head);

      if (nodeType === 'note') {
        var recId = nodeId.replace(/^note:/, '');
        var rec = lastRecords.find(function (r, idx) { return String((r && r.id) || idx) === recId; });
        if (!rec) {
          var miss = document.createElement('div');
          miss.textContent = '未找到对应历史记录详情。';
          detail.appendChild(miss);
          return;
        }
        var meta = document.createElement('div');
        meta.style.cssText = 'font-size:12px;color:var(--cs-muted);margin-bottom:6px;';
        meta.textContent = '平台：' + (rec.platform || 'AI') + ' · 标签：' + ((rec.tags && rec.tags.length) ? rec.tags.join(', ') : '无标签');
        detail.appendChild(meta);

        var outLinks = (lastBacklinks.outgoing && lastBacklinks.outgoing[recId]) || [];
        var inLinks = (lastBacklinks.incoming && lastBacklinks.incoming[recId]) || [];
        var linkLine = document.createElement('div');
        linkLine.style.cssText = 'font-size:12px;color:var(--cs-muted);margin-bottom:8px;';
        linkLine.textContent = '出链 ' + outLinks.length + ' · 入链 ' + inLinks.length +
          (inLinks.length ? ('（被引用：' + inLinks.slice(0, 3).map(function (x) { return x.title; }).join('、') + '）') : '');
        detail.appendChild(linkLine);

        var actions = document.createElement('div');
        actions.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;';
        if (typeof openPreview === 'function') {
          var previewBtn = document.createElement('button');
          previewBtn.type = 'button';
          previewBtn.className = 'btn secondary kg-detail-preview';
          previewBtn.textContent = '二次预览';
          previewBtn.addEventListener('click', function () { openPreview(rec); });
          actions.appendChild(previewBtn);
        }
        if (typeof onAddTag === 'function') {
          var tagInput = document.createElement('input');
          tagInput.type = 'text';
          tagInput.className = 'kg-detail-tag-input';
          tagInput.placeholder = '补打标签（如：算法）';
          tagInput.style.cssText = 'max-width:150px;font-size:12px;';
          var tagBtn = document.createElement('button');
          tagBtn.type = 'button';
          tagBtn.className = 'btn secondary kg-detail-tag-btn';
          tagBtn.textContent = '＋添加标签';
          tagBtn.addEventListener('click', function () {
            var val = tagInput.value.trim();
            if (!val) return;
            Promise.resolve(onAddTag(rec, val)).then(function () {
              tagInput.value = '';
              message('已为「' + (rec.title || '笔记') + '」添加标签 #' + val);
              render();
            });
          });
          actions.appendChild(tagInput);
          actions.appendChild(tagBtn);
        }
        detail.appendChild(actions);

        var kg = root.ChatSavorKnowledgeGraph;
        if (kg && typeof kg.suggestWikilinks === 'function' && typeof onInsertLink === 'function') {
          var suggestions = kg.suggestWikilinks(rec, lastRecords, { limit: 3 });
          if (suggestions && suggestions.length) {
            var sugBox = document.createElement('div');
            sugBox.className = 'kg-wikilink-suggestions';
            sugBox.style.cssText = 'margin-top:8px;padding-top:8px;border-top:1px dashed var(--cs-border);display:flex;gap:6px;flex-wrap:wrap;align-items:center;';
            var sugLabel = document.createElement('span');
            sugLabel.style.cssText = 'font-size:11.5px;color:var(--cs-muted);';
            sugLabel.textContent = '推荐双链：';
            sugBox.appendChild(sugLabel);
            suggestions.forEach(function (s) {
              var linkBtn = document.createElement('button');
              linkBtn.type = 'button';
              linkBtn.className = 'btn secondary kg-insert-wikilink-btn';
              linkBtn.textContent = '＋ [[' + (s.title || s.id) + ']]';
              linkBtn.addEventListener('click', function () {
                Promise.resolve(onInsertLink(rec, s.title || s.id)).then(function () {
                  message('已为「' + (rec.title || '笔记') + '」插入 [[' + (s.title || s.id) + ']] 双链。');
                  render();
                });
              });
              sugBox.appendChild(linkBtn);
            });
            detail.appendChild(sugBox);
          }
        }
        return;
      }

      if (typeof onFilterByQuery === 'function') {
        var filterBtn = document.createElement('button');
        filterBtn.type = 'button';
        filterBtn.className = 'btn secondary kg-detail-filter';
        filterBtn.textContent = '在历史列表中按「' + nodeLabel + '」筛选';
        filterBtn.addEventListener('click', function () { onFilterByQuery(nodeLabel); });
        detail.appendChild(filterBtn);
      }
    }

    function renderOrphansList(records) {
      var box = $('knowledgeGraphOrphans');
      var btn = $('knowledgeGraphOrphansBtn');
      var kg = root.ChatSavorKnowledgeGraph;
      if (!kg || typeof kg.findOrphanNodes !== 'function') return;
      var orphans = kg.findOrphanNodes(records || []);
      if (btn) btn.textContent = '孤立笔记 (' + orphans.length + ')';
      if (!box) return;
      if (!showingOrphans) {
        box.hidden = true;
        return;
      }
      box.hidden = false;
      box.textContent = '';
      var head = document.createElement('div');
      head.style.cssText = 'font-size:12px;font-weight:600;margin-bottom:6px;';
      head.textContent = orphans.length
        ? '共发现 ' + orphans.length + ' 篇孤立笔记（无标签且无双向链接），建议补充标签以纳入知识图谱：'
        : '太棒了！当前知识库没有孤立笔记。';
      box.appendChild(head);

      orphans.slice(0, 20).forEach(function (item) {
        var rec = (records || []).find(function (r, idx) { return String((r && r.id) || idx) === item.id; });
        var row = document.createElement('div');
        row.className = 'kg-orphan-row';
        row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;font-size:12px;';
        var label = document.createElement('span');
        label.textContent = item.title + ' · ' + item.platform;
        row.appendChild(label);
        if (rec && typeof onAddTag === 'function') {
          var quickBtn = document.createElement('button');
          quickBtn.type = 'button';
          quickBtn.className = 'btn secondary kg-orphan-tag-btn';
          quickBtn.textContent = '归入 #待整理';
          quickBtn.addEventListener('click', function () {
            Promise.resolve(onAddTag(rec, '待整理')).then(function () {
              message('已将「' + item.title + '」标记为 #待整理。');
              render();
            });
          });
          row.appendChild(quickBtn);
        }
        box.appendChild(row);
      });
    }

    function render() {
      var kg = root.ChatSavorKnowledgeGraph;
      if (!kg) return;
      var filterPlatform = ($('knowledgeGraphPlatform') && $('knowledgeGraphPlatform').value || '').trim();
      var colorMode = ($('knowledgeGraphColorMode') && $('knowledgeGraphColorMode').value) || 'type';
      fetchRecords({}, function (records) {
        lastRecords = Array.isArray(records) ? records : [];
        lastBacklinks = typeof kg.buildBacklinksIndex === 'function' ? kg.buildBacklinksIndex(lastRecords) : { outgoing: {}, incoming: {} };
        var data = kg.buildGraphData(lastRecords, { maxNodes: 80, platform: filterPlatform });
        var clusterByNodeId = buildClusterLookup(lastRecords);
        var clusterCount = typeof kg.clusterByTopic === 'function' ? Object.keys(kg.clusterByTopic(lastRecords)).length : 0;
        var orphanCount = typeof kg.findOrphanNodes === 'function' ? kg.findOrphanNodes(lastRecords).length : 0;
        var rawSvg = String(kg.renderGraphSvg(data, {
          width: 680,
          height: 360,
          colorMode: colorMode,
          clusterByNodeId: clusterByNodeId
        }) || '');
        view.innerHTML = sanitizeSvg(rawSvg);
        if ($('knowledgeGraphMeta')) {
          $('knowledgeGraphMeta').textContent = '节点 ' + data.nodes.length + ' · 关系 ' + data.edges.length + ' · 主题 ' + clusterCount + ' · 孤立 ' + orphanCount;
        }
        renderOrphansList(lastRecords);
      });
    }

    renderBtn.addEventListener('click', render);
    if ($('knowledgeGraphColorMode')) {
      $('knowledgeGraphColorMode').addEventListener('change', render);
    }
    if ($('knowledgeGraphOrphansBtn')) {
      $('knowledgeGraphOrphansBtn').addEventListener('click', function () {
        showingOrphans = !showingOrphans;
        if (!lastRecords.length) {
          render();
        } else {
          renderOrphansList(lastRecords);
        }
      });
    }
    view.addEventListener('click', function (e) {
      var nodeEl = e.target && typeof e.target.closest === 'function' ? e.target.closest('.cs-kg-node') : null;
      if (nodeEl) renderNodeDetail(nodeEl);
    });

    return { render: render };
  }

  root.ChatSavorOptionsGraph = {
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
