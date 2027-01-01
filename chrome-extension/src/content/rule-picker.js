// ChatSavor — visual site-rule picker for chat sites without a built-in adapter.
// Everything runs inside a Shadow DOM host that is fully destroyed on close.
;(function () {
  'use strict';

  var HOST_CLASS = 'ai-saver-rulepicker-host';
  var SEMANTIC_ATTRS = ['data-message-author-role', 'data-testid', 'data-role', 'role', 'data-author-role'];
  var RANDOM_PATTERNS = [
    /^(?:css|sc|jsx|svelte|svelte-[0-9a-z]+|emotion|styled|jss|tw|mui)-[0-9a-z]{3,}$/i,
    /^[a-z]{1,3}-[0-9a-f]{4,}$/i,
    /\d{4,}/,
    /^(?:_|-)?[a-z0-9]*[0-9a-f]{6,}$/i,
  ];

  function isRandomClass(name) {
    var value = String(name == null ? '' : name).trim();
    if (!value) return true;
    for (var i = 0; i < RANDOM_PATTERNS.length; i++) {
      if (RANDOM_PATTERNS[i].test(value)) return true;
    }
    return false;
  }

  function semanticClasses(el) {
    var list = [];
    var raw = (el && el.classList) ? Array.prototype.slice.call(el.classList) : [];
    for (var i = 0; i < raw.length && list.length < 2; i++) {
      if (isRandomClass(raw[i])) continue;
      if (raw[i].length > 40) continue;
      list.push(raw[i]);
    }
    return list;
  }

  function matchCount(selector) {
    if (!selector) return 0;
    try { return document.querySelectorAll(selector).length; } catch (ignored) { return 0; }
  }

  function attrSelector(el, attr) {
    if (!el || !el.getAttribute) return '';
    var value = el.getAttribute(attr);
    if (!value || value.length > 60) return '';
    return '[' + attr + '="' + String(value).replace(/"/g, '\\"') + '"]';
  }

  function cssEscapeIdent(name) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(name);
    return String(name).replace(/([^\w-])/g, '\\$1');
  }

  function tagSelector(el, classes) {
    var tag = (el && el.tagName ? el.tagName : 'div').toLowerCase();
    if (!classes.length) return tag;
    return tag + '.' + classes.map(cssEscapeIdent).join('.');
  }

  function pathSelector(el) {
    var parts = [];
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 4) {
      var classes = semanticClasses(node);
      var part = tagSelector(node, classes);
      if (node.parentNode) {
        var same = 0;
        var sameIndex = 0;
        var siblings = node.parentNode.children || [];
        for (var i = 0; i < siblings.length; i++) {
          if (siblings[i].tagName === node.tagName) {
            same++;
            if (siblings[i] === node) sameIndex = same;
          }
        }
        if (same > 1 && sameIndex > 0) part += ':nth-of-type(' + sameIndex + ')';
      }
      parts.unshift(part);
      if (node === document.body) break;
      node = node.parentNode;
      depth++;
    }
    return parts.join(' > ');
  }

  // Builds a selector that keeps matching the whole message list, not one node.
  function generateGeneralSelector(el, options) {
    var opts = options || {};
    var target = el;
    if (!target || target.nodeType !== 1) return { selector: '', count: 0, strategy: 'none', candidates: [] };
    var candidates = [];
    var node = target;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
      for (var i = 0; i < SEMANTIC_ATTRS.length; i++) {
        var selector = attrSelector(node, SEMANTIC_ATTRS[i]);
        if (!selector) continue;
        var count = matchCount(selector);
        if (count > 0) candidates.push({ selector: selector, count: count, strategy: SEMANTIC_ATTRS[i] });
      }
      var classes = semanticClasses(node);
      if (classes.length) {
        var classSelector = tagSelector(node, classes);
        var classCount = matchCount(classSelector);
        if (classCount > 0) candidates.push({ selector: classSelector, count: classCount, strategy: 'class' });
      }
      node = node.parentElement;
      depth++;
    }
    if (!candidates.length) {
      var fallback = pathSelector(target);
      candidates.push({ selector: fallback, count: matchCount(fallback), strategy: 'path' });
    }
    var best = candidates[0];
    for (var c = 1; c < candidates.length; c++) {
      var item = candidates[c];
      // Prefer semantic attributes, and among them the broadest stable match.
      var bestSemantic = best.strategy !== 'class' && best.strategy !== 'path';
      var itemSemantic = item.strategy !== 'class' && item.strategy !== 'path';
      if (itemSemantic && !bestSemantic) { best = item; continue; }
      if (itemSemantic === bestSemantic && item.count > best.count) best = item;
      if (itemSemantic && bestSemantic && item.count > best.count) best = item;
    }
    var minimum = typeof opts.min === 'number' ? opts.min : 1;
    if (best.count < minimum) {
      var wide = pathSelector(target);
      var wideCount = matchCount(wide);
      if (wideCount > best.count) best = { selector: wide, count: wideCount, strategy: 'path' };
    }
    return { selector: best.selector, count: best.count, strategy: best.strategy, candidates: candidates };
  }

  function hostPattern() {
    var host = location.hostname || '';
    try {
      if (window.ChatSavorDOM && typeof window.ChatSavorDOM.host === 'function') host = window.ChatSavorDOM.host();
    } catch (ignored) {}
    return String(host || '').toLowerCase();
  }

  function storageLocal() {
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) return chrome.storage.local;
    } catch (ignored) {}
    return null;
  }

  function readRules(callback) {
    var local = storageLocal();
    if (!local) { callback([]); return; }
    try {
      local.get('customRules', function (result) {
        var rules = [];
        try { rules = JSON.parse((result && result.customRules) || '[]'); } catch (ignored) { rules = []; }
        callback(Array.isArray(rules) ? rules : []);
      });
    } catch (ignored) { callback([]); }
  }

  function saveRule(rule, callback) {
    var local = storageLocal();
    var pattern = String(rule && rule.hostPattern || '').toLowerCase();
    if (!local || !pattern || !rule.responseSelector) { callback(false); return; }
    readRules(function (rules) {
      var next = rules.filter(function (item) {
        return item && String(item.hostPattern || '').toLowerCase() !== pattern;
      });
      next.push({
        hostPattern: pattern,
        responseSelector: rule.responseSelector,
        userSelector: rule.userSelector || '',
      });
      try {
        local.set({ customRules: JSON.stringify(next) }, function () { callback(true); });
      } catch (ignored) { callback(false); }
    });
  }

  function activate() {
    try {
      if (window.ChatSavorGeneric && typeof window.ChatSavorGeneric.startWithCustomRules === 'function') {
        window.ChatSavorGeneric.startWithCustomRules();
        return true;
      }
    } catch (ignored) {}
    return false;
  }

  var CSS = [
    ':host{all:initial}',
    '.overlay{position:fixed;inset:0;z-index:2147483646;pointer-events:none}',
    '.mask{position:fixed;border:2px solid #4f46e5;background:rgba(79,70,229,.14);border-radius:6px;pointer-events:none;transition:all 60ms linear}',
    '.panel{position:fixed;left:50%;transform:translateX(-50%);bottom:20px;width:min(680px,calc(100vw - 32px));pointer-events:auto;background:#fff;color:#0f172a;border-radius:14px;box-shadow:0 20px 48px rgba(15,23,42,.28);font:13px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif;overflow:hidden}',
    '.panel-head{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #e2e8f0;background:#f8fafc}',
    '.step{font-size:11px;font-weight:700;color:#fff;background:#4f46e5;border-radius:999px;padding:2px 8px;flex:none}',
    '.title{font-weight:600;font-size:13.5px}',
    '.close{margin-left:auto;border:none;background:transparent;cursor:pointer;font-size:16px;color:#64748b;line-height:1;padding:2px 6px;border-radius:6px}',
    '.close:hover{background:#e2e8f0;color:#0f172a}',
    '.body{padding:12px 16px;display:flex;flex-direction:column;gap:8px}',
    '.hint{color:#64748b;font-size:12px}',
    '.cand{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;background:#f1f5f9;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;word-break:break-all;color:#1e293b}',
    '.count{font-size:12px;font-weight:600;color:#059669}',
    '.count.bad{color:#dc2626}',
    '.actions{display:flex;gap:8px;padding:0 16px 14px;flex-wrap:wrap}',
    'button{font:inherit;border-radius:9px;padding:8px 14px;cursor:pointer;border:1px solid #e2e8f0;background:#fff;color:#0f172a}',
    'button:hover{border-color:#4f46e5;color:#4f46e5}',
    'button.primary{background:#4f46e5;color:#fff;border-color:#4f46e5;font-weight:600}',
    'button.primary:hover{background:#4338ca;color:#fff}',
    'button.ghost{border:none;background:transparent;color:#64748b}',
    '@media (prefers-color-scheme:dark){.panel{background:#1e293b;color:#f1f5f9}.panel-head{background:#0f172a;border-color:#334155}.cand{background:#0f172a;border-color:#334155;color:#cbd5e1}.hint{color:#94a3b8}button{background:#1e293b;border-color:#334155;color:#e2e8f0}}',
  ].join('\n');

  var active = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function close() {
    if (!active) return;
    var state = active;
    active = null;
    if (state.closeTimer) { clearTimeout(state.closeTimer); state.closeTimer = null; }
    document.removeEventListener('mousemove', state.onMove, true);
    document.removeEventListener('click', state.onClick, true);
    document.removeEventListener('keydown', state.onKey, true);
    if (state.onScroll) document.removeEventListener('scroll', state.onScroll, true);
    try { state.host.remove(); } catch (ignored) {}
    if (state.onClose) { try { state.onClose(); } catch (ignored) {} }
    return state.result || null;
  }

  function render(state) {
    if (!state.shadow) return;
    var body = state.bodyEl;
    body.innerHTML = '';
    var stepLabel = state.step === 'response' ? '步骤 1 / 2' : '步骤 2 / 2';
    state.stepEl.textContent = stepLabel;
    state.titleEl.textContent = state.step === 'response' ? '选择一条 AI 回复' : '选择一条用户提问（可跳过）';
    body.appendChild(el('p', 'hint', state.step === 'response'
      ? '鼠标移动到 AI 回复上，点击即可锁定回复区域的通用选择器。'
      : '点击任意一条用户消息以锁定提问选择器；也可以直接跳到保存。'));
    body.appendChild(el('div', 'cand', state.preview || '（移动鼠标查看候选选择器）'));
    var count = el('div', 'count' + (state.previewCount ? '' : ' bad'),
      state.preview ? (state.previewCount ? '匹配 ' + state.previewCount + ' 条' : '当前选择器未匹配到节点') : '匹配 0 条');
    body.appendChild(count);

    if (!state.actionsEl) return;
    state.actionsEl.innerHTML = '';
    if (state.step === 'user') {
      var skip = el('button', 'ghost', '跳过，仅用回复规则');
      skip.type = 'button';
      skip.addEventListener('click', function (event) {
        event.preventDefault(); event.stopPropagation();
        state.userSelector = '';
        finish(state);
      });
      state.actionsEl.appendChild(skip);
    }
    var save = el('button', 'primary', '保存并启用');
    save.type = 'button';
    save.disabled = !state.responseSelector;
    save.addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      finish(state);
    });
    state.actionsEl.appendChild(save);
    var cancel = el('button', 'ghost', '取消');
    cancel.type = 'button';
    cancel.addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      state.result = null;
      close();
    });
    state.actionsEl.appendChild(cancel);
  }

  function formatRuleShareJson(rule) {
    if (!rule) return '';
    if (window.ChatSavorRuleShare && typeof window.ChatSavorRuleShare.exportRulesJson === 'function') {
      return window.ChatSavorRuleShare.exportRulesJson([rule]);
    }
    return JSON.stringify({
      schema: 'chatsavor-rule/v1',
      exportedAt: new Date().toISOString(),
      count: 1,
      rules: [{
        hostPattern: String(rule.hostPattern || '').trim().toLowerCase(),
        responseSelector: String(rule.responseSelector || '').trim(),
        userSelector: String(rule.userSelector || '').trim()
      }]
    }, null, 2);
  }

  function showSavedToast(rule) {
    try {
      var toast = document.createElement('div');
      toast.className = 'cs-rp-saved-toast';
      toast.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;background:#111827;color:#f9fafb;padding:10px 14px;border-radius:10px;box-shadow:0 10px 28px rgba(0,0,0,.3);font:12.5px/1.5 system-ui,-apple-system,sans-serif;display:flex;align-items:center;gap:10px;';
      var text = document.createElement('span');
      text.textContent = '已保存站点规则（' + (rule.hostPattern || '') + '）';
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.textContent = '复制分享 JSON';
      copyBtn.style.cssText = 'cursor:pointer;border:1px solid #4f46e5;background:#4f46e5;color:#fff;border-radius:6px;padding:4px 9px;font-size:12px;';
      copyBtn.addEventListener('click', function () {
        var json = formatRuleShareJson(rule);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(json).then(function () { copyBtn.textContent = '✓ 已复制'; }).catch(function () {});
        }
      });
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'cursor:pointer;border:none;background:transparent;color:#9ca3af;font-size:15px;';
      closeBtn.addEventListener('click', function () { if (toast.parentNode) toast.parentNode.removeChild(toast); });
      toast.appendChild(text);
      toast.appendChild(copyBtn);
      toast.appendChild(closeBtn);
      (document.body || document.documentElement).appendChild(toast);
      setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 7000);
    } catch (ignored) {}
  }

  function finish(state) {
    if (!state.responseSelector) { state.statusEl.textContent = '请先选择 AI 回复区域。'; return; }
    var rule = {
      hostPattern: state.hostPattern,
      responseSelector: state.responseSelector,
      userSelector: state.userSelector || '',
    };
    state.result = rule;
    if (state.statusEl) state.statusEl.textContent = '正在保存规则…';
    saveRule(rule, function (ok) {
      state.result = ok ? rule : null;
      if (ok) {
        activate();
        showSavedToast(rule);
      }
      close();
    });
  }

  function paint(state, target) {
    if (!target || target === state.host || state.host.contains(target)) {
      state.mask.style.display = 'none';
      return;
    }
    var rect = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
    if (!rect || (!rect.width && !rect.height)) { state.mask.style.display = 'none'; return; }
    state.mask.style.display = 'block';
    state.mask.style.top = Math.max(0, rect.top) + 'px';
    state.mask.style.left = Math.max(0, rect.left) + 'px';
    state.mask.style.width = Math.max(0, rect.width) + 'px';
    state.mask.style.height = Math.max(0, rect.height) + 'px';
    var generated = generateGeneralSelector(target);
    state.preview = generated.selector;
    state.previewCount = generated.count;
    state.hovered = target;
    render(state);
  }

  function open(options) {
    var opts = options || {};
    if (active) close();
    var previousFocus = document.activeElement;
    var host = document.createElement('div');
    host.className = HOST_CLASS;
    host.style.position = 'fixed';
    host.style.inset = '0';
    host.style.zIndex = '2147483646';
    host.style.pointerEvents = 'none';
    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    var overlay = el('div', 'overlay');
    var mask = el('div', 'mask');
    mask.style.display = 'none';
    overlay.appendChild(mask);
    var panel = el('div', 'panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '站点规则拾取器');
    var head = el('div', 'panel-head');
    var stepEl = el('span', 'step', '步骤 1 / 2');
    var titleEl = el('span', 'title', '选择一条 AI 回复');
    var closeBtn = el('button', 'close', '✕');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭拾取器');
    head.appendChild(stepEl); head.appendChild(titleEl); head.appendChild(closeBtn);
    var bodyEl = el('div', 'body');
    var statusEl = el('p', 'hint', '');
    var actionsEl = el('div', 'actions');
    panel.appendChild(head); panel.appendChild(bodyEl); panel.appendChild(statusEl); panel.appendChild(actionsEl);
    overlay.appendChild(panel);
    shadow.appendChild(overlay);

    var state = {
      host: host,
      shadow: shadow,
      mask: mask,
      bodyEl: bodyEl,
      actionsEl: actionsEl,
      stepEl: stepEl,
      titleEl: titleEl,
      statusEl: statusEl,
      step: 'response',
      hostPattern: String(opts.hostPattern || hostPattern()),
      responseSelector: '',
      userSelector: '',
      preview: '',
      previewCount: 0,
      hovered: null,
      result: null,
      previousFocus: previousFocus,
      onClose: opts.onClose || null,
    };

    state.onMove = function (event) {
      if (!active) return;
      var path = event.composedPath ? event.composedPath() : [];
      if (path.indexOf(host) !== -1) return;
      paint(state, path.length ? path[0] : event.target);
    };
    state.onClick = function (event) {
      if (!active) return;
      var path = event.composedPath ? event.composedPath() : [];
      // Clicks inside our own shadow UI must reach the panel buttons untouched.
      if (path.indexOf(host) !== -1) return;
      var target = path.length ? path[0] : event.target;
      if (!target || target === host) return;
      event.preventDefault();
      event.stopPropagation();
      var generated = generateGeneralSelector(target);
      if (!generated.selector) { state.statusEl.textContent = '无法为这个元素生成选择器，请换一个位置试试。'; return; }
      if (state.step === 'response') {
        state.responseSelector = generated.selector;
        state.step = 'user';
        state.preview = generated.selector;
        state.previewCount = generated.count;
        render(state);
        return;
      }
      state.userSelector = generated.selector;
      finish(state);
    };
    state.onKey = function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        state.result = null;
        close();
      }
    };
    closeBtn.addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      state.result = null;
      close();
    });

    (document.body || document.documentElement).appendChild(host);
    document.addEventListener('mousemove', state.onMove, true);
    document.addEventListener('click', state.onClick, true);
    document.addEventListener('keydown', state.onKey, true);
    active = state;
    render(state);
    return { open: true, hostPattern: state.hostPattern, step: state.step };
  }

  function captureDomStructure(el, maxDepth) {
    var depth = typeof maxDepth === 'number' && maxDepth > 0 ? Math.min(maxDepth, 12) : 8;
    var host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '';
    var chain = [];
    var node = el;
    for (var i = 0; i < depth && node && node.nodeType === 1; i++, node = node.parentElement) {
      var attrs = [];
      if (node.attributes) {
        for (var j = 0; j < node.attributes.length; j++) {
          var a = node.attributes[j];
          if (a && a.name && a.name.indexOf('data-') === 0) {
            attrs.push(a.name + '=' + String(a.value || '').slice(0, 40));
          }
        }
      }
      var cls = node.getAttribute ? (node.getAttribute('class') || '') : '';
      chain.push({
        level: i,
        tag: node.tagName ? node.tagName.toLowerCase() : '',
        id: node.id || '',
        role: (node.getAttribute && node.getAttribute('role')) || '',
        className: cls.slice(0, 140),
        dataAttrs: attrs
      });
    }
    var suggested = el && el.nodeType === 1 ? generateGeneralSelector(el) : { selector: '', count: 0 };
    return {
      host: host,
      suggestedSelector: suggested.selector || '',
      matchCount: suggested.count || 0,
      chain: chain
    };
  }

  function openInspectMode(options) {
    var opts = options || {};
    close();
    var host = document.createElement('div');
    host.className = HOST_CLASS;
    var shadow = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = [
      ':host{all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:system-ui,-apple-system,sans-serif;}',
      '.cs-rp-box{position:fixed;border:2px solid #0ea5e9;background:rgba(14,165,233,0.14);border-radius:6px;pointer-events:none;box-sizing:border-box;}',
      '.cs-rp-panel{position:fixed;top:16px;right:16px;pointer-events:auto;background:#111827;color:#f9fafb;padding:12px 14px;border-radius:10px;width:300px;box-shadow:0 12px 32px rgba(0,0,0,.35);font-size:12.5px;line-height:1.5;}',
      '.cs-rp-title{font-weight:700;margin-bottom:4px;}',
      '.cs-rp-row{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;}',
      'button{pointer-events:auto;cursor:pointer;border:1px solid #374151;background:#1f2937;color:#f9fafb;border-radius:6px;padding:4px 10px;font-size:12px;}',
    ].join('');
    shadow.appendChild(style);
    var box = document.createElement('div');
    box.className = 'cs-rp-box';
    var panel = document.createElement('div');
    panel.className = 'cs-rp-panel';
    var titleEl = document.createElement('div');
    titleEl.className = 'cs-rp-title';
    titleEl.textContent = 'ChatSavor DOM 结构采样';
    var statusEl = document.createElement('div');
    statusEl.textContent = '请点击任意一条 AI 回复文字（仅抓取标签与类名，不含正文）';
    var row = document.createElement('div');
    row.className = 'cs-rp-row';
    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = '取消 (Esc)';
    row.appendChild(cancelBtn);
    panel.appendChild(titleEl);
    panel.appendChild(statusEl);
    panel.appendChild(row);
    shadow.appendChild(box);
    shadow.appendChild(panel);

    var state = { host: host, mask: box, box: box, statusEl: statusEl, onClose: opts.onClose || null, hostPattern: location.hostname || '', captured: false, closeTimer: null };
    state.onMove = function (event) {
      if (!active || state.captured) return;
      var path = event.composedPath ? event.composedPath() : [];
      if (path.indexOf(host) !== -1) return;
      var target = path.length ? path[0] : event.target;
      if (!target || target === host || host.contains(target)) {
        box.style.display = 'none';
        return;
      }
      var rect = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
      if (!rect || (!rect.width && !rect.height)) {
        box.style.display = 'none';
        return;
      }
      box.style.display = 'block';
      box.style.top = Math.max(0, rect.top) + 'px';
      box.style.left = Math.max(0, rect.left) + 'px';
      box.style.width = Math.max(0, rect.width) + 'px';
      box.style.height = Math.max(0, rect.height) + 'px';
    };
    state.onScroll = function () {
      if (!active) return;
      box.style.display = 'none';
    };
    state.onClick = function (event) {
      if (!active || state.captured) return;
      var path = event.composedPath ? event.composedPath() : [];
      if (path.indexOf(host) !== -1) return;
      var target = path.length ? path[0] : event.target;
      if (!target || target === host) return;
      event.preventDefault();
      event.stopPropagation();
      state.captured = true;
      var snapshot = captureDomStructure(target, 8);
      var json = JSON.stringify(snapshot, null, 2);
      var copyPromise = (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function')
        ? navigator.clipboard.writeText(json).then(function () { return true; }).catch(function () { return false; })
        : Promise.resolve(false);
      copyPromise.then(function (ok) {
        if (!active || active !== state) return;
        statusEl.textContent = ok
          ? '已复制匿名 DOM 结构 JSON（不含正文），可直接发给开发者修复！'
          : '采样完成但剪贴板写入失败，请重试或改用页面「站点规则拾取」。';
        state.closeTimer = setTimeout(function () {
          if (active === state) close();
        }, ok ? 1600 : 2500);
      });
    };
    state.onKey = function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    cancelBtn.addEventListener('click', function (event) {
      event.preventDefault(); event.stopPropagation();
      close();
    });

    (document.body || document.documentElement).appendChild(host);
    document.addEventListener('mousemove', state.onMove, true);
    document.addEventListener('click', state.onClick, true);
    document.addEventListener('keydown', state.onKey, true);
    document.addEventListener('scroll', state.onScroll, true);
    active = state;
    return { open: true, mode: 'inspect', hostPattern: state.hostPattern };
  }

  function exportRuleAsPack(rule) {
    var r = rule || {};
    var host = String(r.hostPattern || (typeof location !== 'undefined' && location.hostname) || '').trim();
    var responseSelector = String(r.responseSelector || '').trim();
    if (!host || !responseSelector) return { ok: false, error: '缺少 hostPattern 或 responseSelector', json: '' };
    var cleanRule = {
      name: String(r.name || host).slice(0, 60),
      hostPattern: host,
      responseSelector: responseSelector
    };
    if (r.userSelector) cleanRule.userSelector = String(r.userSelector);
    if (r.turnSelector) cleanRule.turnSelector = String(r.turnSelector);
    var pack = {
      format: 'chatsavor-eco-pack',
      schemaVersion: 1,
      name: '站点规则_' + host,
      description: '由 ChatSavor 规则拾取器导出的单条站点适配规则',
      author: 'community',
      version: '1.0.0',
      siteRules: [cleanRule],
      cardThemes: [],
      redactionRules: [],
      autoRules: []
    };
    return {
      ok: true,
      filename: ('chatsavor_rule_' + host.replace(/[^a-zA-Z0-9.\-]/g, '_')) + '.chatsavor.json',
      pack: pack,
      json: JSON.stringify(pack, null, 2)
    };
  }

  var api = {
    open: open,
    openInspectMode: openInspectMode,
    captureDomStructure: captureDomStructure,
    exportRuleAsPack: exportRuleAsPack,
    close: close,
    isOpen: function () { return !!active; },
    generateGeneralSelector: generateGeneralSelector,
    isRandomClass: isRandomClass,
    saveRule: saveRule,
    formatRuleShareJson: formatRuleShareJson,
    readRules: readRules,
    HOST_CLASS: HOST_CLASS,
  };

  if (typeof window !== 'undefined') window.ChatSavorRulePicker = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorRulePicker = api;
})();
