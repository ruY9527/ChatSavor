// ChatSavor v6.1.0 — Preview modal export-bar helpers (DOCX / LaTeX / HTML / ZIP).
// Exposed as window.ChatSavorModalExportBar. Zero-build, offline.
(function (root) {
  'use strict';

  function formatZipStatus(stats) {
    var s = stats || {};
    var fetched = Number(s.fetched) || 0;
    var failed = Number(s.failed) || 0;
    var failedList = Array.isArray(s.failedUrls) ? s.failedUrls : [];
    var failedDetail = failed
      ? (failed + ' 张外链失败保留原地址' + (failedList.length ? '（如：' + failedList.slice(0, 2).join('、') + (failedList.length > 2 ? ' 等' : '') + '）' : ''))
      : '无失败项';
    return '✅ 已打包：' + fetched + ' 张图片内联，' + failedDetail + '；请留意浏览器保存弹窗（系统弹框可能略有延迟）。';
  }

  function createFormatButtons(ctx) {
    var makeBtn = ctx.makeBtn;
    var runWithModules = ctx.runWithModules;
    var exportPlain = ctx.exportPlain;
    var getMarkdown = ctx.getMarkdown;
    var getPageMeta = ctx.getPageMeta;
    var frontmatterEnabled = ctx.frontmatterEnabled;
    var setStatus = ctx.setStatus;
    var saveBlob = ctx.saveBlob;
    var downloadBlob = ctx.downloadBlob;
    var singleFileHtml = ctx.singleFileHtml;
    var escapeHtml = ctx.escapeHtml;
    var cooldownBtn = ctx.cooldownBtn;
    var setBtnLabel = ctx.setBtnLabel;
    var flashBtnSuccess = ctx.flashBtnSuccess;
    var resetBtnState = ctx.resetBtnState;
    var saveHistory = ctx.saveHistory;
    var tModal = ctx.tModal;

    var btnDocx = makeBtn('.docx', 'btn btn-format', function () {
      runWithModules('docx', btnDocx, 'Word 生成', function () {
        var prepared = exportPlain(getMarkdown(), 'docx');
        var docxApi = root.ChatSavorDocx;
        if (!docxApi || typeof docxApi.build !== 'function') throw new Error('Word 导出模块注入后仍不可用。');
        var filename = prepared.filename.replace(/\.docx$/, '') + '.docx';
        if (docxApi.needsAsyncMedia && docxApi.needsAsyncMedia(prepared.text)) {
          setStatus('正在嵌入高清图表到 Word…', 'info');
          return Promise.resolve(docxApi.buildAsync(prepared.text)).then(function (blob) {
            if (!blob || blob.size === 0) throw new Error('结果为空，请重试。');
            saveBlob(blob, filename);
            setStatus(tModal('modalDocxImagesDone', '✅ 已生成 Word（图片已嵌入为高清 PNG），请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
            cooldownBtn(btnDocx, 1200);
          });
        }
        var blob = docxApi.build(prepared.text);
        saveBlob(blob, filename);
        setStatus(tModal('modalDocxDone', '✅ 已生成 Word (.docx)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
        cooldownBtn(btnDocx, 1200);
      });
    });

    var btnTex = makeBtn('.tex', 'btn btn-format', function () {
      runWithModules('latex', btnTex, 'LaTeX 导出', function () {
        var prepared = exportPlain(getMarkdown(), 'tex');
        var latexApi = root.ChatSavorLatex;
        if (!latexApi || typeof latexApi.build !== 'function') throw new Error('LaTeX 导出模块注入后仍不可用。');
        var tex = latexApi.build(prepared.text, prepared.meta || {});
        downloadBlob(tex, prepared.filename, 'application/x-tex');
        setStatus(tModal('modalTexDone', '✅ 已导出 LaTeX (.tex)，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
        cooldownBtn(btnTex, 1200);
      });
    });

    var btnHtml = makeBtn('.html', 'btn btn-format', function () {
      if (btnHtml.disabled) return;
      var prepared = exportPlain(getMarkdown(), 'html');
      var body = root.ChatSavorMarkdown ? root.ChatSavorMarkdown.render(prepared.text) : '<pre>' + escapeHtml(prepared.text) + '</pre>';
      downloadBlob(singleFileHtml(body, (prepared.meta && prepared.meta.title) || 'AI Response'), prepared.filename, 'text/html');
      setStatus(tModal('modalHtmlTriggered', '✅ 已触发 HTML (.html) 下载，请留意浏览器保存弹窗（系统弹框可能略有延迟）。'), 'success');
      cooldownBtn(btnHtml, 1200);
    });

    var btnZip = makeBtn('.zip (离线含图)', 'btn btn-format', function () {
      var pkg = root.ChatSavorAssets;
      if (!pkg || typeof pkg.buildMarkdownZip !== 'function') { setStatus('离线打包模块尚未加载。', 'error'); return; }
      if (btnZip.disabled) return;
      btnZip.dataset.csOrigLabel = btnZip.dataset.csOrigLabel || btnZip.textContent;
      btnZip.disabled = true;
      btnZip.classList.remove('is-success');
      setBtnLabel(btnZip, tModal('modalZipPacking', '正在打包…'));
      var md = getMarkdown();
      var pageMeta = getPageMeta(md);
      setStatus(tModal('modalZipPacking', '正在打包离线资源…'), 'info');
      var ok = false;
      pkg.buildMarkdownZip(md, pageMeta, frontmatterEnabled(), function (prog) {
        if (!prog || !prog.total) return;
        var label = '正在抓取图片 ' + prog.current + '/' + prog.total + '…';
        var failHint = prog.failed ? '（失败 ' + prog.failed + '）' : '';
        setBtnLabel(btnZip, prog.current + '/' + prog.total);
        setStatus(label + failHint, 'info');
      }).then(function (result) {
        if (!result.blob || result.blob.size === 0) { setStatus('打包失败：生成结果为空，请重试。', 'error'); return; }
        saveBlob(result.blob, result.filename);
        setTimeout(function () { saveHistory(md, pageMeta); }, 0);
        ok = true;
        setStatus(formatZipStatus(result.stats), 'success');
      }).catch(function (error) {
        setStatus('打包失败：' + ((error && error.message) || error), 'error');
      }).then(function () {
        if (ok) flashBtnSuccess(btnZip, tModal('modalZipPacked', '✓ 已打包'), 1200);
        else resetBtnState(btnZip);
      });
    });

    return { btnDocx: btnDocx, btnTex: btnTex, btnHtml: btnHtml, btnZip: btnZip };
  }

  root.ChatSavorModalExportBar = {
    formatZipStatus: formatZipStatus,
    createFormatButtons: createFormatButtons
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
