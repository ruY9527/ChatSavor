// ChatSavor v5.0.0 — Declarative local Workflow / Pipeline engine.
// Exposed as globalThis.ChatSavorWorkflow. Zero-dependency, 100% offline.
(function (root) {
  'use strict';

  var BUILTIN_WORKFLOWS = [
    {
      id: 'obsidian-daily',
      name: 'Obsidian 沉淀',
      description: '脱敏 → Callout 提问 → 折叠思考 → 附 Frontmatter',
      builtin: true,
      steps: [
        { type: 'redact' },
        { type: 'prefs', patch: { frontmatter: true, includeQuestion: true, questionStyle: 'callout', cotMode: 'details' } },
        { type: 'output', target: 'obsidian' }
      ]
    },
    {
      id: 'academic-archive',
      name: '学术论文归档',
      description: '含提问 → 章节标题 → 公式预检 → 导出 PDF / TeX / BibTeX',
      builtin: true,
      steps: [
        { type: 'prefs', patch: { frontmatter: false, includeQuestion: true, questionStyle: 'heading', cotMode: 'omit' } },
        { type: 'preflight-math' },
        { type: 'output', target: 'academic' }
      ]
    },
    {
      id: 'social-distribution',
      name: '自媒体分发',
      description: '去水纯净 → 公众号排版 / X Thread / 3:4 长图',
      builtin: true,
      steps: [
        { type: 'clean-copy' },
        { type: 'prefs', patch: { frontmatter: false, cotMode: 'omit', cardLayout: 'xhs' } },
        { type: 'output', target: 'social' }
      ]
    },
    {
      id: 'handoff-deep-dive',
      name: '跨平台接力深挖',
      description: '脱敏 → 打包为 .md 附件 → 打开目标平台继续探索',
      builtin: true,
      steps: [
        { type: 'redact' },
        { type: 'output', target: 'handoff' }
      ]
    }
  ];

  function normalizeWorkflow(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48);
    var name = String(raw.name || '').trim().slice(0, 40);
    if (!id || !name) return null;
    var steps = Array.isArray(raw.steps)
      ? raw.steps.filter(function (s) { return s && typeof s === 'object' && typeof s.type === 'string'; }).slice(0, 12)
      : [];
    if (!steps.length) return null;
    var format = String(raw.format || '').trim().toLowerCase();
    var validFormat = /^(md|pdf|docx|tex|html|zip|epub|pptx|slides)$/.test(format) ? format : '';
    var normalized = {
      id: id,
      name: name,
      description: String(raw.description || '').trim().slice(0, 120),
      builtin: raw.builtin === true,
      steps: steps
    };
    if (validFormat) normalized.format = validFormat;
    return normalized;
  }

  function listWorkflows(customWorkflows) {
    var result = BUILTIN_WORKFLOWS.map(function (w) { return Object.assign({}, w, { steps: w.steps.slice() }); });
    var seen = Object.create(null);
    result.forEach(function (w) { seen[w.id] = true; });
    (Array.isArray(customWorkflows) ? customWorkflows : []).forEach(function (raw) {
      var norm = normalizeWorkflow(raw);
      if (!norm || seen[norm.id]) return;
      norm.builtin = false;
      seen[norm.id] = true;
      result.push(norm);
    });
    return result;
  }

  function findWorkflow(id, customWorkflows) {
    var key = String(id || '').trim();
    var all = listWorkflows(customWorkflows);
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === key) return all[i];
    }
    return null;
  }

  function runWorkflow(workflowOrId, input, deps) {
    var wf = (workflowOrId && typeof workflowOrId === 'object')
      ? normalizeWorkflow(workflowOrId)
      : findWorkflow(workflowOrId, deps && deps.customWorkflows);
    if (!wf) {
      return Promise.resolve({ ok: false, error: 'WORKFLOW_NOT_FOUND', log: [] });
    }
    var ctx = {
      markdown: String((input && input.markdown) || ''),
      prefsPatch: {},
      target: 'copy',
      issues: [],
      redactedCount: 0,
      log: []
    };
    var d = deps || {};
    var chain = Promise.resolve();
    wf.steps.forEach(function (step) {
      chain = chain.then(function () {
        if (step.type === 'redact' && typeof d.redact === 'function') {
          var r = d.redact(ctx.markdown);
          if (r && typeof r.text === 'string') {
            ctx.markdown = r.text;
            ctx.redactedCount += Number(r.count || 0);
          }
          ctx.log.push('redact');
        } else if (step.type === 'clean-copy' && typeof d.cleanCopy === 'function') {
          ctx.markdown = String(d.cleanCopy(ctx.markdown) || ctx.markdown);
          ctx.log.push('clean-copy');
        } else if (step.type === 'preflight-math' && typeof d.preflightMath === 'function') {
          var check = d.preflightMath(ctx.markdown);
          if (check && Array.isArray(check.issues)) ctx.issues = check.issues.slice();
          ctx.log.push('preflight-math');
        } else if (step.type === 'prefs' && step.patch && typeof step.patch === 'object') {
          Object.assign(ctx.prefsPatch, step.patch);
          ctx.log.push('prefs');
        } else if (step.type === 'output' && step.target) {
          ctx.target = String(step.target);
          ctx.log.push('output:' + ctx.target);
        } else {
          ctx.log.push('skip:' + step.type);
        }
      });
    });
    return chain.then(function () {
      return {
        ok: true,
        workflow: wf,
        markdown: ctx.markdown,
        prefsPatch: ctx.prefsPatch,
        target: ctx.target,
        redactedCount: ctx.redactedCount,
        issues: ctx.issues,
        log: ctx.log
      };
    });
  }

  root.ChatSavorWorkflow = {
    BUILTIN_WORKFLOWS: BUILTIN_WORKFLOWS,
    normalizeWorkflow: normalizeWorkflow,
    listWorkflows: listWorkflows,
    findWorkflow: findWorkflow,
    runWorkflow: runWorkflow
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
