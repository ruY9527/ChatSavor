// ChatSavor Preview Modal — formula preview & structured tab helpers.
// Zero-build standalone module loaded before core.js.
(function (root) {
  'use strict';

  function renderFormulaPreviewHtml(formula) {
    if (!root.katex || typeof root.katex.renderToString !== 'function') return '';
    try {
      return root.katex.renderToString(formula.latex, {
        displayMode: !!formula.display,
        output: 'mathml',
        throwOnError: true,
        trust: false,
        strict: 'ignore',
      });
    } catch (ignored) {
      return '';
    }
  }

  function formatFormulaLatex(formula) {
    if (!formula) return '';
    return formula.display ? ('$$\n' + formula.latex + '\n$$') : ('$' + formula.latex + '$');
  }

  function buildFormulaSummaryLabel(total, displayCount) {
    return '共 ' + total + ' 条（块级 ' + displayCount + ' · 行内 ' + Math.max(0, total - displayCount) + '）';
  }

  root.ChatSavorModalTabs = {
    renderFormulaPreviewHtml: renderFormulaPreviewHtml,
    formatFormulaLatex: formatFormulaLatex,
    buildFormulaSummaryLabel: buildFormulaSummaryLabel
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
