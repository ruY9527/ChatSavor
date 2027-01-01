// ChatSavor v6.2.0 — Options Visual Line Diff Viewer for Evolution Timeline.
// Exposed as globalThis.ChatSavorOptionsTimeline. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  function renderDiffViewer(container, prevRec, nextRec, options) {
    if (!container) return null;
    var tl = root.ChatSavorTimeline;
    var diff = tl && typeof tl.buildLineDiffPairs === 'function'
      ? tl.buildLineDiffPairs((prevRec && prevRec.markdown) || '', (nextRec && nextRec.markdown) || '')
      : { rows: [], added: 0, removed: 0 };
    var onlyChanges = !!(options && options.onlyChanges);

    container.textContent = '';
    container.hidden = false;

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;font-size:12px;';
    var title = document.createElement('strong');
    title.textContent = '演进对比：' + ((prevRec && prevRec.title) || '旧版') + ' → ' + ((nextRec && nextRec.title) || '新版') +
      '（+' + diff.added + ' / -' + diff.removed + ' 行）';
    head.appendChild(title);

    var toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn secondary diff-toggle-only';
    toggleBtn.textContent = onlyChanges ? '显示全部上下文' : '仅看差异行';
    toggleBtn.addEventListener('click', function () {
      renderDiffViewer(container, prevRec, nextRec, Object.assign({}, options || {}, { onlyChanges: !onlyChanges }));
    });
    head.appendChild(toggleBtn);

    if (options && typeof options.onExportReport === 'function') {
      var expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'btn secondary diff-export-btn';
      expBtn.textContent = '导出变更报告 .md';
      expBtn.addEventListener('click', function () {
        var lines = [
          '# 演进变更报告',
          '',
          '- 基准：' + ((prevRec && prevRec.title) || '旧版'),
          '- 目标：' + ((nextRec && nextRec.title) || '新版'),
          '- 统计：+' + diff.added + ' / -' + diff.removed + ' 行',
          '',
          '```diff'
        ];
        diff.rows.forEach(function (r) {
          if (r.type === 'add') lines.push('+ ' + r.right);
          else if (r.type === 'del') lines.push('- ' + r.left);
        });
        lines.push('```', '');
        options.onExportReport(lines.join('\n'));
      });
      head.appendChild(expBtn);
    }

    container.appendChild(head);

    var table = document.createElement('div');
    table.className = 'cs-diff-lines';
    table.style.cssText = 'font-family:ui-monospace,Consolas,monospace;font-size:12px;border:1px solid var(--cs-border);border-radius:8px;overflow:auto;max-height:280px;background:var(--cs-bg);';

    var rendered = 0;
    diff.rows.forEach(function (r) {
      if (onlyChanges && r.type === 'same') return;
      rendered += 1;
      var lineEl = document.createElement('div');
      lineEl.className = 'cs-diff-row cs-diff-' + r.type;
      var bg = r.type === 'add' ? 'rgba(34,197,94,0.14)' : (r.type === 'del' ? 'rgba(239,68,68,0.14)' : 'transparent');
      var prefix = r.type === 'add' ? '+ ' : (r.type === 'del' ? '- ' : '  ');
      lineEl.style.cssText = 'padding:2px 8px;white-space:pre-wrap;word-break:break-word;background:' + bg + ';';
      lineEl.textContent = prefix + (r.type === 'del' ? r.left : r.right);
      table.appendChild(lineEl);
    });
    if (!rendered) {
      var same = document.createElement('div');
      same.style.cssText = 'padding:10px;color:var(--cs-muted);';
      same.textContent = '两篇内容完全一致，无行级差异。';
      table.appendChild(same);
    }
    container.appendChild(table);
    return diff;
  }

  root.ChatSavorOptionsTimeline = {
    renderDiffViewer: renderDiffViewer
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
