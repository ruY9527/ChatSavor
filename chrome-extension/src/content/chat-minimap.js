// ChatSavor — in-page floating conversation outline (Chat Minimap).
// Shadow DOM isolated, zero network, zero prose persistence, fully disposable.
// Exposed as window.ChatSavorMinimap.
(function () {
  'use strict';

  if (window.ChatSavorMinimap && typeof window.ChatSavorMinimap.dispose === 'function') {
    try { window.ChatSavorMinimap.dispose(); } catch (ignored) {}
  }

  var HOST_CLASS = 'ai-saver-minimap-host';
  var FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'starred', label: '★ 星标' },
    { key: 'code', label: '代码' },
    { key: 'math', label: '公式' },
    { key: 'table', label: '表格' },
    { key: 'new', label: '仅新增' },
    { key: 'highlighted', label: '✎ 含高亮' },
  ];

  var CSS = [
    ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans SC",sans-serif;font-size:13px;line-height:1.45;color-scheme:light}',
    '@media print { :host { display: none !important; } }',
    '[hidden]{display:none !important}',
    '.mm-root{--mm-bg:#ffffff;--mm-surface:#f8fafc;--mm-surface-2:#f1f5f9;--mm-text:#0f172a;--mm-text-2:#334155;--mm-muted:#64748b;--mm-border:#e2e8f0;--mm-accent:#4f46e5;--mm-accent-soft:#eef2ff;--mm-success:#059669;--mm-gold:#d97706;--mm-shadow:0 18px 48px rgba(15,23,42,.16);display:inline-block;box-sizing:border-box;font-family:inherit}',
    '.mm-root.dark{color-scheme:dark;--mm-bg:#1f2937;--mm-surface:#111827;--mm-surface-2:#0b1220;--mm-text:#f1f5f9;--mm-text-2:#cbd5e1;--mm-muted:#94a3b8;--mm-border:#475569;--mm-accent:#818cf8;--mm-accent-soft:rgba(99,102,241,.18);--mm-success:#34d399;--mm-gold:#fbbf24;--mm-shadow:0 18px 48px rgba(0,0,0,.48)}',
    '.mm-root *{box-sizing:border-box}',
    'button,input{font:inherit}',
    'button{cursor:pointer}',
    'button:focus-visible,input:focus-visible{outline:2px solid var(--mm-accent);outline-offset:2px}',
    '.mm-rail{display:flex;flex-direction:column;align-items:center;gap:4px;width:20px;padding:6px 0 8px;background:color-mix(in srgb,var(--mm-bg) 78%,transparent);background:rgba(255,255,255,.78);backdrop-filter:blur(10px);border:1px solid var(--mm-border);border-right:none;border-radius:12px 0 0 12px;box-shadow:0 6px 20px rgba(15,23,42,.10);pointer-events:auto;user-select:none}',
    '.mm-root.dark .mm-rail{background:rgba(17,24,39,.82)}',
    '.mm-expand{width:16px;height:16px;border:none;background:transparent;color:var(--mm-muted);font-size:12px;line-height:16px;padding:0;border-radius:4px;display:flex;align-items:center;justify-content:center}',
    '.mm-expand:hover{color:var(--mm-accent);background:var(--mm-accent-soft)}',
    '.mm-count{font-size:9px;line-height:1.2;font-weight:700;color:var(--mm-accent);background:var(--mm-accent-soft);border-radius:999px;padding:1px 4px;min-width:14px;text-align:center;font-variant-numeric:tabular-nums}',
    '.mm-grip{width:14px;height:12px;display:flex;align-items:center;justify-content:center;font-size:10px;color:var(--mm-muted);cursor:grab;opacity:.65;line-height:1}',
    '.mm-grip:active{cursor:grabbing}',
    '.mm-ticks{display:flex;flex-direction:column;align-items:center;gap:5px;padding:2px 0;max-height:56vh;overflow:hidden}',
    '.mm-tick{width:8px;height:3px;padding:0;border:none;border-radius:999px;background:var(--mm-muted);opacity:.5;transition:width 140ms ease,background 140ms ease,opacity 140ms ease;flex:none}',
    '.mm-tick:hover{opacity:.9;width:12px}',
    '.mm-tick.is-current{width:14px;opacity:1;background:var(--mm-accent)}',
    '.mm-tick.is-starred{background:var(--mm-gold);opacity:1}',
    '.mm-tick.is-new{box-shadow:0 0 0 2px color-mix(in srgb,var(--mm-success) 35%,transparent);box-shadow:0 0 0 2px rgba(16,185,129,.35)}',
    '.mm-tick.is-current.is-starred{background:var(--mm-gold)}',
    '.mm-compact{width:28px;height:28px;border-radius:999px;border:1px solid var(--mm-border);background:var(--mm-bg);color:var(--mm-text-2);box-shadow:0 6px 18px rgba(15,23,42,.16);font-size:14px;line-height:26px;padding:0;pointer-events:auto}',
    '.mm-compact:hover{color:var(--mm-accent);border-color:var(--mm-accent)}',
    '.mm-drawer{width:280px;max-width:calc(100vw - 24px);max-height:72vh;display:flex;flex-direction:column;background:var(--mm-bg);color:var(--mm-text);border:1px solid var(--mm-border);border-radius:14px;box-shadow:var(--mm-shadow);overflow:hidden;pointer-events:auto}',
    '.mm-head{display:flex;align-items:center;gap:6px;padding:10px 10px 8px 8px;border-bottom:1px solid var(--mm-border);background:var(--mm-surface);flex:none}',
    '.mm-head .mm-grip{flex:none}',
    '.mm-title{flex:1;min-width:0;font-size:13px;font-weight:700;color:var(--mm-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.mm-pin,.mm-collapse{width:24px;height:24px;border:none;border-radius:7px;background:transparent;color:var(--mm-muted);padding:0;font-size:12px;display:flex;align-items:center;justify-content:center;flex:none}',
    '.mm-pin:hover,.mm-collapse:hover{background:var(--mm-accent-soft);color:var(--mm-accent)}',
    '.mm-pin.is-pinned{color:var(--mm-accent);background:var(--mm-accent-soft)}',
    '.mm-search-wrap{padding:8px 10px 4px;flex:none}',
    '.mm-search{width:100%;border:1px solid var(--mm-border);border-radius:8px;padding:6px 9px;background:var(--mm-surface);color:var(--mm-text);font-size:12px}',
    '.mm-search::placeholder{color:var(--mm-muted)}',
    '.mm-chips{display:flex;flex-wrap:wrap;gap:5px;padding:6px 10px 8px;flex:none}',
    '.mm-chip{display:inline-flex;align-items:center;gap:3px;border:1px solid var(--mm-border);border-radius:999px;padding:3px 8px;background:var(--mm-bg);color:var(--mm-text-2);font-size:11px;line-height:1.4;white-space:nowrap}',
    '.mm-chip:hover{border-color:var(--mm-accent);color:var(--mm-accent)}',
    '.mm-chip.is-active{background:var(--mm-accent-soft);border-color:var(--mm-accent);color:var(--mm-accent);font-weight:600}',
    '.mm-chip-n{font-size:10px;color:var(--mm-muted);font-variant-numeric:tabular-nums}',
    '.mm-list{flex:1;min-height:80px;overflow:auto;overscroll-behavior:contain;padding:6px 6px 8px}',
    '.mm-empty{padding:18px 8px;text-align:center;color:var(--mm-muted);font-size:12px}',
    '.mm-item{position:relative;display:flex;flex-direction:column;border:1px solid transparent;border-radius:9px;margin:0 0 4px;background:transparent;cursor:pointer;transition:background 120ms ease,border-color 120ms ease}',
    '.mm-item:hover{background:var(--mm-surface)}',
    '.mm-item.is-current{background:var(--mm-accent-soft);border-color:color-mix(in srgb,var(--mm-accent) 30%,transparent);border-color:rgba(99,102,241,.28)}',
    '.mm-item.is-selected{border-color:var(--mm-accent)}',
    '.mm-row{display:flex;align-items:flex-start;gap:5px;padding:7px 6px 7px 8px}',
    '.mm-current-bar{position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:999px;background:transparent;flex:none}',
    '.mm-item.is-current .mm-current-bar{background:var(--mm-accent)}',
    '.mm-check{width:14px;height:14px;margin:2px 0 0;accent-color:var(--mm-accent);flex:none;opacity:0;transition:opacity 120ms ease;cursor:pointer}',
    '.mm-item:hover .mm-check,.mm-item.is-selected .mm-check,.mm-item:focus-within .mm-check,.mm-root.has-selection .mm-check{opacity:1}',
    '.mm-num{font-size:10.5px;font-weight:700;color:var(--mm-accent);font-variant-numeric:tabular-nums;padding-top:2px;flex:none;min-width:22px}',
    '.mm-content{flex:1;min-width:0;cursor:pointer}',
    '.mm-question{font-size:12.5px;font-weight:500;color:var(--mm-text);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}',
    '.mm-meta{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:4px;font-size:10px;color:var(--mm-muted)}',
    '.mm-len{font-variant-numeric:tabular-nums}',
    '.mm-tag{display:inline-flex;align-items:center;justify-content:center;border-radius:4px;padding:0 4px;background:var(--mm-surface-2);color:var(--mm-text-2);font-size:9.5px;line-height:1.5;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
    '.mm-new-badge{font-size:9px;font-weight:700;color:var(--mm-success);background:rgba(16,185,129,.12);border-radius:4px;padding:0 4px;line-height:1.5}',
    '.mm-hl-badge{display:inline-flex;align-items:center;gap:1px;font-size:9px;font-weight:700;color:#b45309;background:rgba(245,158,11,.16);border-radius:4px;padding:0 4px;line-height:1.5;white-space:nowrap}',
    '.mm-root.dark .mm-hl-badge{color:#fbbf24;background:rgba(245,158,11,.22)}',
    '.mm-tick.has-highlight{box-shadow:0 0 0 2px rgba(245,158,11,.55)}',
    '.mm-actions{display:flex;align-items:center;gap:1px;flex:none;padding-top:1px}',
    '.mm-star,.mm-heading-toggle{width:20px;height:20px;border:none;background:transparent;color:var(--mm-muted);font-size:12px;line-height:20px;padding:0;border-radius:5px;display:flex;align-items:center;justify-content:center;flex:none}',
    '.mm-star:hover,.mm-heading-toggle:hover{background:var(--mm-surface-2);color:var(--mm-accent)}',
    '.mm-star.is-starred{color:var(--mm-gold)}',
    '.mm-hit{background:rgba(250,204,21,.45);color:inherit;border-radius:2px;padding:0 1px}',
    '.mm-root.dark .mm-hit{background:rgba(250,204,21,.32)}',
    '.mm-subtitles{display:flex;flex-direction:column;gap:1px;padding:0 8px 7px 30px}',
    '.mm-subitem{display:flex;align-items:center;gap:5px;width:100%;border:none;background:transparent;color:var(--mm-text-2);text-align:left;font-size:11px;line-height:1.4;padding:3px 5px;border-radius:5px;cursor:pointer}',
    '.mm-subitem:hover{background:var(--mm-surface-2);color:var(--mm-accent)}',
    '.mm-subitem.mm-h3{padding-left:13px;color:var(--mm-muted)}',
    '.mm-submark{font-size:9px;font-weight:700;color:var(--mm-accent);flex:none;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}',
    '.mm-subtext{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.mm-footer{flex:none;border-top:1px solid var(--mm-border);background:var(--mm-surface);padding:7px 8px}',
    '.mm-default-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap}',
    '.mm-default-actions button,.mm-batch-bar button{border:1px solid var(--mm-border);border-radius:7px;background:var(--mm-bg);color:var(--mm-text-2);font-size:11px;line-height:1.4;padding:4px 7px;white-space:nowrap}',
    '.mm-default-actions button:hover,.mm-batch-bar button:hover{border-color:var(--mm-accent);color:var(--mm-accent);background:var(--mm-accent-soft)}',
    '.mm-batch-bar{display:flex;align-items:center;gap:4px;flex-wrap:wrap}',
    '.mm-selected-count{font-size:11px;font-weight:700;color:var(--mm-accent);margin-right:2px;white-space:nowrap}',
    '.mm-batch-bar .mm-preview{background:var(--mm-accent);border-color:var(--mm-accent);color:#fff;font-weight:600}',
    '.mm-batch-bar .mm-preview:hover{background:#4338ca;color:#fff}',
    '.mm-batch-bar .mm-copy{font-weight:600;color:var(--mm-accent)}',
    '.mm-batch-bar .mm-cancel{color:var(--mm-muted)}',
    '.mm-tooltip{position:absolute;right:calc(100% + 8px);top:50%;transform:translateY(-50%);width:max-content;min-width:140px;max-width:260px;box-sizing:border-box;padding:7px 10px;border-radius:8px;background:rgba(15,23,42,.94);color:#f8fafc;font-size:11.5px;line-height:1.45;white-space:normal;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;box-shadow:0 8px 24px rgba(2,6,23,.35);pointer-events:none;z-index:2}',
    '.mm-tooltip[hidden]{display:none}',
    '.mm-root.dark .mm-tooltip{background:rgba(2,6,23,.95);border:1px solid rgba(148,163,184,.25)}',
    '.mm-toast{position:absolute;right:calc(100% + 10px);bottom:0;width:max-content;min-width:120px;max-width:260px;box-sizing:border-box;padding:7px 10px;border-radius:8px;background:rgba(15,23,42,.94);color:#f8fafc;font-size:11.5px;line-height:1.45;white-space:normal;word-break:break-word;box-shadow:0 8px 24px rgba(2,6,23,.32);pointer-events:none;z-index:3}',
  ].join('\n');

  var state = {
    adapter: null,
    url: '',
    urlHash: '',
    items: [],
    itemById: {},
    headingCache: {},
    expandedHeadings: {},
    starred: {},
    selected: {},
    lastClickedId: null,
    search: '',
    filter: 'all',
    currentId: null,
    expanded: false,
    manual: false,
    pinned: false,
    dockTop: null,
    cursor: null,
    routeActive: true,
    renderedSignature: '',
    tickSignature: '',
    token: 0,
  };

  var host = null;
  var shadow = null;
  var refs = {};
  var cardCache = new Map();
  var emptyNode = null;
  var syncInterval = null;
  var toastTimer = null;
  var pulseRecord = null;
  var io = null;
  var resizeObserver = null;
  var listenersBound = false;
  var disposed = false;
  var suppressNextTickClick = false;
  var activeDragCleanup = null;
  var themeMedia = null;
  var onThemeChange = null;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function append(parent) {
    for (var i = 1; i < arguments.length; i++) {
      var node = arguments[i];
      if (node) parent.appendChild(node);
    }
    return parent;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function summary(text, limit) {
    var value = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    return value.slice(0, limit || 40).replace(/[\uD800-\uDBFF]$/, '');
  }

  function formatLength(count) {
    var n = Number(count) || 0;
    return n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
  }

  function prefValue(key, fallback) {
    try {
      if (window.ChatSavorPrefs && typeof window.ChatSavorPrefs.get === 'function') {
        var v = window.ChatSavorPrefs.get(key);
        if (v !== undefined && v !== null) return v;
      }
      if (window.ChatSavorCore && typeof window.ChatSavorCore.getPrefs === 'function') {
        var all = window.ChatSavorCore.getPrefs();
        if (all && all[key] !== undefined && all[key] !== null) return all[key];
      }
    } catch (ignored) {}
    return fallback;
  }

  function isFalseValue(v) { return v === false || v === 'false' || v === '0'; }
  function isTrueValue(v) { return v === true || v === 'true' || v === '1'; }

  function minimapEnabled() { return !isFalseValue(prefValue('minimapEnabled', true)); }
  function minimapMinTurns() {
    var n = parseInt(prefValue('minimapMinTurns', 3), 10);
    if (!isFinite(n) || n < 0) n = 3;
    return Math.min(99, n);
  }
  function prefDefaultExpanded() { return isTrueValue(prefValue('minimapDefaultExpanded', false)); }

  function isDarkTheme() {
    var theme = prefValue('theme', 'auto');
    if (theme === 'dark') return true;
    if (theme === 'light') return false;
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
    catch (ignored) { return false; }
  }

  function storeApi() { return window.ChatSavorMinimapStore || null; }

  function turnKey(item) {
    var store = storeApi();
    if (store && typeof store.turnFingerprint === 'function') return store.turnFingerprint(item);
    return 't:' + String(item && item.id || '');
  }

  function isStarred(item) { return !!state.starred[turnKey(item)]; }

  function isNarrow() {
    var width = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 1024;
    return width < 900;
  }

  function itemDisplayText(item) {
    if (item && item.hasQuestion && item.questionPreview) return item.questionPreview;
    return (item && (item.answerPreview || item.questionPreview)) || '';
  }

  function computeSignature(items) {
    return (items || []).map(function (item) {
      return [
        item.id,
        turnKey(item),
        item.hasCode ? 1 : 0,
        item.hasMath ? 1 : 0,
        item.hasTable ? 1 : 0,
        item.hasImage ? 1 : 0,
        item.hasThinking ? 1 : 0,
        item.isNew ? 1 : 0,
        item.highlightCount || 0,
      ].join(':');
    }).join('|');
  }

  function matchesFilter(item, filter) {
    if (!filter || filter === 'all') return true;
    if (filter === 'starred') return isStarred(item);
    if (filter === 'code') return !!item.hasCode;
    if (filter === 'math') return !!item.hasMath;
    if (filter === 'table') return !!item.hasTable;
    if (filter === 'new') return !!item.isNew;
    if (filter === 'highlighted') return (item.highlightCount || 0) > 0;
    return true;
  }

  function visibleItems() {
    var base = filterMinimapTurns(state.items, {
      query: state.search,
      onlyStarred: state.filter === 'starred',
      starredMap: state.starred,
      isStarredFn: isStarred
    });
    if (!state.filter || state.filter === 'all' || state.filter === 'starred') return base;
    return base.filter(function (item) { return matchesFilter(item, state.filter); });
  }

  function filterCount(filter) {
    return state.items.filter(function (item) { return matchesFilter(item, filter); }).length;
  }

  function selectedItems() {
    return state.items.filter(function (item) { return !!state.selected[item.id]; });
  }

  function appendHighlighted(container, text, term) {
    container.textContent = '';
    var value = String(text == null ? '' : text);
    var query = String(term || '').trim();
    if (!query) {
      container.appendChild(document.createTextNode(value));
      return;
    }
    var lower = value.toLowerCase();
    var needle = query.toLowerCase();
    var cursor = 0;
    var found = lower.indexOf(needle, cursor);
    while (found !== -1) {
      if (found > cursor) container.appendChild(document.createTextNode(value.slice(cursor, found)));
      var mark = document.createElement('mark');
      mark.className = 'mm-hit';
      mark.textContent = value.slice(found, found + query.length);
      container.appendChild(mark);
      cursor = found + needle.length;
      found = lower.indexOf(needle, cursor);
    }
    if (cursor < value.length) container.appendChild(document.createTextNode(value.slice(cursor)));
  }

  function detectRightPanelOffset() {
    var vw = typeof window.innerWidth === 'number' && window.innerWidth > 0 ? window.innerWidth : 1024;
    if (vw < 480) return 0;
    var selector = 'aside, [data-testid="artifact-panel"], [data-testid*="artifact"], [data-testid*="canvas"], immersive-panel, [class*="artifact-panel"], [class*="artifact"], [class*="canvas-panel"], [class*="canvas"], [class*="immersive-panel"], [id*="artifact"], [id*="canvas"], [role="complementary"]';
    var nodes = [];
    try { nodes = Array.from(document.querySelectorAll(selector)); } catch (ignored) { nodes = []; }
    var best = 0;
    nodes.forEach(function (node) {
      if (!node || node === host) return;
      if (host && typeof host.contains === 'function' && host.contains(node)) return;
      if (node.matches && node.matches('.' + HOST_CLASS)) return;
      var rect;
      try { rect = node.getBoundingClientRect(); } catch (ignored) { rect = null; }
      if (!rect) return;
      var width = typeof rect.width === 'number' ? rect.width : (rect.right - rect.left);
      var height = typeof rect.height === 'number' ? rect.height : (rect.bottom - rect.top);
      var right = typeof rect.right === 'number' ? rect.right : (rect.left + width);
      var left = typeof rect.left === 'number' ? rect.left : (right - width);
      if (!(width > 200 && height > 120)) return;
      if (right < vw - 40) return;
      if (left < vw * 0.25) return;
      var view = node.ownerDocument && node.ownerDocument.defaultView;
      if (view && typeof view.getComputedStyle === 'function') {
        var style = view.getComputedStyle(node);
        if (style && (style.display === 'none' || style.visibility === 'hidden')) return;
      }
      var offset = Math.max(0, vw - left + 12);
      if (offset > best) best = offset;
    });
    return best;
  }

  function updateLayout() {
    if (!host) return;
    var offset = detectRightPanelOffset();
    host.style.right = offset > 0 ? offset + 'px' : '0px';
    if (isNarrow() && !state.expanded) {
      host.style.top = 'auto';
      host.style.bottom = '16px';
      host.style.transform = 'none';
    } else if (typeof state.dockTop === 'number' && isFinite(state.dockTop)) {
      host.style.bottom = 'auto';
      host.style.top = state.dockTop + 'px';
      host.style.transform = 'none';
    } else {
      host.style.bottom = 'auto';
      host.style.top = '50%';
      host.style.transform = 'translateY(-50%)';
    }
  }

  function computeMode() {
    if (!host) return 'hidden';
    if (state.expanded) return 'drawer';
    if (isNarrow()) return 'compact';
    return 'rail';
  }

  function applyMode(mode) {
    if (!refs || !refs.root) return;
    refs.root.dataset.mode = mode;
    refs.root.classList.toggle('dark', isDarkTheme());
    refs.rail.hidden = mode !== 'rail';
    refs.drawer.hidden = mode !== 'drawer';
    refs.compact.hidden = mode !== 'compact';
    if (mode !== 'rail') hideTooltip();
    refs.pinBtn.classList.toggle('is-pinned', state.pinned === true);
    refs.pinBtn.setAttribute('aria-pressed', state.pinned ? 'true' : 'false');
    refs.pinBtn.title = state.pinned ? '取消固定（点击外部可自动收起）' : '固定大纲（点击外部不收起）';
  }

  function shouldShow() {
    if (disposed || !state.adapter || state.routeActive === false) return false;
    if (!minimapEnabled()) return false;
    if (!state.items.length) return false;
    return state.items.length >= minimapMinTurns() || state.manual === true;
  }

  function hideTooltip() {
    if (refs && refs.tooltip) refs.tooltip.hidden = true;
  }

  function showTooltip(item) {
    if (!refs || !refs.tooltip) return;
    var index = state.items.indexOf(item);
    if (index < 0) index = 0;
    var tags = [];
    if (item.hasCode) tags.push('[代码]');
    if (item.hasMath) tags.push('[公式]');
    if (item.hasTable) tags.push('[表格]');
    if (item.hasImage) tags.push('[图片]');
    if (item.hasThinking) tags.push('[思考]');
    if (item.isNew) tags.push('[新增]');
    var text = '#' + pad2(index + 1) + ' ' + summary(itemDisplayText(item), 40);
    refs.tooltip.textContent = text + (tags.length ? ' ' + tags.join(' ') : '');
    refs.tooltip.hidden = false;
  }

  function showToast(message) {
    if (!refs || !refs.toast) return;
    refs.toast.textContent = String(message || '');
    refs.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastTimer = null;
      if (refs && refs.toast) refs.toast.hidden = true;
    }, 2200);
  }

  function clearPulse() {
    if (!pulseRecord) return;
    var record = pulseRecord;
    pulseRecord = null;
    if (record.timer) clearTimeout(record.timer);
    record.elements.forEach(function (target, index) {
      if (!target || !target.style) return;
      var saved = record.styles[index] || {};
      ['outline', 'outline-offset', 'transition'].forEach(function (property) {
        var info = saved[property];
        if (info && info.value) target.style.setProperty(property, info.value, info.priority || '');
        else target.style.removeProperty(property);
      });
    });
  }

  function locateTargets(targets, itemId) {
    if (!targets || !targets.length) {
      showToast('该轮次已不在页面中，请先点击「扫描隐藏历史轮次」重试');
      return false;
    }
    clearPulse();
    var record = { elements: [], styles: [], timer: null };
    targets.forEach(function (target) {
      if (!target || !target.style) return;
      record.elements.push(target);
      record.styles.push({
        outline: { value: target.style.getPropertyValue('outline'), priority: target.style.getPropertyPriority('outline') },
        'outline-offset': { value: target.style.getPropertyValue('outline-offset'), priority: target.style.getPropertyPriority('outline-offset') },
        transition: { value: target.style.getPropertyValue('transition'), priority: target.style.getPropertyPriority('transition') },
      });
      target.style.setProperty('outline', '2px solid #6366f1', 'important');
      target.style.setProperty('outline-offset', '4px', 'important');
      target.style.setProperty('transition', 'outline-color 160ms ease', 'important');
      try {
        if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (ignored) {
        try { if (typeof target.scrollIntoView === 'function') target.scrollIntoView(); } catch (ignored2) {}
      }
    });
    if (!record.elements.length) return false;
    pulseRecord = record;
    record.timer = window.setTimeout(function () {
      if (pulseRecord === record) clearPulse();
    }, 1200);
    if (itemId) setCurrent(itemId);
    return true;
  }

  function locateItem(item) {
    if (!item) return false;
    var targets = [];
    if (item.questionEl && item.questionEl.isConnected) targets.push(item.questionEl);
    if (item.replyEl && item.replyEl.isConnected && targets.indexOf(item.replyEl) === -1) targets.push(item.replyEl);
    if (!targets.length) {
      showToast('该轮次已不在页面中，请先点击「扫描隐藏历史轮次」重试');
      return false;
    }
    return locateTargets(targets, item.id);
  }

  function locateElement(target, itemId) {
    if (!target) { showToast('未找到该小节'); return false; }
    if (target.isConnected === false) {
      showToast('该小节已不在页面中，请先点击「扫描隐藏历史轮次」重试');
      return false;
    }
    return locateTargets([target], itemId);
  }

  function setCurrent(id) {
    if (!id) return;
    state.currentId = id;
    updateCurrentUI();
  }

  function updateCurrentUI() {
    cardCache.forEach(function (entry, id) {
      entry.card.classList.toggle('is-current', state.currentId === id);
    });
    if (refs && refs.ticks) {
      Array.from(refs.ticks.querySelectorAll('.mm-tick')).forEach(function (tick) {
        tick.classList.toggle('is-current', tick.dataset.id === state.currentId);
      });
    }
  }

  function updateStarUI() {
    cardCache.forEach(function (entry, id) {
      var item = state.itemById[id];
      if (!item) return;
      var starred = isStarred(item);
      entry.card.classList.toggle('is-starred', starred);
      entry.star.textContent = starred ? '★' : '☆';
      entry.star.classList.toggle('is-starred', starred);
      entry.star.setAttribute('aria-pressed', starred ? 'true' : 'false');
      entry.star.title = starred ? '取消星标' : '星标本轮';
    });
    if (refs && refs.ticks) {
      Array.from(refs.ticks.querySelectorAll('.mm-tick')).forEach(function (tick) {
        var item = state.itemById[tick.dataset.id];
        if (!item) return;
        tick.classList.toggle('is-starred', isStarred(item));
      });
    }
  }

  function toggleStar(item) {
    if (!item) return;
    var hash = turnKey(item);
    if (state.starred[hash]) delete state.starred[hash];
    else state.starred[hash] = true;
    updateStarUI();
    if (state.filter === 'starred') renderList(true);
    var store = storeApi();
    if (store && typeof store.toggleStar === 'function') {
      var url = state.url;
      store.toggleStar(url, hash, function (conv) {
        if (!conv || state.url !== url) return;
        state.starred = {};
        (conv.starred || []).forEach(function (key) { state.starred[key] = true; });
        updateStarUI();
        if (state.filter === 'starred') renderList(true);
      });
    }
  }

  function togglePin() {
    state.pinned = !state.pinned;
    if (refs && refs.pinBtn) {
      refs.pinBtn.classList.toggle('is-pinned', state.pinned);
      refs.pinBtn.setAttribute('aria-pressed', state.pinned ? 'true' : 'false');
      refs.pinBtn.title = state.pinned ? '取消固定（点击外部可自动收起）' : '固定大纲（点击外部不收起）';
    }
    var store = storeApi();
    if (store && typeof store.setPinned === 'function') store.setPinned(state.url, state.pinned);
  }

  function toggleHeadings(id) {
    if (state.expandedHeadings[id]) delete state.expandedHeadings[id];
    else state.expandedHeadings[id] = true;
    var entry = cardCache.get(id);
    var item = state.itemById[id];
    if (entry && item) updateCard(entry, item, state.items.indexOf(item));
  }

  function renderSubTitles(entry, item, headings, expanded) {
    if (!expanded) {
      entry.sub.hidden = true;
      entry.sub.textContent = '';
      return;
    }
    entry.sub.hidden = false;
    entry.sub.textContent = '';
    headings.forEach(function (heading) {
      var btn = el('button', 'mm-subitem mm-h' + heading.level);
      btn.type = 'button';
      btn.dataset.level = String(heading.level);
      btn.title = heading.text;
      append(btn, el('span', 'mm-submark', 'H' + heading.level));
      var label = el('span', 'mm-subtext');
      appendHighlighted(label, heading.text, state.search.trim());
      btn.appendChild(label);
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        event.preventDefault();
        locateElement(heading.element, item.id);
      });
      entry.sub.appendChild(btn);
    });
  }

  function updateCard(entry, item, index) {
    var id = item.id;
    var starred = isStarred(item);
    entry.card.dataset.id = id;
    entry.card.classList.toggle('is-current', state.currentId === id);
    entry.card.classList.toggle('is-selected', !!state.selected[id]);
    entry.card.classList.toggle('is-starred', starred);
    entry.check.checked = !!state.selected[id];
    entry.check.dataset.id = id;
    entry.check.setAttribute('aria-label', '选择第 ' + (index + 1) + ' 轮');
    entry.num.textContent = '#' + pad2(index + 1);
    entry.question.title = itemDisplayText(item);
    appendHighlighted(entry.question, itemDisplayText(item), state.search.trim());
    entry.meta.textContent = '';
    entry.meta.appendChild(el('span', 'mm-len', formatLength(item.charCount)));
    function tag(key, label, title) {
      var node = el('span', 'mm-tag', label);
      node.dataset.tag = key;
      node.title = title;
      entry.meta.appendChild(node);
    }
    if (item.hasCode) tag('code', '</>', '含代码');
    if (item.hasMath) tag('math', '∑', '含公式');
    if (item.hasTable) tag('table', '▦', '含表格');
    if (item.hasImage) tag('image', '🖼', '含图片');
    if (item.hasThinking) tag('thinking', '💭', '含思考');
    if (item.isNew) {
      var newBadge = el('span', 'mm-new-badge', 'NEW');
      newBadge.title = '上次导出后新增';
      entry.meta.appendChild(newBadge);
    }
    if ((item.highlightCount || 0) > 0) {
      var hlBadge = el('span', 'mm-hl-badge', '✎ ' + item.highlightCount);
      hlBadge.dataset.tag = 'highlight';
      hlBadge.title = '含 ' + item.highlightCount + ' 条高亮/批注';
      entry.meta.appendChild(hlBadge);
    }
    entry.star.textContent = starred ? '★' : '☆';
    entry.star.classList.toggle('is-starred', starred);
    entry.star.setAttribute('aria-pressed', starred ? 'true' : 'false');
    entry.star.title = starred ? '取消星标' : '星标本轮';
    var cache = state.headingCache[id];
    var headings = cache && cache.headings ? cache.headings : [];
    var hasSub = headings.length >= 2;
    entry.headingToggle.hidden = !hasSub;
    if (hasSub) {
      var expanded = !!state.expandedHeadings[id];
      entry.headingToggle.textContent = expanded ? '▾' : '▸';
      entry.headingToggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      entry.headingToggle.title = expanded ? '收起回复内章节' : '展开回复内章节';
      entry.headingToggle.setAttribute('aria-label', entry.headingToggle.title);
      renderSubTitles(entry, item, headings, expanded);
    } else {
      entry.sub.hidden = true;
      entry.sub.textContent = '';
    }
  }

  function handleCheckClick(id, checkbox, event) {
    if (event && event.shiftKey && state.lastClickedId && state.lastClickedId !== id) {
      var visible = visibleItems();
      var from = visible.findIndex(function (item) { return item.id === state.lastClickedId; });
      var to = visible.findIndex(function (item) { return item.id === id; });
      if (from !== -1 && to !== -1) {
        var target = !state.selected[id];
        for (var i = Math.min(from, to); i <= Math.max(from, to); i++) {
          if (target) state.selected[visible[i].id] = true;
          else delete state.selected[visible[i].id];
        }
        updateSelectionUI();
        return;
      }
    }
    state.lastClickedId = id;
    if (checkbox.checked) state.selected[id] = true;
    else delete state.selected[id];
    updateSelectionUI();
  }

  function handleCheckChange(id, checkbox) {
    if (!!state.selected[id] === checkbox.checked) return;
    if (checkbox.checked) state.selected[id] = true;
    else delete state.selected[id];
    state.lastClickedId = id;
    updateSelectionUI();
  }

  function createCard(item) {
    var id = item.id;
    var card = el('article', 'mm-item');
    card.dataset.id = id;
    var row = el('div', 'mm-row');
    var bar = el('span', 'mm-current-bar');
    bar.setAttribute('aria-hidden', 'true');
    var check = el('input', 'mm-check');
    check.type = 'checkbox';
    check.setAttribute('aria-label', '选择问答');
    var num = el('span', 'mm-num');
    var content = el('div', 'mm-content');
    var question = el('div', 'mm-question');
    var meta = el('div', 'mm-meta');
    var actions = el('div', 'mm-actions');
    var star = el('button', 'mm-star', '☆');
    star.type = 'button';
    star.title = '星标本轮';
    star.setAttribute('aria-label', '星标本轮');
    star.setAttribute('aria-pressed', 'false');
    var headingToggle = el('button', 'mm-heading-toggle', '▸');
    headingToggle.type = 'button';
    headingToggle.title = '展开回复内章节';
    headingToggle.setAttribute('aria-label', '展开回复内章节');
    headingToggle.setAttribute('aria-expanded', 'false');
    headingToggle.hidden = true;
    actions.appendChild(star);
    actions.appendChild(headingToggle);
    content.appendChild(question);
    content.appendChild(meta);
    append(row, bar, check, num, content, actions);
    card.appendChild(row);
    var sub = el('div', 'mm-subtitles');
    sub.hidden = true;
    card.appendChild(sub);

    check.addEventListener('click', function (event) { handleCheckClick(id, check, event); });
    check.addEventListener('change', function () { handleCheckChange(id, check); });
    star.addEventListener('click', function (event) {
      event.stopPropagation();
      event.preventDefault();
      var current = state.itemById[id];
      if (current) toggleStar(current);
    });
    headingToggle.addEventListener('click', function (event) {
      event.stopPropagation();
      event.preventDefault();
      toggleHeadings(id);
    });
    card.addEventListener('click', function (event) {
      var target = event.target;
      if (target && target.closest && target.closest('.mm-check, .mm-star, .mm-heading-toggle, .mm-subtitles')) return;
      var current = state.itemById[id];
      if (current) locateItem(current);
    });
    return { card: card, bar: bar, check: check, num: num, question: question, meta: meta, star: star, headingToggle: headingToggle, sub: sub };
  }

  function clampCardIndex(index) {
    if (index < 0) return 0;
    if (index >= state.items.length) return state.items.length - 1;
    return index;
  }

  function renderList() {
    if (!refs || !refs.list) return;
    var visible = visibleItems();
    var visibleIds = {};
    visible.forEach(function (item) { visibleIds[item.id] = true; });

    cardCache.forEach(function (entry, id) {
      if (!state.itemById[id] || !visibleIds[id]) {
        if (entry.card.parentNode) entry.card.parentNode.removeChild(entry.card);
        if (!state.itemById[id]) cardCache.delete(id);
      }
    });

    visible.forEach(function (item, index) {
      var entry = cardCache.get(item.id);
      if (!entry) {
        entry = createCard(item);
        cardCache.set(item.id, entry);
      }
      updateCard(entry, item, index);
      var current = refs.list.children[index];
      if (current !== entry.card) refs.list.insertBefore(entry.card, current || null);
    });
    if (!visible.length) {
      if (!emptyNode) emptyNode = el('div', 'mm-empty', '没有匹配的问答');
      if (emptyNode.parentNode !== refs.list) refs.list.appendChild(emptyNode);
    } else if (emptyNode && emptyNode.parentNode) {
      emptyNode.parentNode.removeChild(emptyNode);
    }
  }

  function renderTicks() {
    if (!refs || !refs.ticks) return;
    refs.ticks.textContent = '';
    state.items.forEach(function (item, index) {
      var tick = el('button', 'mm-tick');
      tick.type = 'button';
      tick.dataset.id = item.id;
      tick.setAttribute('aria-label', '跳转到第 ' + (index + 1) + ' 轮');
      if (state.currentId === item.id) tick.classList.add('is-current');
      if (isStarred(item)) tick.classList.add('is-starred');
      if (item.isNew) tick.classList.add('is-new');
      if ((item.highlightCount || 0) > 0) {
        tick.classList.add('has-highlight', 'is-highlighted');
        tick.dataset.highlightCount = String(item.highlightCount);
      }
      tick.addEventListener('click', function (event) {
        event.stopPropagation();
        if (suppressNextTickClick) { suppressNextTickClick = false; return; }
        var current = state.itemById[item.id];
        if (current) locateItem(current);
      });
      tick.addEventListener('mouseenter', function () { showTooltip(item); });
      tick.addEventListener('mouseover', function () { showTooltip(item); });
      tick.addEventListener('mouseleave', hideTooltip);
      tick.addEventListener('mouseout', hideTooltip);
      refs.ticks.appendChild(tick);
    });
  }

  function updateHeader() {
    if (!refs || !refs.title || !refs.count) return;
    refs.title.textContent = '对话大纲 · ' + state.items.length + ' 轮';
    refs.count.textContent = String(state.items.length);
  }

  function totalHighlightCount() {
    return state.items.reduce(function (sum, item) { return sum + (item.highlightCount || 0); }, 0);
  }

  function updateDigestUI() {
    if (!refs || !refs.exportDigestBtn) return;
    var total = totalHighlightCount();
    refs.exportDigestBtn.hidden = total === 0;
    refs.exportDigestBtn.title = total > 0 ? '导出精华摘要（' + total + ' 条高亮）' : '暂无高亮';
    if (refs.exportAnkiBtn) {
      refs.exportAnkiBtn.hidden = total === 0;
      refs.exportAnkiBtn.title = total > 0 ? '将 ' + total + ' 条高亮导出为 Cloze Anki 闪卡' : '暂无高亮';
    }
  }

  function exportDigest() {
    try {
      if (!totalHighlightCount()) throw new Error('当前对话还没有高亮片段。');
      if (window.ChatSavorBridge && typeof window.ChatSavorBridge.handle === 'function') {
        var result = window.ChatSavorBridge.handle('EXPORT_DIGEST');
        if (result && result.ok === false) throw new Error(result.error || '精华导出失败');
        return;
      }
      if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.exportDigest === 'function') {
        window.ChatSavorHighlighter.exportDigest();
        return;
      }
      throw new Error('划词高亮模块尚未加载。');
    } catch (error) { revealError(error); }
  }

  function exportDigestAnki() {
    try {
      if (!totalHighlightCount()) throw new Error('当前对话还没有高亮片段。');
      if (!window.ChatSavorHighlighter || typeof window.ChatSavorHighlighter.exportAnki !== 'function') {
        throw new Error('高亮 Anki 导出模块尚未加载。');
      }
      window.ChatSavorHighlighter.exportAnki({ mode: 'cloze' }).catch(revealError);
    } catch (error) { revealError(error); }
  }

  function onHighlightsChanged() {
    if (disposed) return;
    state.renderedSignature = '';
    sync(true);
  }

  function updateChips() {
    if (!refs || !refs.chips) return;
    Array.from(refs.chips.querySelectorAll('.mm-chip')).forEach(function (chip) {
      var key = chip.dataset.filter;
      var active = key === state.filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function updateSelectionUI() {
    var count = selectedItems().length;
    Object.keys(state.selected).forEach(function (id) {
      if (!state.itemById[id]) delete state.selected[id];
    });
    if (refs && refs.batchBar) {
      refs.batchBar.hidden = count === 0;
      refs.defaultActions.hidden = count > 0;
      refs.selectedCount.textContent = '已选 ' + count + ' 轮';
      if (refs.root) refs.root.classList.toggle('has-selection', count > 0);
    }
    cardCache.forEach(function (entry, id) {
      var selected = !!state.selected[id];
      entry.card.classList.toggle('is-selected', selected);
      entry.check.checked = selected;
    });
  }

  function revealError(error) {
    showToast(String(error && error.message || error || '操作未完成'));
  }

  function collectSelectedExtracted() {
    var model = window.ChatSavorMultiQAModel;
    var core = window.ChatSavorCore;
    var selected = selectedItems();
    if (!model || !selected.length) return [];
    var extracted = selected.map(function (item) { return model.extractQAItem(state.adapter, item); });
    var redactFn = core && typeof core.applyRedaction === 'function' ? core.applyRedaction : null;
    if (redactFn) {
      extracted = extracted.map(function (item) {
        return {
          question: item.questionMd ? redactFn(item.questionMd).text : '',
          answer: item.answerMd ? redactFn(item.answerMd).text : '',
          thinking: item.thinking ? redactFn(item.thinking).text : '',
          citations: item.citations || [],
        };
      });
    }
    return extracted;
  }

  function persistIncrementalCursor() {
    var incremental = window.ChatSavorIncremental;
    if (!incremental || typeof incremental.saveCursor !== 'function') return;
    var items = state.items;
    try {
      incremental.saveCursor(location.href, items);
      state.cursor = {
        lastCount: items.length,
        lastFingerprint: items.length && typeof incremental.itemSignature === 'function' ? incremental.itemSignature(items[items.length - 1]) : '',
        updatedAt: Date.now(),
      };
      items.forEach(function (item) { item.isNew = false; });
      state.renderedSignature = '';
      sync(false);
    } catch (ignored) {}
  }

  function composeSelectedMarkdown() {
    var model = window.ChatSavorMultiQAModel;
    if (!model) throw new Error('多问答模块尚未加载。');
    var extracted = collectSelectedExtracted();
    if (!extracted.length) throw new Error('请先勾选至少一轮问答。');
    var prefs = typeof model.loadPrefs === 'function' ? model.loadPrefs() : {};
    return {
      markdown: model.composeMultiQAMarkdown(extracted, prefs),
      count: extracted.length,
    };
  }

  function previewSelected() {
    try {
      var result = composeSelectedMarkdown();
      var markdown = String(result.markdown || '').trim();
      if (!markdown) throw new Error('选中的问答没有可导出的内容。');
      persistIncrementalCursor();
      if (window.ChatSavorCore && typeof window.ChatSavorCore.showPreviewModal === 'function') {
        window.ChatSavorCore.showPreviewModal(markdown, { mode: 'multi-qa', turnsCount: result.count });
      } else {
        throw new Error('预览模块尚未加载。');
      }
    } catch (error) { revealError(error); }
  }

  function copySelected() {
    try {
      var result = composeSelectedMarkdown();
      var markdown = result.markdown;
      if (!String(markdown || '').trim()) throw new Error('选中的问答没有可导出的内容。');
      var copyApi = window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.copy === 'function'
        ? window.ChatSavorMarkdown.copy : null;
      var promise;
      if (copyApi) promise = Promise.resolve(copyApi(markdown, false));
      else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') promise = navigator.clipboard.writeText(markdown);
      else throw new Error('当前环境不支持剪贴板复制。');
      persistIncrementalCursor();
      promise.then(function () { showToast('已复制 ' + result.count + ' 轮问答（Markdown）'); })
        .catch(function (error) { revealError(error); });
    } catch (error) { revealError(error); }
  }

  function toBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function vaultSelected() {
    try {
      var model = window.ChatSavorMultiQAModel;
      var core = window.ChatSavorCore;
      if (!model || typeof model.buildSplitFilesAsync !== 'function') throw new Error('本地库批量写入模块缺失。');
      var extracted = collectSelectedExtracted();
      if (!extracted.length) throw new Error('请先勾选至少一轮问答。');
      if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
        throw new Error('当前环境不支持本地库直写。');
      }
      var prefs = typeof model.loadPrefs === 'function' ? model.loadPrefs() : {};
      var selectedCount = extracted.length;
      model.buildSplitFilesAsync(extracted, Object.assign({}, prefs, { bundleAssets: true })).then(function (result) {
        var files = (result.files || []).map(function (file) {
          return typeof file.data === 'string'
            ? { relativePath: file.relativePath, data: file.data }
            : { relativePath: file.relativePath, base64: toBase64(file.data) };
        });
        var corePrefs = core && typeof core.getPrefs === 'function' ? core.getPrefs() : {};
        var dir = String(corePrefs.vaultDir || '').replace(/^\/+|\/+$/g, '');
        var vaultId = String(corePrefs.activeVaultProfile || '') || undefined;
        return new Promise(function (resolve, reject) {
          try {
            chrome.runtime.sendMessage({
              type: 'CHATSAVOR_WRITE_VAULT_BATCH',
              vaultId: vaultId,
              subDir: dir,
              filename: result.filename,
              files: files,
            }, function (response) {
              if (chrome.runtime && chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message)); return; }
              if (!response || !response.ok) { reject(new Error(response && response.error || '写入失败')); return; }
              resolve(response);
            });
          } catch (error) { reject(error); }
        }).then(function (response) {
          persistIncrementalCursor();
          showToast(response.mode === 'silent'
            ? '已存入本地库（' + selectedCount + ' 轮）'
            : '已打开授权页面，授权后写入 ' + selectedCount + ' 轮');
        });
      }).catch(revealError);
    } catch (error) { revealError(error); }
  }

  function basketSelected() {
    try {
      var extracted = collectSelectedExtracted();
      if (!extracted.length) throw new Error('请先勾选至少一轮问答。');
      if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
        throw new Error('当前环境不支持收入知识篮。');
      }
      var metaApi = window.ChatSavorMeta || null;
      var pageMeta = metaApi && typeof metaApi.getPageMeta === 'function' ? metaApi.getPageMeta() : {};
      var platform = (pageMeta && pageMeta.platform) || (state.adapter && state.adapter.platform) || location.hostname || 'AI';
      var platformId = (state.adapter && state.adapter.platform) || '';
      // Send sequentially so basket preserves document order and never races writes.
      var chain = Promise.resolve();
      var results = [];
      extracted.forEach(function (entry) {
        chain = chain.then(function () {
          var md = String(entry.answer || entry.markdown || '').trim();
          if (!md) { results.push({ ok: false }); return; }
          return new Promise(function (resolve) {
            try {
              chrome.runtime.sendMessage({
                type: 'CHATSAVOR_BASKET_ADD',
                item: {
                  platform: platform,
                  platformId: platformId,
                  title: (pageMeta && pageMeta.title) || document.title || '未命名回答',
                  sourceUrl: location.href,
                  question: String(entry.question || '').trim(),
                  markdown: md,
                  thinking: String(entry.thinking || ''),
                  captureType: 'reply',
                },
              }, function (res) {
                if (chrome.runtime && chrome.runtime.lastError) {
                  results.push({ ok: false, error: chrome.runtime.lastError.message });
                } else {
                  results.push(res || { ok: false });
                }
                resolve();
              });
            } catch (err) {
              results.push({ ok: false, error: String(err && err.message || err) });
              resolve();
            }
          });
        });
      });
      chain.then(function () {
        var added = results.filter(function (r) { return r && r.ok && !r.duplicate; }).length;
        var dupes = results.filter(function (r) { return r && r.ok && r.duplicate; }).length;
        var lastErr = (results.find(function (r) { return r && !r.ok && r.error; }) || {}).error || '';
        showToast(
          added > 0
            ? ('已收入知识篮（' + added + ' 轮' + (dupes > 0 ? '，跳过重复 ' + dupes + ' 轮' : '') + '）')
            : (dupes > 0 ? '所选内容已在知识篮中' : ('未能收入知识篮' + (lastErr ? '：' + lastErr : '')))
        );
      }).catch(revealError);
    } catch (error) { revealError(error); }
  }

  function openWorkbench() {
    try {
      if (window.ChatSavorBridge && typeof window.ChatSavorBridge.handle === 'function') {
        window.ChatSavorBridge.handle('OPEN_MULTI_QA');
      } else if (window.ChatSavorMultiQAPicker && typeof window.ChatSavorMultiQAPicker.open === 'function') {
        window.ChatSavorMultiQAPicker.open(state.adapter);
      } else {
        throw new Error('多问答工作台尚未加载。');
      }
    } catch (error) { revealError(error); }
  }

  function scrollToEdge(which) {
    if (!state.items.length) return;
    var item = which === 'top' ? state.items[0] : state.items[state.items.length - 1];
    locateItem(item);
  }

  function selectAll() {
    state.items.forEach(function (item) { state.selected[item.id] = true; });
    updateSelectionUI();
  }

  function clearSelection() {
    state.selected = {};
    state.lastClickedId = null;
    updateSelectionUI();
  }

  function setFilter(filter) {
    state.filter = filter || 'all';
    updateChips();
    renderList();
  }

  function startDrag(event) {
    if (!host || disposed) return;
    if (event && event.button !== undefined && event.button !== 0) return;
    var target = event && event.target;
    if (target && target.closest && target.closest('.mm-expand, .mm-star, .mm-check, .mm-chip, .mm-collapse, .mm-pin, input')) return;
    var startY = event && typeof event.clientY === 'number' ? event.clientY : 0;
    var startTop;
    if (typeof state.dockTop === 'number' && isFinite(state.dockTop)) startTop = state.dockTop;
    else {
      var rect = null;
      try { rect = host.getBoundingClientRect(); } catch (ignored) {}
      var vh = window.innerHeight || 600;
      if (rect && isFinite(rect.top) && rect.top > 0) startTop = rect.top;
      else startTop = Math.max(8, (vh - (rect && rect.height || 80)) / 2);
    }
    var moved = false;
    var finalTop = startTop;

    function onMove(ev) {
      var y = ev && typeof ev.clientY === 'number' ? ev.clientY : startY;
      if (!moved && Math.abs(y - startY) < 3) return;
      moved = true;
      var vh = window.innerHeight || 600;
      var maxTop = Math.max(8, vh - 48);
      finalTop = Math.max(8, Math.min(maxTop, startTop + (y - startY)));
      host.style.bottom = 'auto';
      host.style.top = finalTop + 'px';
      host.style.transform = 'none';
    }

    function cleanup() {
      document.removeEventListener('mousemove', onMove, true);
      document.removeEventListener('mouseup', onUp, true);
      activeDragCleanup = null;
    }

    function onUp() {
      cleanup();
      if (!moved) return;
      state.dockTop = Math.round(finalTop);
      suppressNextTickClick = true;
      window.setTimeout(function () { suppressNextTickClick = false; }, 0);
      var store = storeApi();
      if (store && typeof store.setDockTop === 'function') {
        store.setDockTop(state.url, state.dockTop, function (conv) {
          if (conv && typeof conv.dockTop === 'number') state.dockTop = conv.dockTop;
        });
      }
    }

    activeDragCleanup = cleanup;
    document.addEventListener('mousemove', onMove, true);
    document.addEventListener('mouseup', onUp, true);
    if (event && event.preventDefault && !(target && target.closest && target.closest('.mm-tick'))) event.preventDefault();
  }

  function setExpanded(expanded, source) {
    if (disposed) return;
    var next = !!expanded;
    if (next) {
      if (!state.items.length) return;
      state.expanded = true;
      if (state.items.length < minimapMinTurns()) state.manual = true;
    } else {
      state.expanded = false;
      if (state.items.length < minimapMinTurns()) state.manual = false;
    }
    sync(false);
    if (!host) {
      // Force a render when visibility state changed synchronously.
      renderAll(true);
    }
  }

  function toggle() {
    if (disposed) return { expanded: false, visible: false };
    if (!minimapEnabled()) {
      sync(false);
      return { expanded: false, visible: false, disabled: true };
    }
    sync(false);
    if (!state.items.length) return { expanded: false, visible: false };
    if (state.expanded) setExpanded(false, 'toggle');
    else setExpanded(true, 'toggle');
    return {
      expanded: !!(host && state.expanded),
      visible: !!host,
      mode: computeMode(),
    };
  }

  function open() {
    if (disposed) return false;
    sync(false);
    if (!minimapEnabled() || !state.items.length) return false;
    setExpanded(true, 'open');
    return !!host;
  }

  function close() {
    if (disposed) return false;
    if (!state.expanded) return false;
    setExpanded(false, 'close');
    return true;
  }

  function handleStorageChanged(changes, area) {
    if (disposed || area !== 'local' || !changes || !changes.prefs) return;
    var newValue = changes.prefs.newValue;
    if (!newValue) return;
    try {
      var parsed = typeof newValue === 'string' ? JSON.parse(newValue) : newValue;
      if (window.ChatSavorPrefs && typeof window.ChatSavorPrefs.apply === 'function') window.ChatSavorPrefs.apply(parsed);
    } catch (ignored) {}
    state.renderedSignature = '';
    sync(false);
  }

  function onDocumentClick(event) {
    if (!state.expanded || state.pinned || !host) return;
    var path = event && typeof event.composedPath === 'function' ? event.composedPath() : null;
    if (path && path.indexOf(host) !== -1) return;
    if (event && (event.target === host || (host.contains && host.contains(event.target)))) return;
    setExpanded(false, 'outside');
  }

  function onDocumentKeydown(event) {
    if (event && event.key === 'Escape' && state.expanded && host) {
      setExpanded(false, 'escape');
    }
  }

  function onWindowResize() {
    if (disposed || !host) return;
    var before = computeMode();
    updateLayout();
    var after = computeMode();
    if (before !== after) renderAll(false);
  }

  function onResizeObserved() {
    if (disposed || !host) return;
    updateLayout();
  }

  function bindGlobalListeners() {
    if (listenersBound) return;
    listenersBound = true;
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onDocumentKeydown);
    window.addEventListener('resize', onWindowResize);
    window.addEventListener('chatsavor:highlights-changed', onHighlightsChanged);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
        chrome.storage.onChanged.addListener(handleStorageChanged);
      }
    } catch (ignored) {}
    try {
      if (typeof window.ResizeObserver === 'function') {
        resizeObserver = new window.ResizeObserver(onResizeObserved);
        resizeObserver.observe(document.body || document.documentElement);
      }
    } catch (ignored) { resizeObserver = null; }
    try {
      if (typeof window.matchMedia === 'function') {
        themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
        onThemeChange = function () { applyMode(computeMode()); };
        if (themeMedia.addEventListener) themeMedia.addEventListener('change', onThemeChange);
        else if (themeMedia.addListener) themeMedia.addListener(onThemeChange);
      }
    } catch (ignored) { themeMedia = null; }
  }

  function unbindGlobalListeners() {
    if (!listenersBound) return;
    listenersBound = false;
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('keydown', onDocumentKeydown);
    window.removeEventListener('resize', onWindowResize);
    window.removeEventListener('chatsavor:highlights-changed', onHighlightsChanged);
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged && chrome.storage.onChanged.removeListener) {
        chrome.storage.onChanged.removeListener(handleStorageChanged);
      }
    } catch (ignored) {}
    if (resizeObserver) { try { resizeObserver.disconnect(); } catch (ignored) {} resizeObserver = null; }
    if (themeMedia && onThemeChange) {
      try {
        if (themeMedia.removeEventListener) themeMedia.removeEventListener('change', onThemeChange);
        else if (themeMedia.removeListener) themeMedia.removeListener(onThemeChange);
      } catch (ignored) {}
    }
    themeMedia = null;
    onThemeChange = null;
    if (activeDragCleanup) { activeDragCleanup(); activeDragCleanup = null; }
  }

  function disconnectObserver() {
    if (!io) return;
    try { io.disconnect(); } catch (ignored) {}
    io = null;
  }

  function setupObserver() {
    disconnectObserver();
    if (disposed || !host || !state.items.length) return;
    if (typeof window.IntersectionObserver !== 'function') return;
    try {
      io = new window.IntersectionObserver(function (entries) {
        if (disposed) return;
        var intersecting = (entries || []).filter(function (entry) { return entry && entry.isIntersecting; });
        if (!intersecting.length) return;
        intersecting.sort(function (a, b) {
          var at = a.boundingClientRect && typeof a.boundingClientRect.top === 'number' ? a.boundingClientRect.top : 0;
          var bt = b.boundingClientRect && typeof b.boundingClientRect.top === 'number' ? b.boundingClientRect.top : 0;
          return at - bt;
        });
        var target = intersecting[0].target;
        var found = null;
        for (var i = 0; i < state.items.length; i++) {
          var item = state.items[i];
          if (item.replyEl === target || item.questionEl === target) { found = item; break; }
        }
        if (found) setCurrent(found.id);
      }, { root: null, rootMargin: '-15% 0px -65% 0px', threshold: 0 });
      state.items.forEach(function (item) {
        if (item.replyEl && typeof item.replyEl === 'object') {
          try { io.observe(item.replyEl); } catch (ignored) {}
        }
      });
    } catch (ignored) { io = null; }
  }

  function buildSkeleton() {
    shadow.appendChild(el('style', '', CSS));
    var root = el('div', 'mm-root');
    root.dataset.mode = 'rail';

    var rail = el('nav', 'mm-rail');
    rail.setAttribute('role', 'navigation');
    rail.setAttribute('aria-label', '对话大纲');
    var expandBtn = el('button', 'mm-expand', '≡');
    expandBtn.type = 'button';
    expandBtn.title = '展开对话大纲';
    expandBtn.setAttribute('aria-label', '展开对话大纲');
    var count = el('span', 'mm-count', '0');
    count.title = '问答轮次';
    var grip = el('div', 'mm-grip', '⋮');
    grip.title = '上下拖拽停靠';
    grip.setAttribute('aria-hidden', 'true');
    var ticks = el('div', 'mm-ticks');
    append(rail, expandBtn, count, grip, ticks);

    var drawer = el('section', 'mm-drawer');
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-label', '对话大纲');
    drawer.hidden = true;
    var head = el('header', 'mm-head');
    var headGrip = el('span', 'mm-grip mm-drag', '⋮⋮');
    headGrip.title = '上下拖拽停靠';
    headGrip.setAttribute('aria-hidden', 'true');
    var title = el('div', 'mm-title', '对话大纲 · 0 轮');
    var pinBtn = el('button', 'mm-pin', '📌');
    pinBtn.type = 'button';
    pinBtn.title = '固定大纲';
    pinBtn.setAttribute('aria-label', '固定大纲');
    pinBtn.setAttribute('aria-pressed', 'false');
    var collapseBtn = el('button', 'mm-collapse', '✕');
    collapseBtn.type = 'button';
    collapseBtn.title = '收起大纲';
    collapseBtn.setAttribute('aria-label', '收起大纲');
    append(head, headGrip, title, pinBtn, collapseBtn);

    var searchWrap = el('div', 'mm-search-wrap');
    var search = el('input', 'mm-search');
    search.type = 'search';
    search.placeholder = '搜索提问或回复…';
    search.setAttribute('aria-label', '搜索提问或回复');
    searchWrap.appendChild(search);

    var chips = el('div', 'mm-chips');
    chips.setAttribute('role', 'group');
    chips.setAttribute('aria-label', '按结构筛选');
    FILTERS.forEach(function (def) {
      var chip = el('button', 'mm-chip' + (def.key === 'all' ? ' is-active' : ''));
      chip.type = 'button';
      chip.dataset.filter = def.key;
      chip.setAttribute('aria-pressed', def.key === 'all' ? 'true' : 'false');
      chip.appendChild(document.createTextNode(def.label));
      chip.addEventListener('click', function (event) {
        event.stopPropagation();
        setFilter(def.key);
      });
      chips.appendChild(chip);
    });

    var list = el('div', 'mm-list');
    var footer = el('footer', 'mm-footer');
    var defaultActions = el('div', 'mm-default-actions');
    var topBtn = el('button', 'mm-top', '顶部');
    topBtn.type = 'button';
    var bottomBtn = el('button', 'mm-bottom', '底部');
    bottomBtn.type = 'button';
    var selectAllBtn = el('button', 'mm-select-all', '全选导出');
    selectAllBtn.type = 'button';
    var workbenchBtn = el('button', 'mm-open-workbench', '打开完整多问答工作台');
    workbenchBtn.type = 'button';
    var exportDigestBtn = el('button', 'mm-export-digest', '导出精华');
    exportDigestBtn.type = 'button';
    exportDigestBtn.title = '导出精华摘要';
    exportDigestBtn.hidden = true;
    var exportAnkiBtn = el('button', 'mm-export-anki', '精华 Anki');
    exportAnkiBtn.type = 'button';
    exportAnkiBtn.title = '高亮导出为 Cloze Anki 闪卡';
    exportAnkiBtn.hidden = true;
    var exportStarredBtn = el('button', 'mm-export-starred', '导出星标');
    exportStarredBtn.type = 'button';
    exportStarredBtn.title = '仅导出当前对话已标记星标的轮次';
    exportStarredBtn.addEventListener('click', function () {
      try {
        if (window.ChatSavorBridge && typeof window.ChatSavorBridge.handle === 'function') {
          var res = window.ChatSavorBridge.handle('EXPORT_STARRED');
          if (res && res.ok === false) showToast(res.error || '当前没有星标轮次');
        }
      } catch (err) {
        showToast(String(err && err.message || err));
      }
    });
    append(defaultActions, topBtn, bottomBtn, selectAllBtn, workbenchBtn, exportStarredBtn, exportDigestBtn, exportAnkiBtn);

    var batchBar = el('div', 'mm-batch-bar');
    batchBar.hidden = true;
    var selectedCount = el('span', 'mm-selected-count', '已选 0 轮');
    selectedCount.setAttribute('aria-live', 'polite');
    var previewBtn = el('button', 'mm-preview', '预览合并');
    previewBtn.type = 'button';
    var copyBtn = el('button', 'mm-copy', '复制 MD');
    copyBtn.type = 'button';
    var vaultBtn = el('button', 'mm-vault', '存本地库');
    vaultBtn.type = 'button';
    var basketBtn = el('button', 'mm-basket', '🧺 入篮');
    basketBtn.type = 'button';
    basketBtn.title = '将选中轮次收入伴随式知识篮';
    var cancelBtn = el('button', 'mm-cancel', '取消');
    cancelBtn.type = 'button';
    append(batchBar, selectedCount, previewBtn, copyBtn, vaultBtn, basketBtn, cancelBtn);
    append(footer, defaultActions, batchBar);
    append(drawer, head, searchWrap, chips, list, footer);

    var tooltip = el('div', 'mm-tooltip');
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    var compact = el('button', 'mm-compact', '≡');
    compact.type = 'button';
    compact.title = '展开对话大纲';
    compact.setAttribute('aria-label', '展开对话大纲');
    compact.hidden = true;
    var toast = el('div', 'mm-toast');
    toast.setAttribute('role', 'status');
    toast.hidden = true;

    append(root, rail, drawer, tooltip, compact, toast);
    shadow.appendChild(root);

    expandBtn.addEventListener('click', function (event) { event.stopPropagation(); setExpanded(true, 'expand'); });
    compact.addEventListener('click', function (event) { event.stopPropagation(); setExpanded(true, 'compact'); });
    collapseBtn.addEventListener('click', function (event) { event.stopPropagation(); setExpanded(false, 'collapse'); });
    pinBtn.addEventListener('click', function (event) { event.stopPropagation(); togglePin(); });
    search.addEventListener('input', function () { state.search = search.value; renderList(); });
    topBtn.addEventListener('click', function (event) { event.stopPropagation(); scrollToEdge('top'); });
    bottomBtn.addEventListener('click', function (event) { event.stopPropagation(); scrollToEdge('bottom'); });
    selectAllBtn.addEventListener('click', function (event) { event.stopPropagation(); selectAll(); });
    workbenchBtn.addEventListener('click', function (event) { event.stopPropagation(); openWorkbench(); });
    exportDigestBtn.addEventListener('click', function (event) { event.stopPropagation(); exportDigest(); });
    exportAnkiBtn.addEventListener('click', function (event) { event.stopPropagation(); exportDigestAnki(); });
    previewBtn.addEventListener('click', function (event) { event.stopPropagation(); previewSelected(); });
    copyBtn.addEventListener('click', function (event) { event.stopPropagation(); copySelected(); });
    vaultBtn.addEventListener('click', function (event) { event.stopPropagation(); vaultSelected(); });
    basketBtn.addEventListener('click', function (event) { event.stopPropagation(); basketSelected(); });
    cancelBtn.addEventListener('click', function (event) { event.stopPropagation(); clearSelection(); });
    rail.addEventListener('mousedown', startDrag);
    headGrip.addEventListener('mousedown', startDrag);

    return {
      root: root, rail: rail, expandBtn: expandBtn, count: count, grip: grip, ticks: ticks,
      drawer: drawer, head: head, title: title, pinBtn: pinBtn, collapseBtn: collapseBtn,
      search: search, chips: chips, list: list, footer: footer,
      defaultActions: defaultActions, batchBar: batchBar, selectedCount: selectedCount,
      previewBtn: previewBtn, copyBtn: copyBtn, vaultBtn: vaultBtn, cancelBtn: cancelBtn,
      topBtn: topBtn, bottomBtn: bottomBtn, selectAllBtn: selectAllBtn, workbenchBtn: workbenchBtn,
      exportDigestBtn: exportDigestBtn,
      exportAnkiBtn: exportAnkiBtn,
      tooltip: tooltip, compact: compact, toast: toast,
    };
  }

  function ensureHost() {
    if (host) return false;
    Array.from(document.querySelectorAll('.' + HOST_CLASS)).forEach(function (node) { node.remove(); });
    host = el('div', HOST_CLASS);
    host.style.cssText = 'position:fixed;z-index:2147483630;right:0;top:50%;transform:translateY(-50%);pointer-events:none;width:max-content;max-width:calc(100vw - 8px);';
    shadow = host.attachShadow({ mode: 'open' });
    refs = buildSkeleton();
    (document.body || document.documentElement).appendChild(host);
    cardCache.clear();
    emptyNode = null;
    state.tickSignature = '';
    updateLayout();
    return true;
  }

  function unmountHost() {
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    shadow = null;
    refs = {};
    cardCache.clear();
    emptyNode = null;
    state.tickSignature = '';
    hideTooltip();
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  }

  function tearDownObservers() {
    disconnectObserver();
    clearPulse();
    hideTooltip();
  }

  function renderAll(structural) {
    if (disposed) return;
    if (!shouldShow()) {
      tearDownObservers();
      unmountHost();
      return;
    }
    var justMounted = ensureHost();
    var mode = computeMode();
    applyMode(mode);
    updateLayout();
    if (justMounted || structural) {
      renderTicks();
      state.tickSignature = state.renderedSignature;
      renderList();
      setupObserver();
    }
    updateHeader();
    updateDigestUI();
    updateChips();
    updateSelectionUI();
  }

  function sync(force) {
    if (disposed) return;
    if (!state.adapter || state.routeActive === false) {
      tearDownObservers();
      unmountHost();
      return;
    }
    var href = location.href;
    if (href !== state.url) {
      handleHrefChange(href);
      return;
    }
    var model = window.ChatSavorMultiQAModel;
    var items = [];
    try {
      if (model) {
        var collect = model.collectQAItems || model.buildQAItems;
        if (typeof collect === 'function') items = collect.call(model, state.adapter) || [];
      }
    } catch (error) { items = []; }
    state.items = Array.isArray(items) ? items : [];
    state.itemById = {};
    var hlCounts = {};
    try {
      if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.getSummary === 'function') {
        var hlSummary = window.ChatSavorHighlighter.getSummary();
        hlCounts = hlSummary && hlSummary.countsByTurn ? hlSummary.countsByTurn : {};
      }
    } catch (ignored) { hlCounts = {}; }
    state.items.forEach(function (item) {
      var key = turnKey(item);
      item.highlightCount = hlCounts[key] || 0;
      state.itemById[item.id] = item;
    });

    Object.keys(state.selected).forEach(function (id) { if (!state.itemById[id]) delete state.selected[id]; });
    Object.keys(state.expandedHeadings).forEach(function (id) { if (!state.itemById[id]) delete state.expandedHeadings[id]; });
    Object.keys(state.headingCache).forEach(function (id) { if (!state.itemById[id]) delete state.headingCache[id]; });
    if (state.currentId && !state.itemById[state.currentId]) state.currentId = null;
    if (state.lastClickedId && !state.itemById[state.lastClickedId]) state.lastClickedId = null;

    var incremental = window.ChatSavorIncremental;
    if (incremental && typeof incremental.markNewItems === 'function') {
      try { incremental.markNewItems(state.items, state.cursor); } catch (ignored) {}
    }

    state.items.forEach(function (item) {
      var sig = item.id + '|' + turnKey(item);
      var cached = state.headingCache[item.id];
      if (!cached || cached.sig !== sig) {
        var headings = [];
        try {
          if (model && typeof model.extractHeadings === 'function') headings = model.extractHeadings(item.replyEl) || [];
        } catch (ignored) { headings = []; }
        state.headingCache[item.id] = { sig: sig, headings: headings };
      }
    });

    var signature = computeSignature(state.items);
    var structural = force === true || signature !== state.renderedSignature || !host;
    state.renderedSignature = signature;
    renderAll(structural);
  }

  function resetConversationFields() {
    state.starred = {};
    state.selected = {};
    state.expandedHeadings = {};
    state.headingCache = {};
    state.lastClickedId = null;
    state.search = '';
    state.filter = 'all';
    state.currentId = null;
    state.pinned = false;
    state.dockTop = null;
    state.manual = false;
    state.expanded = prefDefaultExpanded();
    state.items = [];
    state.itemById = {};
    state.cursor = null;
    state.renderedSignature = '';
    state.tickSignature = '';
  }

  function loadConversationState(callback) {
    var url = state.url;
    var store = storeApi();
    function apply(conv) {
      state.starred = {};
      ((conv && conv.starred) || []).forEach(function (hash) { state.starred[hash] = true; });
      state.pinned = !!(conv && conv.pinned);
      state.dockTop = conv && typeof conv.dockTop === 'number' && isFinite(conv.dockTop) ? conv.dockTop : null;
      if (callback) callback();
    }
    if (store && typeof store.getConversation === 'function') {
      store.getConversation(url, function (conv) {
        if (state.url !== url) return;
        apply(conv);
      });
    } else {
      apply(null);
    }
  }

  function loadCursor(callback) {
    var url = state.url;
    var incremental = window.ChatSavorIncremental;
    if (!incremental || typeof incremental.getCursor !== 'function') {
      if (callback) callback();
      return;
    }
    incremental.getCursor(url, function (cursor) {
      if (state.url !== url) return;
      state.cursor = cursor || null;
      if (callback) callback();
    });
  }

  function handleHrefChange(href) {
    var token = ++state.token;
    state.url = href;
    var store = storeApi();
    state.urlHash = store && typeof store.hashUrl === 'function' ? store.hashUrl(href) : '';
    resetConversationFields();
    if (refs && refs.search) refs.search.value = '';
    if (refs && refs.list) refs.list.textContent = '';
    if (refs && refs.ticks) refs.ticks.textContent = '';
    cardCache.clear();
    emptyNode = null;
    if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.onRouteChange === 'function') {
      try { window.ChatSavorHighlighter.onRouteChange(href, true); } catch (ignored) {}
    }
    tearDownObservers();
    loadConversationState(function () {
      if (token !== state.token) return;
      sync(true);
    });
    loadCursor(function () {
      if (token !== state.token) return;
      sync(false);
    });
    sync(true);
  }

  function onRouteChange(href, active) {
    if (disposed) return;
    if (active === false) {
      state.routeActive = false;
      tearDownObservers();
      unmountHost();
      if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.onRouteChange === 'function') {
        try { window.ChatSavorHighlighter.onRouteChange(href || state.url, false); } catch (ignored) {}
      }
      return;
    }
    state.routeActive = true;
    if (href && href !== state.url) {
      handleHrefChange(href);
      return;
    }
    if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.onRouteChange === 'function') {
      try { window.ChatSavorHighlighter.onRouteChange(href || state.url, true); } catch (ignored) {}
    }
    sync(false);
  }

  function startSyncTimer() {
    if (syncInterval) return;
    syncInterval = window.setInterval(function () {
      if (disposed) return;
      try { sync(false); } catch (ignored) {}
    }, 800);
  }

  function teardownConversation() {
    tearDownObservers();
    unmountHost();
    state.token++;
    state.items = [];
    state.itemById = {};
    state.renderedSignature = '';
    state.tickSignature = '';
  }

  function attach(adapter) {
    if (disposed) disposed = false;
    teardownConversation();
    state.adapter = adapter || null;
    state.routeActive = true;
    state.url = location.href;
    var store = storeApi();
    state.urlHash = store && typeof store.hashUrl === 'function' ? store.hashUrl(state.url) : '';
    resetConversationFields();
    if (refs && refs.search) refs.search.value = '';
    bindGlobalListeners();
    startSyncTimer();
    if (!state.adapter) return status();
    var token = state.token;
    loadConversationState(function () {
      if (token !== state.token) return;
      sync(true);
    });
    loadCursor(function () {
      if (token !== state.token) return;
      sync(false);
    });
    sync(true);
    return status();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    state.token++;
    if (syncInterval) { clearInterval(syncInterval); syncInterval = null; }
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    tearDownObservers();
    unmountHost();
    unbindGlobalListeners();
    state.adapter = null;
    state.items = [];
    state.itemById = {};
    state.starred = {};
    state.selected = {};
    state.expandedHeadings = {};
    state.headingCache = {};
    state.cursor = null;
    state.expanded = false;
    state.manual = false;
  }

  function status() {
    return {
      attached: !!state.adapter,
      visible: !!host,
      expanded: !!(host && state.expanded),
      mode: computeMode(),
      count: state.items.length,
      currentId: state.currentId,
      selectedCount: selectedItems().length,
      filter: state.filter,
      search: state.search,
      urlHash: state.urlHash,
      pinned: state.pinned,
      dockTop: state.dockTop,
      highlightCount: totalHighlightCount(),
    };
  }

  function getState() {
    var starredList = Object.keys(state.starred);
    return {
      url: state.url,
      urlHash: state.urlHash,
      expanded: state.expanded,
      manual: state.manual,
      pinned: state.pinned,
      dockTop: state.dockTop,
      filter: state.filter,
      search: state.search,
      currentId: state.currentId,
      selectedIds: Object.keys(state.selected),
      starred: starredList,
      items: state.items.map(function (item) {
        return {
          id: item.id,
          questionPreview: item.questionPreview,
          answerPreview: item.answerPreview,
          charCount: item.charCount,
          hasCode: item.hasCode,
          hasMath: item.hasMath,
          hasTable: item.hasTable,
          hasImage: item.hasImage,
          isNew: !!item.isNew,
          highlightCount: item.highlightCount || 0,
          starHash: turnKey(item),
        };
      }),
    };
  }

  function filterMinimapTurns(turns, options) {
    var opts = options || {};
    var q = String(opts.query || '').trim().toLowerCase();
    var onlyStarred = !!opts.onlyStarred;
    var starredMap = opts.starredMap || {};
    var isStarredFn = typeof opts.isStarredFn === 'function' ? opts.isStarredFn : null;
    return (Array.isArray(turns) ? turns : []).filter(function (item) {
      if (!item) return false;
      if (onlyStarred) {
        var starred = isStarredFn ? isStarredFn(item) : Boolean(item.starred || starredMap[item.starHash || item.id]);
        if (!starred) return false;
      }
      if (q) {
        var hay = [item.question, item.questionPreview, item.answerPreview, item.title, item.summary].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  var api = {
    attach: attach,
    sync: sync,
    toggle: toggle,
    open: open,
    expand: open,
    close: close,
    collapse: close,
    dispose: dispose,
    onRouteChange: onRouteChange,
    filterMinimapTurns: filterMinimapTurns,
    refresh: function () { sync(true); },
    status: status,
    getState: getState,
    isOpen: function () { return !!(host && state.expanded); },
    isVisible: function () { return !!host; },
    locate: function (id) {
      var item = state.itemById[id] || state.items.find(function (it) { return it.id === id; });
      return item ? locateItem(item) : false;
    },
  };

  if (window) window.ChatSavorMinimap = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorMinimap = api;
})();
