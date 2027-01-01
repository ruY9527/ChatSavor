// ChatSavor v3.0.0 — Offline Knowledge Network & Native SVG Graph.
// Provides related-note recommendations, non-destructive wikilink suggestions,
// and deterministic zero-dependency SVG graph rendering (notes <-> tags <-> platforms).
(function (root) {
  'use strict';

  var MAX_GRAPH_NODES = 120;

  function escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function tokenizeLocal(text) {
    var localSearch = root && root.ChatSavorLocalSearch;
    if (localSearch && typeof localSearch.tokenize === 'function') {
      return localSearch.tokenize(String(text || ''));
    }
    var s = String(text || '').toLowerCase();
    var tokens = [];
    (s.match(/[a-z][a-z0-9_+-]{2,}/g) || []).forEach(function (t) { tokens.push(t); });
    (s.match(/[\u4e00-\u9fff]{2,4}/g) || []).forEach(function (t) { tokens.push(t); });
    return tokens;
  }

  function findRelatedNotes(target, records, options) {
    var opts = options || {};
    var limit = Math.max(1, Number(opts.limit) || 5);
    var targetId = target && target.id ? String(target.id) : '';
    var targetText = typeof target === 'string'
      ? target
      : [target && target.title, (target && target.tags || []).join(' '), target && target.markdown].filter(Boolean).join(' ');
    var targetSet = new Set(tokenizeLocal(targetText));
    if (!targetSet.size) return [];

    var scored = [];
    (records || []).forEach(function (rec) {
      if (!rec) return;
      if (targetId && String(rec.id || '') === targetId) return;
      var recText = [rec.title, (rec.tags || []).join(' '), String(rec.markdown || '').slice(0, 800)].filter(Boolean).join(' ');
      var recTokens = new Set(tokenizeLocal(recText));
      if (!recTokens.size) return;
      var overlap = 0;
      targetSet.forEach(function (tok) {
        if (recTokens.has(tok)) overlap += 1;
      });
      if (!overlap) return;
      var union = targetSet.size + recTokens.size - overlap;
      var score = union > 0 ? Number((overlap / union).toFixed(4)) : 0;
      scored.push({
        id: rec.id || '',
        title: rec.title || '未命名对话',
        platform: rec.platform || rec.platformId || 'Unknown',
        score: score,
        overlap: overlap
      });
    });

    return scored.sort(function (a, b) {
      return b.score - a.score || b.overlap - a.overlap || a.title.localeCompare(b.title);
    }).slice(0, limit);
  }

  function suggestWikilinks(markdown, records, options) {
    var opts = options || {};
    var maxSuggestions = Math.max(1, Number(opts.limit) || 10);
    var excludeId = opts.excludeId ? String(opts.excludeId) : '';
    var text = String(markdown || '');
    // Remove fenced code, inline code, existing wikilinks and markdown URLs before scanning.
    var scanText = text
      .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, ' ')
      .replace(/`[^`\n]+`/g, ' ')
      .replace(/\[\[[^\]]+\]\]/g, ' ')
      .replace(/https?:\/\/[^\s)]+/g, ' ');
    var lowerScan = scanText.toLowerCase();

    var suggestions = [];
    var seenTitle = Object.create(null);
    (records || []).forEach(function (rec) {
      if (!rec || !rec.title) return;
      if (excludeId && String(rec.id || '') === excludeId) return;
      var title = String(rec.title).trim();
      if (title.length < 2 || title.length > 60) return;
      var key = title.toLowerCase();
      if (seenTitle[key]) return;
      var pos = lowerScan.indexOf(key);
      if (pos === -1) return;
      seenTitle[key] = true;
      var start = Math.max(0, pos - 16);
      var end = Math.min(scanText.length, pos + title.length + 16);
      suggestions.push({
        id: rec.id || '',
        title: title,
        wikilink: '[[' + title + ']]',
        snippet: scanText.slice(start, end).replace(/\s+/g, ' ').trim()
      });
    });

    return suggestions.slice(0, maxSuggestions);
  }

  function buildGraphData(records, options) {
    var opts = options || {};
    var maxNodes = Math.min(MAX_GRAPH_NODES, Math.max(10, Number(opts.maxNodes) || 80));
    var filterPlatform = String(opts.platform || '').toLowerCase();
    var filterTag = String(opts.tag || '').toLowerCase();

    var nodes = [];
    var edges = [];
    var nodeMap = Object.create(null);

    function addNode(id, label, type) {
      if (nodeMap[id]) return nodeMap[id];
      if (nodes.length >= maxNodes) return null;
      var node = { id: id, label: String(label || id).slice(0, 28), type: type };
      nodeMap[id] = node;
      nodes.push(node);
      return node;
    }

    (records || []).forEach(function (rec, idx) {
      if (!rec) return;
      var platform = String(rec.platform || rec.platformId || 'Unknown');
      var tags = Array.isArray(rec.tags) ? rec.tags : [];
      if (filterPlatform && platform.toLowerCase() !== filterPlatform) return;
      if (filterTag && !tags.some(function (t) { return String(t).toLowerCase() === filterTag; })) return;

      var noteNode = addNode('note:' + (rec.id || idx), rec.title || ('对话 ' + (idx + 1)), 'note');
      if (!noteNode) return;
      var platNode = addNode('platform:' + platform.toLowerCase(), platform, 'platform');
      if (platNode) edges.push({ source: noteNode.id, target: platNode.id, type: 'platform' });

      tags.slice(0, 5).forEach(function (t) {
        var tagStr = String(t || '').trim();
        if (!tagStr) return;
        var tagNode = addNode('tag:' + tagStr.toLowerCase(), '#' + tagStr, 'tag');
        if (tagNode) edges.push({ source: noteNode.id, target: tagNode.id, type: 'tag' });
      });
    });

    return { nodes: nodes, edges: edges };
  }

  function layoutRing(items, cx, cy, rx, ry) {
    var count = items.length;
    items.forEach(function (node, idx) {
      var angle = (Math.PI * 2 * idx) / Math.max(1, count) - Math.PI / 2;
      node.x = Math.round(cx + Math.cos(angle) * rx);
      node.y = Math.round(cy + Math.sin(angle) * ry);
    });
  }

  function renderGraphSvg(graphData, options) {
    var opts = options || {};
    var width = Number(opts.width) || 680;
    var height = Number(opts.height) || 400;
    var cx = width / 2;
    var cy = height / 2;
    var nodes = (graphData && Array.isArray(graphData.nodes) ? graphData.nodes : []).map(function (n) {
      return Object.assign({}, n);
    });
    var edges = graphData && Array.isArray(graphData.edges) ? graphData.edges : [];

    var platforms = nodes.filter(function (n) { return n.type === 'platform'; });
    var tags = nodes.filter(function (n) { return n.type === 'tag'; });
    var notes = nodes.filter(function (n) { return n.type === 'note'; });

    layoutRing(platforms, cx, cy, width * 0.14, height * 0.16);
    layoutRing(tags, cx, cy, width * 0.28, height * 0.30);
    layoutRing(notes, cx, cy, width * 0.42, height * 0.42);

    var pos = Object.create(null);
    nodes.forEach(function (n) { pos[n.id] = n; });

    var parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '" role="img" aria-label="ChatSavor 离线知识图谱">',
      '<rect width="100%" height="100%" rx="12" fill="#0f172a"/>'
    ];

    edges.forEach(function (e) {
      var a = pos[e.source];
      var b = pos[e.target];
      if (!a || !b) return;
      var stroke = e.type === 'tag' ? 'rgba(56,189,248,0.32)' : 'rgba(129,140,248,0.28)';
      parts.push('<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="' + stroke + '" stroke-width="1.2"/>');
    });

    var colorMap = { platform: '#6366f1', tag: '#0ea5e9', note: '#10b981' };
    var radiusMap = { platform: 11, tag: 8, note: 6 };
    var clusterPalette = ['#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#a855f7', '#f97316', '#84cc16', '#38bdf8'];
    var colorMode = options && options.colorMode === 'cluster' ? 'cluster' : 'type';
    var clusterByNodeId = (options && options.clusterByNodeId) || Object.create(null);
    var clusterColorMap = Object.create(null);
    var clusterColorIdx = 0;

    function getClusterColor(clusterName) {
      var key = String(clusterName || '未分类');
      if (!clusterColorMap[key]) {
        clusterColorMap[key] = clusterPalette[clusterColorIdx % clusterPalette.length];
        clusterColorIdx += 1;
      }
      return clusterColorMap[key];
    }

    nodes.forEach(function (n) {
      var clusterName = clusterByNodeId[n.id] || (n.type === 'tag' ? n.label : '');
      var fill = (colorMode === 'cluster' && clusterName)
        ? getClusterColor(clusterName)
        : (colorMap[n.type] || '#94a3b8');
      var r = radiusMap[n.type] || 6;
      parts.push('<g class="cs-kg-node" data-id="' + escapeXml(n.id) + '" data-type="' + escapeXml(n.type) + '" data-label="' + escapeXml(n.label) + '"' + (clusterName ? ' data-cluster="' + escapeXml(clusterName) + '"' : '') + ' style="cursor:pointer">');
      parts.push('<circle cx="' + n.x + '" cy="' + n.y + '" r="' + r + '" fill="' + fill + '" stroke="#0f172a" stroke-width="1.5"/>');
      parts.push('<text x="' + n.x + '" y="' + (n.y + r + 11) + '" text-anchor="middle" fill="#e2e8f0" font-size="10" font-family="system-ui,sans-serif">' + escapeXml(n.label) + '</text>');
      parts.push('</g>');
    });

    if (!nodes.length) {
      parts.push('<text x="' + cx + '" y="' + cy + '" text-anchor="middle" fill="#94a3b8" font-size="13" font-family="system-ui,sans-serif">暂无可展示的知识节点</text>');
    }

    parts.push('</svg>');
    return parts.join('');
  }

  function buildBacklinksIndex(records) {
    var list = Array.isArray(records) ? records : [];
    var byTitle = Object.create(null);
    var outgoing = Object.create(null);
    var incoming = Object.create(null);

    list.forEach(function (rec, idx) {
      if (!rec) return;
      var id = String(rec.id || idx);
      var title = String(rec.title || '').trim();
      if (title) byTitle[title.toLowerCase()] = { id: id, title: title };
      outgoing[id] = [];
      incoming[id] = [];
    });

    list.forEach(function (rec, idx) {
      if (!rec) return;
      var srcId = String(rec.id || idx);
      var srcTitle = String(rec.title || ('对话 ' + (idx + 1)));
      var md = String(rec.markdown || rec.content || '')
        .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, ' ')
        .replace(/`[^`\n]+`/g, ' ');
      var seenTarget = Object.create(null);
      var re = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
      var m;
      while ((m = re.exec(md)) !== null) {
        var linkText = m[1].trim();
        var target = byTitle[linkText.toLowerCase()];
        if (!target || target.id === srcId || seenTarget[target.id]) continue;
        seenTarget[target.id] = true;
        outgoing[srcId].push({ id: target.id, title: target.title });
        incoming[target.id].push({ id: srcId, title: srcTitle });
      }
    });

    return { outgoing: outgoing, incoming: incoming };
  }

  function findOrphanNodes(records) {
    var list = Array.isArray(records) ? records : [];
    var backlinks = buildBacklinksIndex(list);
    return list.filter(function (rec, idx) {
      if (!rec) return false;
      var id = String(rec.id || idx);
      var out = backlinks.outgoing[id] || [];
      var inc = backlinks.incoming[id] || [];
      var hasTags = Array.isArray(rec.tags) && rec.tags.length > 0;
      return out.length === 0 && inc.length === 0 && !hasTags;
    }).map(function (rec, idx) {
      return { id: String(rec.id || idx), title: String(rec.title || '未命名对话'), platform: String(rec.platform || rec.platformId || 'Unknown') };
    });
  }

  function clusterByTopic(records) {
    var list = Array.isArray(records) ? records : [];
    var clusters = Object.create(null);
    list.forEach(function (rec, idx) {
      if (!rec) return;
      var tags = Array.isArray(rec.tags) && rec.tags.length ? rec.tags : ['未分类'];
      var key = String(tags[0] || '未分类').trim() || '未分类';
      if (!clusters[key]) clusters[key] = [];
      clusters[key].push({ id: String(rec.id || idx), title: String(rec.title || '未命名对话'), platform: String(rec.platform || rec.platformId || 'Unknown') });
    });
    return clusters;
  }

  root.ChatSavorKnowledgeGraph = {
    MAX_GRAPH_NODES: MAX_GRAPH_NODES,
    findRelatedNotes: findRelatedNotes,
    suggestWikilinks: suggestWikilinks,
    buildBacklinksIndex: buildBacklinksIndex,
    findOrphanNodes: findOrphanNodes,
    clusterByTopic: clusterByTopic,
    buildGraphData: buildGraphData,
    renderGraphSvg: renderGraphSvg
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
