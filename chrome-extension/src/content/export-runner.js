// ChatSavor Export Runner — shared file download, HTML/PDF/DOCX/Obsidian URI builders
// Exposed as window.ChatSavorExportRunner
window.ChatSavorExportRunner = (function() {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 1000);
  }

  function downloadBlob(content, filename, mimeType) {
    saveBlob(new Blob([content], { type: mimeType + ';charset=utf-8' }), filename);
  }

  function highlightCss() {
    var hl = window.ChatSavorHighlight;
    return (hl && typeof hl.getCss === 'function') ? hl.getCss() : '';
  }

  function singleFileHtml(bodyHtml, title) {
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + '</title><style>' +
      ':root{color-scheme:light dark}' +
      'body{max-width:820px;margin:32px auto;padding:0 18px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC",sans-serif;line-height:1.7;color:#1f2937;background:#fff}' +
      '@media (prefers-color-scheme:dark){body{background:#111827;color:#e5e7eb}pre{background:#1f2937!important}th{background:#1f2937!important}blockquote{background:#1f2937!important}}' +
      'pre{white-space:pre-wrap;word-break:break-word;background:#f6f8fa;padding:12px;border-radius:6px;overflow-x:auto}' +
      'code{font-family:Consolas,Monaco,monospace}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d1d5db;padding:6px 10px}' +
      'th{background:#f6f8fa}blockquote{border-left:3px solid #667eea;margin:8pt 0;padding:4pt 12pt;background:#f8f9ff;color:#555}' +
      'img{max-width:100%}.chatsavor-math{max-width:100%;overflow-x:auto}' +
      '.cs-question-block{margin:0 0 18px;padding:14px 16px;border-radius:12px;background:#eef2ff;border:1px solid #dde3ff;border-left:3.5px solid #4f46e5;overflow-wrap:anywhere}' +
      '.cs-question-header{display:flex;align-items:center;gap:7px;margin-bottom:8px;font-size:12px;font-weight:600;color:#4f46e5}' +
      '.cs-question-badge{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;background:#4f46e5;color:#fff;font-size:11px;font-weight:700;flex:none}' +
      '.cs-question-body{font-size:14px;line-height:1.7}.cs-question-body > *:first-child{margin-top:0}.cs-question-body > *:last-child{margin-bottom:0}' +
      'hr.cs-qa-divider{border:0;border-top:1px dashed #cbd5e1;margin:14px 0 18px}' +
      '@media (prefers-color-scheme:dark){.cs-question-block{background:#1e293b;border-color:#334155;border-left-color:#818cf8}.cs-question-header{color:#a5b4fc}.cs-question-badge{background:#6366f1}hr.cs-qa-divider{border-color:#475569}}' +
      highlightCss() +
      '</style></head><body>' + bodyHtml + '</body></html>';
  }

  function legacyPdf(markdown, prepared) {
    if (window.ChatSavorPdf && typeof window.ChatSavorPdf.downloadMarkdownPdf === 'function') {
      var metaApi = window.ChatSavorMeta || null;
      var meta = prepared && prepared.meta || (metaApi ? metaApi.getPageMeta(null, markdown) : null);
      var rawName = prepared && prepared.filename ? prepared.filename : 'ai-response.pdf';
      return window.ChatSavorPdf.downloadMarkdownPdf(markdown, {
        filename: /\.pdf$/i.test(rawName) ? rawName : rawName + '.pdf',
        title: meta && meta.title || 'AI Response'
      }).catch(function(error) {
        console.error('[ChatSavor] PDF download failed:', error);
      });
    }
    console.warn('[ChatSavor] PDF exporter unavailable');
  }

  function downloadPdf(markdown, prepared) {
    var metaApi = window.ChatSavorMeta || null;
    var meta = prepared && prepared.meta || (metaApi ? metaApi.getPageMeta(null, markdown) : null);
    var title = meta && meta.title || 'AI Response';
    var preparedText = prepared ? prepared.text : markdown;
    var html = window.ChatSavorMarkdown ? window.ChatSavorMarkdown.render(preparedText) : '<pre>' + escapeHtml(preparedText) + '</pre>';
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        return Promise.resolve(chrome.runtime.sendMessage({
          type: 'CHATSAVOR_OPEN_PRINT',
          payload: {
            title: title,
            html: html,
            filename: (function() { var f = prepared && prepared.filename ? prepared.filename : 'ai-response.pdf'; return /\.pdf$/i.test(f) ? f : f + '.pdf'; })(),
            markdown: preparedText,
            platform: (meta && meta.platform) || 'AI',
            datetime: (meta && meta.datetime) || (meta && meta.date) || ''
          }
        })).then(function() { return true; }).catch(function(error) {
          console.error('[ChatSavor] print page unavailable:', error);
          return legacyPdf(markdown, prepared);
        });
      } catch (ignored) {}
    }
    return legacyPdf(markdown, prepared);
  }

  function docxHtml(bodyHtml) {
    return '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="UTF-8"><title>AI Response</title><style>' +
      'body{font-family:Calibri,sans-serif;font-size:11pt;line-height:1.6;color:#333}' +
      'h1{font-size:18pt;margin:12pt 0 6pt}h2{font-size:15pt;margin:10pt 0 5pt}h3{font-size:12pt;margin:8pt 0 4pt}' +
      'p{margin:6pt 0}ul,ol{margin:6pt 0;padding-left:24pt}' +
      'pre{background:#f4f4f4;padding:8pt;font-family:Consolas,monospace;font-size:9pt;border:1px solid #ddd}' +
      'code{font-family:Consolas,monospace;font-size:9pt}' +
      'blockquote{border-left:3pt solid #667eea;margin:8pt 0;padding:4pt 12pt;color:#555}' +
      'table{border-collapse:collapse;width:100%;margin:8pt 0}th,td{border:1px solid #ccc;padding:4pt 8pt;text-align:left}th{background:#f0f0f0;font-weight:bold}' +
      '</style></head><body>' + bodyHtml + '</body></html>';
  }

  function downloadDocx(markdown) {
    var bodyHtml = window.ChatSavorMarkdown ? window.ChatSavorMarkdown.render(markdown) : '<pre>' + escapeHtml(markdown) + '</pre>';
    downloadBlob(docxHtml(bodyHtml), 'ai-response.doc', 'application/msword');
  }

  return {
    escapeHtml: escapeHtml,
    saveBlob: saveBlob,
    downloadBlob: downloadBlob,
    singleFileHtml: singleFileHtml,
    downloadPdf: downloadPdf,
    legacyPdf: legacyPdf,
    docxHtml: docxHtml,
    downloadDocx: downloadDocx,
  };
})();
