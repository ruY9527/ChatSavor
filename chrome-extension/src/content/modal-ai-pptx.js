// ChatSavor v6.4.0 — Interactive AI PPT Outline Preview & Edit Modal.
// Exposed as globalThis.ChatSavorAiPptxModal. Zero-build, Shadow DOM, safe DOM only.
(function (root) {
  'use strict';

  var HOST_CLASS = 'chatsavor-ai-pptx-host';

  function closeExisting() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.' + HOST_CLASS).forEach(function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function defaultDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function open(sourceText, options) {
    closeExisting();
    var opts = options || {};
    var aiConfig = opts.aiConfig || { enabled: false };
    var onDownload = typeof opts.onDownload === 'function' ? opts.onDownload : defaultDownload;

    var host = document.createElement('div');
    host.className = HOST_CLASS;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    var shadow = host.attachShadow({ mode: 'open' });

    var style = document.createElement('style');
    style.textContent = [
      ':host{font-family:system-ui,-apple-system,sans-serif;}',
      '.backdrop{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;}',
      '.dialog{width:min(760px,96vw);max-height:90vh;display:flex;flex-direction:column;background:#fff;color:#0f172a;border-radius:14px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden;}',
      '.head{display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #e2e8f0;}',
      '.head h2{margin:0;font-size:15px;}',
      '.controls{display:flex;gap:8px;flex-wrap:wrap;padding:10px 18px;background:#f8fafc;border-bottom:1px solid #e2e8f0;align-items:center;font-size:12.5px;}',
      'select,button{font:inherit;border-radius:7px;padding:6px 10px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer;}',
      'button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600;}',
      'button:disabled{opacity:.6;cursor:not-allowed;}',
      '.body{padding:12px 18px;flex:1;display:flex;flex-direction:column;gap:8px;min-height:220px;}',
      'textarea{width:100%;flex:1;min-height:260px;box-sizing:border-box;font:13px/1.6 ui-monospace,Consolas,monospace;border:1px solid #cbd5e1;border-radius:8px;padding:10px;resize:vertical;}',
      '.status{font-size:12px;color:#475569;}',
      '.foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 18px;border-top:1px solid #e2e8f0;flex-wrap:wrap;}'
    ].join('');
    shadow.appendChild(style);

    var backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    var dialog = document.createElement('div');
    dialog.className = 'dialog';

    var head = document.createElement('div');
    head.className = 'head';
    var h2 = document.createElement('h2');
    h2.textContent = '✨ AI 智能生成 PPT（支持本地模型 & BYOK API Key）';
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ai-pptx-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeExisting);
    head.appendChild(h2);
    head.appendChild(closeBtn);

    var controls = document.createElement('div');
    controls.className = 'controls';

    function makeSelect(id, items, defaultVal) {
      var sel = document.createElement('select');
      sel.id = id;
      items.forEach(function (it) {
        var o = document.createElement('option');
        o.value = it.value;
        o.textContent = it.label;
        if (it.value === defaultVal) o.selected = true;
        sel.appendChild(o);
      });
      return sel;
    }

    var countSel = makeSelect('ai-pptx-count', [
      { value: '6', label: '约 6 页' },
      { value: '8', label: '约 8 页' },
      { value: '10', label: '约 10 页' },
      { value: '12', label: '约 12 页' }
    ], '8');
    var styleSel = makeSelect('ai-pptx-style', [
      { value: 'business', label: '商务汇报' },
      { value: 'academic', label: '学术答辩' },
      { value: 'pitch', label: '路演 Pitch' }
    ], 'business');
    var themeSel = makeSelect('ai-pptx-theme', [
      { value: 'executive', label: '主题：商务深蓝' },
      { value: 'academic', label: '主题：学术典雅' },
      { value: 'dark-tech', label: '主题：暗夜科技' }
    ], 'executive');
    var genBtn = document.createElement('button');
    genBtn.type = 'button';
    genBtn.className = 'primary ai-pptx-gen';
    genBtn.textContent = '提炼 / 重新生成大纲';

    controls.appendChild(countSel);
    controls.appendChild(styleSel);
    controls.appendChild(themeSel);
    controls.appendChild(genBtn);

    var body = document.createElement('div');
    body.className = 'body';
    var status = document.createElement('div');
    status.className = 'status';
    status.textContent = '点击「提炼 / 重新生成大纲」开始；生成后可自由微调再导出。';
    var editor = document.createElement('textarea');
    editor.className = 'ai-pptx-editor';
    editor.placeholder = '# 封面标题\n\n## 第一页标题\n- 要点 1\n- 要点 2';
    body.appendChild(status);
    body.appendChild(editor);

    var foot = document.createElement('div');
    foot.className = 'foot';
    var countBadge = document.createElement('span');
    countBadge.className = 'status ai-pptx-slide-badge';
    countBadge.textContent = '当前 0 页';
    var exportBtns = document.createElement('div');
    exportBtns.style.cssText = 'display:flex;gap:8px;';

    var expSlides = document.createElement('button');
    expSlides.type = 'button';
    expSlides.className = 'ai-pptx-export-slides';
    expSlides.textContent = '导出 .slides.html';

    var expPptx = document.createElement('button');
    expPptx.type = 'button';
    expPptx.className = 'primary ai-pptx-export-pptx';
    expPptx.textContent = '导出可编辑 .pptx';

    exportBtns.appendChild(expSlides);
    exportBtns.appendChild(expPptx);
    foot.appendChild(countBadge);
    foot.appendChild(exportBtns);

    dialog.appendChild(head);
    dialog.appendChild(controls);
    dialog.appendChild(body);
    dialog.appendChild(foot);
    backdrop.appendChild(dialog);
    shadow.appendChild(backdrop);
    (document.body || document.documentElement).appendChild(host);

    function updateBadge() {
      var api = root.ChatSavorAiPptx;
      var n = api && typeof api.countSlides === 'function' ? api.countSlides(editor.value) : 0;
      countBadge.textContent = '当前 ' + n + ' 页';
    }

    function runGenerate() {
      var api = root.ChatSavorAiPptx;
      if (!api || typeof api.generateOutline !== 'function') {
        status.textContent = 'AI PPT 模块未加载。';
        return Promise.resolve();
      }
      genBtn.disabled = true;
      status.textContent = aiConfig && aiConfig.enabled
        ? '正在调用 ' + (aiConfig.provider === 'byok' ? 'BYOK 云端模型' : '本地模型') + ' 提炼 PPT 大纲…'
        : '未启用 AI，正在使用离线结构化分页生成初始大纲…';
      return api.generateOutline(sourceText, aiConfig, {
        title: opts.title || '',
        slideCount: Number(countSel.value) || 8,
        style: styleSel.value
      }, opts.deps).then(function (res) {
        editor.value = res.outline || '';
        updateBadge();
        status.textContent = res.usedAi
          ? ('✅ 已由 ' + res.provider + (res.model ? (' / ' + res.model) : '') + ' 提炼大纲，可继续编辑后导出。')
          : ('ℹ 已使用离线智能分页大纲（' + (res.fallbackReason === 'AI_DISABLED' ? '在设置中启用本地模型或 BYOK API Key 可获得 AI 精炼' : ('降级原因：' + res.fallbackReason)) + '）。');
      }).finally(function () {
        genBtn.disabled = false;
      });
    }

    editor.addEventListener('input', updateBadge);
    genBtn.addEventListener('click', runGenerate);

    expPptx.addEventListener('click', function () {
      var api = root.ChatSavorAiPptx;
      try {
        var out = api.exportPptx(editor.value, { theme: themeSel.value, title: opts.title || '' });
        onDownload(out.blob, out.filename);
        status.textContent = '✅ 已导出可编辑 PPT：' + out.filename + '（共 ' + out.slideCount + ' 页）。';
      } catch (err) {
        status.textContent = '导出失败：' + String((err && err.message) || err);
      }
    });

    expSlides.addEventListener('click', function () {
      var slidesApi = root.ChatSavorSlides;
      if (!slidesApi || typeof slidesApi.build !== 'function') {
        status.textContent = '离线幻灯片模块未加载。';
        return;
      }
      var html = slidesApi.build(editor.value, { title: opts.title || 'AI Slides' });
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      onDownload(blob, 'chatsavor-ai-slides.slides.html');
      status.textContent = '✅ 已导出离线幻灯片：chatsavor-ai-slides.slides.html';
    });

    runGenerate();
    return { shadow: shadow, close: closeExisting, regenerate: runGenerate };
  }

  root.ChatSavorAiPptxModal = {
    HOST_CLASS: HOST_CLASS,
    open: open,
    close: closeExisting
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
