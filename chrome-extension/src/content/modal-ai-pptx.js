// ChatSavor v6.4.0 — Interactive AI PPT Studio Modal (supports pre-filled OR free user input).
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

  function describeAiMode(aiConfig) {
    var cfg = aiConfig || {};
    if (!cfg.enabled) return { label: '⚪ 离线分页模式（未启用 AI）', isAi: false };
    var mode = cfg.activeMode || (cfg.provider === 'byok' ? 'byok' : 'local');
    if (mode === 'byok' || cfg.provider === 'byok') {
      return { label: '🟢 云端 BYOK · ' + (cfg.model || 'gpt-4o-mini'), isAi: true };
    }
    var pvLabel = cfg.provider === 'prompt-api' ? 'Prompt API' : (cfg.provider === 'openai-compat' ? 'LM Studio' : 'Ollama');
    return { label: '🟢 本机 ' + pvLabel + (cfg.model ? (' · ' + cfg.model) : ''), isAi: true };
  }

  function open(sourceText, options) {
    closeExisting();
    var opts = options || {};
    var aiConfig = opts.aiConfig || { enabled: false };
    var onDownload = typeof opts.onDownload === 'function' ? opts.onDownload : defaultDownload;
    var initialSource = String(sourceText || '').trim();
    var hasInitialSource = initialSource.length > 0;

    var host = document.createElement('div');
    host.className = HOST_CLASS;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    var shadow = host.attachShadow({ mode: 'open' });

    var style = document.createElement('style');
    style.textContent = [
      ':host{font-family:system-ui,-apple-system,sans-serif;}',
      '.backdrop{position:fixed;inset:0;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;}',
      '.dialog{width:min(820px,96vw);max-height:92vh;display:flex;flex-direction:column;background:#fff;color:#0f172a;border-radius:14px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden;}',
      '.head{display:flex;align-items:center;gap:10px;padding:13px 18px;border-bottom:1px solid #e2e8f0;flex-wrap:wrap;}',
      '.head h2{margin:0;font-size:15px;}',
      '.mode-pill{font-size:11.5px;padding:3px 9px;border-radius:999px;background:#f1f5f9;color:#475569;margin-left:auto;}',
      '.mode-pill.is-ai{background:#dcfce7;color:#166534;}',
      '.tabs{display:flex;gap:0;border-bottom:1px solid #e2e8f0;background:#f8fafc;padding:0 18px;}',
      '.tab{border:none;background:transparent;padding:9px 14px;font-size:12.5px;font-weight:600;color:#64748b;cursor:pointer;border-bottom:2px solid transparent;}',
      '.tab.is-active{color:#2563eb;border-bottom-color:#2563eb;}',
      '.controls{display:flex;gap:8px;flex-wrap:wrap;padding:10px 18px;background:#f8fafc;border-bottom:1px solid #e2e8f0;align-items:center;font-size:12.5px;}',
      'select,button,input[type="text"]{font:inherit;border-radius:7px;padding:6px 10px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;box-sizing:border-box;}',
      'button{cursor:pointer;}',
      'button.primary{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600;}',
      'button:disabled{opacity:.6;cursor:not-allowed;}',
      '.body{padding:12px 18px;flex:1;display:flex;flex-direction:column;gap:8px;min-height:240px;}',
      '.panel{display:flex;flex-direction:column;gap:8px;flex:1;}',
      '.panel[hidden]{display:none;}',
      'textarea{width:100%;flex:1;min-height:250px;box-sizing:border-box;font:13px/1.6 ui-monospace,Consolas,monospace;border:1px solid #cbd5e1;border-radius:8px;padding:10px;resize:vertical;}',
      '.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;}',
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
    h2.textContent = '✨ AI 智能生成 PPT';
    var modeInfo = describeAiMode(aiConfig);
    var modePill = document.createElement('span');
    modePill.className = 'mode-pill' + (modeInfo.isAi ? ' is-ai' : '');
    modePill.textContent = modeInfo.label;
    var cfgBtn = document.createElement('button');
    cfgBtn.type = 'button';
    cfgBtn.className = 'ai-pptx-open-cfg';
    cfgBtn.textContent = '⚙ 配置 AI';
    cfgBtn.style.cssText = 'font-size:12px;padding:4px 9px;';
    cfgBtn.addEventListener('click', function () {
      try {
        if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
          chrome.runtime.sendMessage({ type: 'CHATSAVOR_OPEN_OPTIONS', tab: 'automation' }, function () {
            void (chrome.runtime && chrome.runtime.lastError);
          });
          status.textContent = '已打开设置页「自动化与本地 AI」，配置完成后请重新打开本窗口。';
          return;
        }
        if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.openOptionsPage === 'function') {
          chrome.runtime.openOptionsPage();
          return;
        }
      } catch (ignored) {}
      status.textContent = '请在扩展弹窗点击 ⚙ 设置 → 「自动化与本地 AI」进行配置。';
    });
    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ai-pptx-close';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeExisting);
    head.appendChild(h2);
    head.appendChild(modePill);
    head.appendChild(cfgBtn);
    head.appendChild(closeBtn);

    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    var tabSource = document.createElement('button');
    tabSource.type = 'button';
    tabSource.className = 'tab ai-pptx-tab-source';
    tabSource.textContent = '① 主题 / 素材输入';
    var tabOutline = document.createElement('button');
    tabOutline.type = 'button';
    tabOutline.className = 'tab ai-pptx-tab-outline';
    tabOutline.textContent = '② 幻灯片大纲编辑';
    tabs.appendChild(tabSource);
    tabs.appendChild(tabOutline);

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
    genBtn.style.marginLeft = 'auto';
    genBtn.textContent = '✨ 生成 / 提炼大纲';
    controls.appendChild(countSel);
    controls.appendChild(styleSel);
    controls.appendChild(themeSel);
    controls.appendChild(genBtn);

    var body = document.createElement('div');
    body.className = 'body';
    var status = document.createElement('div');
    status.className = 'status';
    status.textContent = hasInitialSource
      ? '已自动带入当前内容，可在「① 主题 / 素材输入」自由修改或直接微调大纲。'
      : '请直接输入一句 PPT 主题（如「2027 年 AI Agent 趋势汇报」）或粘贴外部素材，然后点「生成 / 提炼大纲」。';

    // Panel 1: Free user input / source material
    var panelSource = document.createElement('div');
    panelSource.className = 'panel ai-pptx-panel-source';
    var titleRow = document.createElement('div');
    titleRow.className = 'row';
    var titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'ai-pptx-title-input';
    titleInput.placeholder = '可选：自定义 PPT 封面主标题';
    titleInput.value = String(opts.title || '');
    titleInput.style.flex = '1';
    var clearSrcBtn = document.createElement('button');
    clearSrcBtn.type = 'button';
    clearSrcBtn.className = 'ai-pptx-clear-source';
    clearSrcBtn.textContent = '清空重输';
    titleRow.appendChild(titleInput);
    titleRow.appendChild(clearSrcBtn);

    var sourceEditor = document.createElement('textarea');
    sourceEditor.className = 'ai-pptx-source-editor';
    sourceEditor.placeholder = '支持两种方式：\n1) 只输入一句话主题（开启 AI 后自动扩写完整大纲）\n2) 粘贴任意文章、周报、笔记或对话内容（离线也可智能分页）';
    sourceEditor.value = initialSource;
    panelSource.appendChild(titleRow);
    panelSource.appendChild(sourceEditor);

    // Panel 2: Outline editor
    var panelOutline = document.createElement('div');
    panelOutline.className = 'panel ai-pptx-panel-outline';
    var editor = document.createElement('textarea');
    editor.className = 'ai-pptx-editor';
    editor.placeholder = '# 封面标题\n\n## 第一页标题\n- 要点 1\n- 要点 2';
    panelOutline.appendChild(editor);

    body.appendChild(status);
    body.appendChild(panelSource);
    body.appendChild(panelOutline);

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
    dialog.appendChild(tabs);
    dialog.appendChild(controls);
    dialog.appendChild(body);
    dialog.appendChild(foot);
    backdrop.appendChild(dialog);
    shadow.appendChild(backdrop);
    (document.body || document.documentElement).appendChild(host);

    function switchTab(which) {
      var isSource = which === 'source';
      panelSource.hidden = !isSource;
      panelOutline.hidden = isSource;
      tabSource.classList.toggle('is-active', isSource);
      tabOutline.classList.toggle('is-active', !isSource);
    }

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
      var currentSource = sourceEditor.value.trim();
      if (!currentSource) {
        switchTab('source');
        status.textContent = '请先输入 PPT 主题或粘贴素材内容。';
        return Promise.resolve();
      }
      genBtn.disabled = true;
      status.textContent = aiConfig && aiConfig.enabled
        ? '正在调用 ' + modeInfo.label.replace(/^🟢\s*/, '') + ' 生成 PPT 大纲…'
        : '未启用 AI，正在使用离线结构化分页生成初始大纲…';
      return api.generateOutline(currentSource, aiConfig, {
        title: titleInput.value.trim(),
        slideCount: Number(countSel.value) || 8,
        style: styleSel.value
      }, opts.deps).then(function (res) {
        editor.value = res.outline || '';
        updateBadge();
        switchTab('outline');
        status.textContent = res.usedAi
          ? ('✅ 已由 ' + res.provider + (res.model ? (' / ' + res.model) : '') + ' 生成大纲，可继续编辑后导出。')
          : ('ℹ 已使用离线智能分页大纲（' + (res.fallbackReason === 'AI_DISABLED' ? '点击右上角「⚙ 配置 AI」启用本机或云端 Key 可获得 AI 扩写提炼' : ('降级原因：' + res.fallbackReason)) + '）。');
      }).finally(function () {
        genBtn.disabled = false;
      });
    }

    tabSource.addEventListener('click', function () { switchTab('source'); });
    tabOutline.addEventListener('click', function () { switchTab('outline'); });
    clearSrcBtn.addEventListener('click', function () {
      sourceEditor.value = '';
      sourceEditor.focus();
      status.textContent = '已清空素材，请输入一句话主题或粘贴新内容。';
    });
    editor.addEventListener('input', updateBadge);
    genBtn.addEventListener('click', runGenerate);

    expPptx.addEventListener('click', function () {
      var api = root.ChatSavorAiPptx;
      try {
        var out = api.exportPptx(editor.value, { theme: themeSel.value, title: titleInput.value.trim() });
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
      var html = slidesApi.build(editor.value, { title: titleInput.value.trim() || 'AI Slides' });
      var blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      onDownload(blob, 'chatsavor-ai-slides.slides.html');
      status.textContent = '✅ 已导出离线幻灯片：chatsavor-ai-slides.slides.html';
    });

    if (hasInitialSource) {
      runGenerate();
    } else {
      switchTab('source');
    }

    return { shadow: shadow, close: closeExisting, regenerate: runGenerate, switchTab: switchTab };
  }

  root.ChatSavorAiPptxModal = {
    HOST_CLASS: HOST_CLASS,
    describeAiMode: describeAiMode,
    open: open,
    close: closeExisting
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
