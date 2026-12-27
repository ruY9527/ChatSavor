// ChatSavor Side Panel — Unified KB search helper module (v5.9.0).
// Zero-build standalone module loaded before sidepanel.js.
(function (root) {
  'use strict';

  var TYPE_LABELS = { history: '历史', highlight: '高亮', basket: '知识篮' };

  function getTypeLabel(type) {
    return TYPE_LABELS[type] || String(type || '其他');
  }

  function buildChipSpecs(result) {
    var out = result || { total: 0, counts: { history: 0, highlight: 0, basket: 0 } };
    var c = out.counts || { history: 0, highlight: 0, basket: 0 };
    return [
      { label: '全部 (' + (out.total || 0) + ')', value: '' },
      { label: '历史 (' + (c.history || 0) + ')', value: 'history' },
      { label: '高亮 (' + (c.highlight || 0) + ')', value: 'highlight' },
      { label: '知识篮 (' + (c.basket || 0) + ')', value: 'basket' }
    ];
  }

  function filterByType(items, activeType) {
    var list = Array.isArray(items) ? items : [];
    return activeType ? list.filter(function (x) { return x && x.type === activeType; }) : list;
  }

  function buildStatsText(result) {
    var out = result || { total: 0, counts: { history: 0, highlight: 0, basket: 0 } };
    var c = out.counts || { history: 0, highlight: 0, basket: 0 };
    return '共命中 ' + (out.total || 0) + ' 项（历史 ' + (c.history || 0) + ' · 高亮 ' + (c.highlight || 0) + ' · 知识篮 ' + (c.basket || 0) + '）';
  }

  root.ChatSavorSidePanelUnified = {
    TYPE_LABELS: TYPE_LABELS,
    getTypeLabel: getTypeLabel,
    buildChipSpecs: buildChipSpecs,
    filterByType: filterByType,
    buildStatsText: buildStatsText
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
