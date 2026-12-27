// ChatSavor Preview Modal — Workflow selector & status message helpers (v5.9.0).
// Zero-build standalone module loaded before core.js.
(function (root) {
  'use strict';

  var BUILTIN_WORKFLOW_OPTIONS = [
    ['obsidian-daily', '⚡ Obsidian 沉淀'],
    ['academic-archive', '⚡ 学术论文归档'],
    ['social-distribution', '⚡ 自媒体分发'],
    ['handoff-deep-dive', '⚡ 跨平台接力深挖']
  ];

  function buildWorkflowOptions(customWorkflows) {
    var options = BUILTIN_WORKFLOW_OPTIONS.map(function (pair) {
      return { value: pair[0], label: pair[1], builtin: true };
    });
    (Array.isArray(customWorkflows) ? customWorkflows : []).forEach(function (cw) {
      if (!cw || !cw.id || !cw.name) return;
      var suffix = cw.format ? (' (.' + String(cw.format).toLowerCase() + ')') : '';
      options.push({
        value: String(cw.id),
        label: '★ ' + String(cw.name) + suffix,
        builtin: false
      });
    });
    return options;
  }

  function formatWorkflowStatus(res) {
    if (!res || !res.ok) {
      return '⚠️ 工作流执行失败：' + ((res && res.error) || '未知错误');
    }
    var wfName = (res.workflow && res.workflow.name) || '工作流';
    if (res.target === 'academic' && res.issues && res.issues.length) {
      return '⚠️ 工作流「' + wfName + '」发现 ' + res.issues.length + ' 处公式待检查（已应用学术排版）。';
    }
    if (res.target === 'handoff') {
      return '✅ 工作流「' + wfName + '」已就绪，请选择目标平台发送 .md 附件。';
    }
    var logStr = Array.isArray(res.log) ? res.log.join(' → ') : '';
    return '✅ 已执行工作流「' + wfName + '」' + (logStr ? ('（' + logStr + '）') : '');
  }

  root.ChatSavorModalWorkflow = {
    BUILTIN_WORKFLOW_OPTIONS: BUILTIN_WORKFLOW_OPTIONS,
    buildWorkflowOptions: buildWorkflowOptions,
    formatWorkflowStatus: formatWorkflowStatus
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
