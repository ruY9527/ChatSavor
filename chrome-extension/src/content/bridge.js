// Runs before the converters so the popup can report incomplete script loading.
(function() {
  'use strict';
  // Report the code actually executed in the tab, even after an extension update.
  var SCRIPT_VERSION = '6.0.0';
  if (window.ChatSavorBridge && window.ChatSavorBridge.version === SCRIPT_VERSION && window.ChatSavorBridge.supportsMultiQA === true && window.ChatSavorBridge.supportsMinimap === true && window.ChatSavorBridge.supportsBasket === true) {
    window.ChatSavorBridge.connect();
    window.ChatSavorBridge.removeLegacyLauncher();
    return;
  }
  var previousBridge = window.ChatSavorBridge;
  if (previousBridge && previousBridge.dispose) previousBridge.dispose();
  var adapter = null;
  var errors = [];
  var cleanupObserver = null;
  var listenerInstalled = false;

  function cleanError(error) {
    return String(error && error.message || error).replace(/https?:\/\/[^\s"'<>]+/gi, function(url) {
      try { return new URL(url).origin + '/[redacted]'; } catch (ignored) { return '[redacted URL]'; }
    });
  }

  function recordError(error) {
    var message = cleanError(error);
    if (errors.indexOf(message) === -1) errors.push(message);
    if (errors.length > 5) errors.shift();
  }

  function status() {
    var details = {};
    var responses = [];
    try {
      if (adapter) {
        responses = adapter.getResponses();
        if (adapter.diagnostics) details = adapter.diagnostics();
      }
    } catch (error) { recordError(error); }
    return {
      version: SCRIPT_VERSION,
      host: window.ChatSavorDOM ? window.ChatSavorDOM.host() : location.hostname,
      coreReady: !!window.ChatSavorCore,
      markdownReady: !!window.ChatSavorMarkdown,
      multiQaReady: !!(window.ChatSavorMultiQAModel && window.ChatSavorMultiQAPicker),
      minimapReady: !!window.ChatSavorMinimap,
      highlighterReady: !!window.ChatSavorHighlighter,
      minimapOpen: !!(window.ChatSavorMinimap && typeof window.ChatSavorMinimap.isOpen === 'function' && window.ChatSavorMinimap.isOpen()),
      adapter: adapter ? adapter.platform : null,
      responseCount: responses.length,
      buttonCount: window.ChatSavorDOM ? window.ChatSavorDOM.queryAll('.ai-saver-host').length : document.querySelectorAll('.ai-saver-host').length,
      selectionAvailable: !!(window.getSelection() && window.getSelection().toString().trim()),
      counts: {
        assistantRoles: document.querySelectorAll('[data-message-author-role="assistant"]').length,
        assistantTurns: document.querySelectorAll('[data-turn="assistant"]').length,
        conversationTurns: document.querySelectorAll('[data-testid^="conversation-turn-"]').length,
        markdownBlocks: document.querySelectorAll('.markdown, .prose').length,
        transcriptAssistantMessages: (window.ChatSavorDOM ? window.ChatSavorDOM.queryAll('[data-message-role="assistant"]') : document.querySelectorAll('[data-message-role="assistant"]')).length,
        keyedAssistantUnits: (window.ChatSavorDOM ? window.ChatSavorDOM.queryAll('[data-content-search-unit-key$=":assistant"], [data-chatgpt-search-unit-key$=":assistant"]') : document.querySelectorAll('[data-content-search-unit-key$=":assistant"], [data-chatgpt-search-unit-key$=":assistant"]')).length,
        assistantMarkdownBodies: (window.ChatSavorDOM ? window.ChatSavorDOM.queryAll('[data-assistant-markdown], [data-markdown-text-style="assistant-message"]') : document.querySelectorAll('[data-assistant-markdown], [data-markdown-text-style="assistant-message"]')).length,
        frames: document.querySelectorAll('iframe').length
      },
      details: details,
      structure: window.ChatSavorDOM ? window.ChatSavorDOM.structure() : null,
      errors: errors.slice()
    };
  }

  function showBriefToast(message, isError) {
    try {
      var id = 'chatsavor-selection-toast';
      var existing = document.getElementById(id);
      if (existing) existing.remove();
      var el = document.createElement('div');
      el.id = id;
      el.setAttribute('role', 'status');
      el.textContent = String(message || '');
      el.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:2147483647;' +
        'padding:8px 14px;border-radius:999px;font-size:13px;font-family:system-ui,-apple-system,sans-serif;' +
        'color:#fff;background:' + (isError ? '#dc2626' : '#0f172a') + ';' +
        'box-shadow:0 8px 24px rgba(15,23,42,0.28);pointer-events:none;opacity:1;transition:opacity 0.25s ease;';
      (document.body || document.documentElement).appendChild(el);
      setTimeout(function() {
        el.style.opacity = '0';
        setTimeout(function() { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
      }, 2000);
    } catch (ignored) {}
  }

  function findEnclosingKatex(node) {
    var cur = node && node.nodeType === 1 ? node : (node && node.parentNode);
    while (cur && cur.nodeType === 1) {
      if (cur.matches && (cur.matches('.katex-display') || cur.matches('.katex'))) {
        if (cur.parentElement && cur.parentElement.matches && cur.parentElement.matches('.katex-display')) {
          return cur.parentElement;
        }
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  function selectedContainer() {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount || !selection.toString().trim()) return null;
    var container = document.createElement('div');
    for (var i = 0; i < selection.rangeCount; i++) {
      var range = selection.getRangeAt(i);
      var frag = range.cloneContents();
      var startKatex = findEnclosingKatex(range.startContainer);
      var endKatex = findEnclosingKatex(range.endContainer);
      // Expand partial selection inside a single rendered KaTeX formula so LaTeX annotation is preserved.
      if (startKatex && startKatex === endKatex && !(frag.querySelector && frag.querySelector('annotation[encoding="application/x-tex"]'))) {
        container.appendChild(startKatex.cloneNode(true));
      } else {
        container.appendChild(frag);
      }
    }
    return container;
  }

  // ── Multi-select export mode (Shadow DOM isolated, fully disposable) ──
  var selectHost = null;
  var selectShadow = null;
  var selectMarks = [];
  var selectedTurns = [];
  var modifiedPositions = [];

  function selectEscapeHandler(e) {
    if (e.key === 'Escape') clearSelectMode();
  }

  function clearSelectMode() {
    selectMarks.forEach(function(mark) { if (mark.parentNode) mark.parentNode.removeChild(mark); });
    selectMarks = [];
    selectedTurns = [];
    modifiedPositions.forEach(function(record) { record.el.style.position = record.prevInlinePosition; });
    modifiedPositions = [];
    if (selectHost && selectHost.parentNode) selectHost.parentNode.removeChild(selectHost);
    selectHost = null;
    selectShadow = null;
    document.removeEventListener('keydown', selectEscapeHandler);
  }

  function updateSelectCounter() {
    if (!selectShadow) return;
    var count = selectShadow.querySelector('.cs-count');
    if (count) count.textContent = '已选中 ' + selectedTurns.length + ' / ' + selectMarks.length + ' 条';
    var exportBtn = selectShadow.querySelector('.cs-export');
    if (exportBtn) exportBtn.style.opacity = selectedTurns.length === 0 ? '0.5' : '1';
  }

  function exportSelected() {
    if (!adapter || !selectedTurns.length) return;
    // Always emit in document order, regardless of the order the user clicked the marks.
    var ordered = selectedTurns.slice().sort(function(a, b) {
      return window.ChatSavorDOM ? window.ChatSavorDOM.compare(a.element, b.element) : 0;
    });
    var parts = ordered.map(function(turn) {
      var result = adapter.extractMarkdown ? adapter.extractMarkdown(turn.element) : null;
      var text = result && result.markdown || '';
      return '## ' + (turn.role === 'user' ? '👤 User' : '🤖 Assistant') + '\n\n' + text;
    }).filter(function(part) { return part.split('\n\n').slice(1).join('\n\n').trim(); });
    var markdown = parts.join('\n\n---\n\n');
    if (markdown) window.ChatSavorCore.showPreviewModal(markdown, { mode: 'selection', turnsCount: selectedTurns.length });
    clearSelectMode();
  }

  function toggleSelectMode() {
    if (selectHost) { clearSelectMode(); return; }
    if (!adapter || typeof adapter.getTurns !== 'function') throw new Error('当前页面不支持多选导出。');
    var turns = adapter.getTurns();
    if (!turns.length) throw new Error('暂时没有识别到可选择的消息。');
    selectHost = document.createElement('div');
    selectHost.className = 'ai-saver-select-host';
    selectHost.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:2147483646;pointer-events:auto;';
    selectShadow = selectHost.attachShadow({ mode: 'open' });
    var style = document.createElement('style');
    style.textContent = ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}' +
      '.bar{display:inline-flex;align-items:center;gap:8px;padding:8px 14px;background:rgba(15,23,42,0.92);backdrop-filter:blur(12px);color:#f8fafc;border:1px solid rgba(255,255,255,0.14);border-radius:999px;box-shadow:0 16px 40px rgba(2,6,23,0.42);font-size:12.5px}' +
      '.bar button{padding:5px 12px;border:none;border-radius:999px;background:rgba(255,255,255,0.1);color:#f8fafc;cursor:pointer;font-size:12px;transition:all 140ms ease}' +
      '.bar button:hover{background:rgba(255,255,255,0.18)}' +
      '.bar .cs-export{background:#4f46e5;color:#fff;font-weight:600}' +
      '.bar .cs-cancel{background:transparent;color:#cbd5e1}' +
      '.bar .cs-cancel:hover{color:#f87171;background:transparent}' +
      '.cs-count{background:rgba(99,102,241,0.22);color:#c7d2fe;padding:4px 10px;border-radius:999px;font-weight:600;white-space:nowrap}';
    selectShadow.appendChild(style);
    var bar = document.createElement('div');
    bar.className = 'bar';
    var count = document.createElement('span');
    count.className = 'cs-count';
    var all = document.createElement('button');
    all.type = 'button';
    all.textContent = '全选';
    var aiOnly = document.createElement('button');
    aiOnly.type = 'button';
    aiOnly.textContent = '仅选 AI 回复';
    var exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'cs-export';
    exportBtn.textContent = '导出选中';
    var cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'cs-cancel';
    cancel.textContent = '取消';
    bar.appendChild(count); bar.appendChild(all); bar.appendChild(aiOnly); bar.appendChild(exportBtn); bar.appendChild(cancel);
    selectShadow.appendChild(bar);
    document.addEventListener('keydown', selectEscapeHandler);

    turns.forEach(function(turn) {
      if (turn.element.querySelector(':scope > .ai-saver-select-mark')) return;
      var mark = document.createElement('div');
      mark.className = 'ai-saver-select-mark';
      // Inline styles are required: the mark lives in the HOST document, not the toolbar's shadow root.
      mark.style.cssText = 'position:absolute;top:6px;right:6px;width:20px;height:20px;border:2px solid #667eea;background:#fff;color:#667eea;border-radius:4px;font-size:13px;font-weight:700;line-height:16px;text-align:center;cursor:pointer;z-index:2147483645;box-sizing:border-box;user-select:none;display:flex;align-items:center;justify-content:center;';
      mark.textContent = '';
      mark.setAttribute('role', 'checkbox');
      mark.setAttribute('aria-checked', 'false');
      if (window.getComputedStyle(turn.element).position === 'static') {
        modifiedPositions.push({ el: turn.element, prevInlinePosition: turn.element.style.position });
        turn.element.style.position = 'relative';
      }
      mark.addEventListener('click', function(e) {
        e.stopPropagation(); e.preventDefault();
        var idx = selectedTurns.indexOf(turn);
        var selected = idx === -1;
        if (selected) selectedTurns.push(turn);
        else selectedTurns.splice(idx, 1);
        mark.textContent = selected ? '✓' : '';
        mark.style.background = selected ? '#667eea' : '#fff';
        mark.style.color = selected ? '#fff' : '#667eea';
        mark.setAttribute('aria-checked', selected ? 'true' : 'false');
        updateSelectCounter();
      });
      turn.element.appendChild(mark);
      selectMarks.push(mark);
    });
    function applyMarkState(mark, selected) {
      mark.textContent = selected ? '✓' : '';
      mark.style.background = selected ? '#667eea' : '#fff';
      mark.style.color = selected ? '#fff' : '#667eea';
      mark.setAttribute('aria-checked', selected ? 'true' : 'false');
    }
    all.addEventListener('click', function() {
      selectedTurns = turns.slice();
      selectMarks.forEach(function(mark) { applyMarkState(mark, true); });
      updateSelectCounter();
    });
    aiOnly.addEventListener('click', function() {
      selectedTurns = turns.filter(function(t) { return t.role === 'assistant'; });
      selectMarks.forEach(function(mark, i) { applyMarkState(mark, turns[i].role === 'assistant'); });
      updateSelectCounter();
    });
    exportBtn.addEventListener('click', exportSelected);
    cancel.addEventListener('click', clearSelectMode);
    updateSelectCounter();
    (document.body || document.documentElement).appendChild(selectHost);
  }

  function handle(command) {
    if (command === 'STATUS') return { ok: true, status: status() };
    if (command === 'OPEN_MULTI_QA') {
      if (!adapter) throw new Error('当前页面暂未识别到可选择的问答。');
      if (!window.ChatSavorMultiQAPicker) throw new Error('多问答模块尚未加载，请在扩展弹窗中点击“重连并显示按钮”。');
      var opened = window.ChatSavorMultiQAPicker.open(adapter);
      return { ok: true, multiQaOpen: true, count: opened.count, status: status() };
    }
    if (command === 'TOGGLE_MINIMAP') {
      if (!window.ChatSavorMinimap) throw new Error('对话大纲模块尚未加载，请在扩展弹窗中点击“重连并显示按钮”。');
      var minimapResult = window.ChatSavorMinimap.toggle();
      return {
        ok: true,
        minimapOpen: !!(window.ChatSavorMinimap.isOpen && window.ChatSavorMinimap.isOpen()),
        minimapVisible: !!(window.ChatSavorMinimap.isVisible && window.ChatSavorMinimap.isVisible()),
        minimapResult: minimapResult,
        status: status()
      };
    }
    if (command === 'EXPORT_DIGEST') {
      if (!window.ChatSavorHighlighter) throw new Error('划词高亮模块尚未加载，请在扩展弹窗中点击“重新连接页面”。');
      var markdown = window.ChatSavorHighlighter.buildDigestMarkdown();
      if (!markdown || !markdown.trim()) throw new Error('当前对话还没有高亮片段。');
      if (!window.ChatSavorCore || typeof window.ChatSavorCore.showPreviewModal !== 'function') throw new Error('预览模块尚未加载。');
      var highlightRecords = typeof window.ChatSavorHighlighter.getRecords === 'function' ? window.ChatSavorHighlighter.getRecords() : [];
      window.ChatSavorCore.showPreviewModal(markdown, { mode: 'digest', highlights: highlightRecords });
      var summary = typeof window.ChatSavorHighlighter.getSummary === 'function' ? window.ChatSavorHighlighter.getSummary() : { count: 0 };
      return { ok: true, digest: true, markdown: markdown, highlightCount: summary.count || 0, status: status() };
    }
    if (command === 'EXPORT_STARRED') {
      if (!adapter || typeof adapter.getTurns !== 'function') throw new Error('当前页面不支持星标轮次导出。');
      var allTurns = adapter.getTurns();
      if (!allTurns.length) throw new Error('暂时没有识别到可导出的对话轮次。');
      var mmStore = window.ChatSavorMinimapStore;
      var convState = (mmStore && typeof mmStore.loadSync === 'function') ? mmStore.loadSync() : null;
      var starredList = (convState && Array.isArray(convState.starred)) ? convState.starred : [];
      var starredSet = new Set(starredList.map(String));
      var assistantIdx = 0;
      var chosen = allTurns.filter(function(turn, idx) {
        if (starredSet.has(String(idx))) return true;
        if (turn && turn.role === 'assistant') {
          var hit = starredSet.has(String(assistantIdx));
          assistantIdx += 1;
          return hit;
        }
        return false;
      });
      if (!chosen.length) throw new Error('当前对话尚未标记星标轮次，请在右侧对话大纲（Minimap）点星后再试。');
      var mdParts = chosen.map(function(turn) {
        var roleLabel = turn.role === 'user' ? '### 👤 User\n\n' : '### 🤖 Assistant\n\n';
        var raw = (window.ChatSavorCore && turn.element) ? (window.ChatSavorCore.extractMarkdown(turn.element).markdown || '') : '';
        return raw ? (roleLabel + raw) : '';
      }).filter(Boolean);
      if (!mdParts.length) throw new Error('星标轮次内容为空。');
      window.ChatSavorCore.showPreviewModal(mdParts.join('\n\n---\n\n'), { mode: 'starred', platformId: adapter.platform });
      return { ok: true, starredCount: mdParts.length, status: status() };
    }
    if (command === 'LATEST_CLEAN_COPY' || command === 'LATEST_SAVE_VAULT') {
      if (!adapter || typeof adapter.getResponses !== 'function') throw new Error('当前页面不支持快捷提取最新回复。');
      var resps = adapter.getResponses();
      if (!resps.length) throw new Error('暂时没有识别到 AI 回复。');
      var latestEl = resps[resps.length - 1];
      var extracted = window.ChatSavorCore.extractMarkdown(latestEl);
      var rawLatest = (extracted && extracted.markdown) || '';
      if (!rawLatest) throw new Error('最新回复内容为空。');
      if (command === 'LATEST_CLEAN_COPY') {
        var cleanApi = window.ChatSavorCleanCopy;
        var outText = cleanApi ? cleanApi.cleanAndFormat(rawLatest, { target: 'plain', stripFluff: true }).text : rawLatest;
        if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.copyText === 'function') {
          window.ChatSavorMarkdown.copyText(outText);
        }
        return { ok: true, action: 'clean-copy', length: outText.length, status: status() };
      }
      window.ChatSavorCore.showPreviewModal(rawLatest, { mode: 'single', platformId: adapter.platform, autoSaveVault: true });
      return { ok: true, action: 'save-vault', status: status() };
    }
    if (command === 'START_RULE_PICKER') {
      if (!window.ChatSavorRulePicker) throw new Error('规则拾取器尚未加载，请在扩展弹窗中点击“重连并显示按钮”。');
      if (window.ChatSavorRulePicker.isOpen()) window.ChatSavorRulePicker.close();
      var picked = window.ChatSavorRulePicker.open({ onClose: function() {
        try { if (adapter && typeof adapter.scan === 'function') adapter.scan(true); } catch (ignored) {}
      } });
      return { ok: true, pickerOpen: !!(picked && picked.open), hostPattern: picked && picked.hostPattern, status: status() };
    }
    if (command === 'INSPECT_DOM') {
      if (!window.ChatSavorRulePicker || typeof window.ChatSavorRulePicker.openInspectMode !== 'function') {
        throw new Error('结构采样器尚未加载，请在扩展弹窗中点击“重连并显示按钮”。');
      }
      if (window.ChatSavorRulePicker.isOpen()) window.ChatSavorRulePicker.close();
      var inspected = window.ChatSavorRulePicker.openInspectMode();
      return { ok: true, inspectOpen: !!(inspected && inspected.open), hostPattern: inspected && inspected.hostPattern, status: status() };
    }
    if (command === 'EXPORT_ALL') {
      if (!adapter || typeof adapter.getTurns !== 'function') throw new Error('当前页面不支持整场对话导出。');
      var turns = adapter.getTurns();
      if (!turns.length) throw new Error('暂时没有识别到可导出的对话轮次。');
      var mdApi = window.ChatSavorMarkdown;
      // Collect citations only from assistant turns, so navigation/user links are excluded.
      var citations = [];
      var citationSeen = new Set();
      if (mdApi && typeof mdApi.collectCitations === 'function') {
        turns.filter(function(turn) { return turn.role === 'assistant'; }).forEach(function(turn) {
          mdApi.collectCitations(turn.element).forEach(function(c) {
            if (citationSeen.has(c.url)) return;
            citationSeen.add(c.url);
            c.index = citations.length + 1;
            citations.push(c);
          });
        });
      }
      var parts = [];
      var qaPairs = [];
      var pendingQuestion = '';
      turns.forEach(function(turn) {
        var result = adapter.extractMarkdown ? adapter.extractMarkdown(turn.element) : null;
        var text = result && result.markdown ? result.markdown.trim() : '';
        if (!text) return; // never write the domain into the exported conversation
        if (turn.role === 'user') {
          pendingQuestion = text;
        } else {
          qaPairs.push({ question: pendingQuestion, answer: text, platform: adapter.platform || '' });
          pendingQuestion = '';
        }
        citations.forEach(function(c) {
          var marker = '](' + c.url + ')';
          if (text.indexOf(marker) !== -1) {
            var replacement = '](' + c.url + ') [^' + c.index + ']';
            text = text.replace(marker, function() { return replacement; });
          }
        });
        parts.push('## ' + (turn.role === 'user' ? '👤 User' : '🤖 Assistant') + '\n\n' + text);
      });
      var conversation = parts.join('\n\n---\n\n');
      if (citations.length && mdApi && typeof mdApi.footnotes === 'function') conversation += mdApi.footnotes(citations);
      window.ChatSavorCore.showPreviewModal(conversation, { mode: 'conversation', turnsCount: turns.length, qaPairs: qaPairs });
      return { ok: true, converted: true, turnsCount: turns.length, status: status() };
    }
    if (command === 'TOGGLE_SELECT_MODE') {
      toggleSelectMode();
      return { ok: true, selectMode: !!selectHost, status: status() };
    }
    if (command === 'MIGRATE_LEGACY_HIGHLIGHTS') {
      var hlStore = window.ChatSavorHighlightStore;
      if (!hlStore || typeof hlStore.migrateLegacyFromIndexedDB !== 'function') {
        return { ok: false, migrated: 0 };
      }
      return hlStore.migrateLegacyFromIndexedDB(true).then(function(res) {
        if (res && res.migrated > 0 && window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.reload === 'function') {
          try { window.ChatSavorHighlighter.reload(); } catch (ignored) {}
        }
        return { ok: true, migrated: (res && res.migrated) || 0, host: location.hostname };
      });
    }
    if (command === 'CAPTURE_LATEST_FOR_BASKET' || command === 'CAPTURE_SELECTION_FOR_BASKET' || command === 'CAPTURE_DIGEST_FOR_BASKET') {
      if (!window.ChatSavorCore || !window.ChatSavorMarkdown) throw new Error('转换脚本没有完整加载，请在扩展弹窗中点击“重新连接页面”。');
      var metaApi = window.ChatSavorMeta || null;
      var pageMeta = metaApi && typeof metaApi.getPageMeta === 'function' ? metaApi.getPageMeta() : {};
      var platformLabel = (pageMeta && pageMeta.platform) || (adapter && adapter.platform) || location.hostname || 'AI';
      var platformId = (adapter && adapter.platform) || '';
      var captured = null;
      if (command === 'CAPTURE_DIGEST_FOR_BASKET') {
        if (!window.ChatSavorHighlighter || typeof window.ChatSavorHighlighter.buildDigestMarkdown !== 'function') {
          throw new Error('划词高亮模块尚未加载。');
        }
        var digestMd = window.ChatSavorHighlighter.buildDigestMarkdown();
        if (!digestMd || !digestMd.trim()) throw new Error('当前对话还没有高亮片段。');
        captured = {
          platform: platformLabel,
          platformId: platformId,
          title: (pageMeta && pageMeta.title) || document.title || '高亮精华',
          sourceUrl: location.href,
          markdown: digestMd.trim(),
          captureType: 'highlight',
        };
      } else if (command === 'CAPTURE_SELECTION_FOR_BASKET') {
        var selBox = selectedContainer();
        if (!selBox) throw new Error('请先在网页中选中要收入知识篮的内容。');
        var selRes = window.ChatSavorCore.extractMarkdown(selBox);
        if (!selRes || !selRes.markdown || !selRes.markdown.trim()) throw new Error('选中的内容没有可提取的文字。');
        captured = {
          platform: platformLabel,
          platformId: platformId,
          title: (pageMeta && pageMeta.title) || document.title || '选中片段',
          sourceUrl: location.href,
          markdown: selRes.markdown.trim(),
          captureType: 'selection',
        };
      } else {
        var replyEl = null;
        if (adapter && typeof adapter.getResponses === 'function') {
          var list = adapter.getResponses();
          replyEl = list[list.length - 1] || null;
        }
        if (!replyEl) throw new Error('暂时没有识别到可抓取的 AI 回复。');
        var replyRes = adapter.extractMarkdown ? adapter.extractMarkdown(replyEl) : window.ChatSavorCore.extractMarkdown(replyEl);
        if (!replyRes || !replyRes.markdown || !replyRes.markdown.trim()) throw new Error('最新回复没有可提取的文字。');
        var qText = typeof adapter.getQuestionForReply === 'function' ? (adapter.getQuestionForReply(replyEl) || '') : '';
        var replyCitations = [];
        if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.collectCitations === 'function') {
          try { replyCitations = window.ChatSavorMarkdown.collectCitations(replyEl) || []; } catch (ignored) {}
        }
        captured = {
          platform: platformLabel,
          platformId: platformId,
          title: (pageMeta && pageMeta.title) || document.title || '未命名回答',
          sourceUrl: location.href,
          question: qText,
          markdown: replyRes.markdown.trim(),
          thinking: replyRes.thinking || '',
          citations: replyCitations,
          captureType: 'reply',
        };
      }
      return { ok: true, captured: captured, status: status() };
    }
    if (command === 'SELECTION_COPY_MD') {
      if (!window.ChatSavorCore || !window.ChatSavorMarkdown) throw new Error('转换脚本没有完整加载，请在扩展弹窗中点击“重新连接页面”。');
      var mdSelBox = selectedContainer();
      if (!mdSelBox) throw new Error('请先在网页中选中要转为 Markdown 的内容。');
      var mdSelRes = window.ChatSavorCore.extractMarkdown(mdSelBox);
      var mdOut = mdSelRes && mdSelRes.markdown ? mdSelRes.markdown.trim() : '';
      if (!mdOut) throw new Error('选中的内容没有可转换的文字。');
      return Promise.resolve(window.ChatSavorMarkdown.copyText(mdOut)).then(function() {
        showBriefToast('✓ 已复制选中内容为 Markdown', false);
        return { ok: true, copied: true, markdown: mdOut, status: status() };
      }).catch(function(err) {
        showBriefToast('复制失败：' + String(err && err.message || err), true);
        return { ok: false, error: String(err && err.message || err), status: status() };
      });
    }
    if (command === 'SCAN' || command === 'CONNECT') {
      if (adapter) adapter.scan(command === 'SCAN');
      removeLegacyLauncher();
      return { ok: true, status: status() };
    }
    if (!window.ChatSavorCore || !window.ChatSavorMarkdown) throw new Error('转换脚本没有完整加载，请在扩展弹窗中点击“重新连接页面”。');
    var container = command === 'LATEST' ? null : selectedContainer();
    var fromReply = false;
    if (!container && command === 'SELECTION') throw new Error('请先在网页中选中要转换的回复内容。');
    if (!container && adapter) {
      var replies = adapter.getResponses();
      container = replies[replies.length - 1];
      fromReply = true;
    }
    if (!container) throw new Error('暂时没有识别到回复。请选中回复文字后再点“转换”，也可在扩展弹窗中复制检测结果。');
    var result = fromReply && adapter.extractMarkdown ? adapter.extractMarkdown(container) : window.ChatSavorCore.extractMarkdown(container);
    if (!result || !result.markdown) throw new Error('选中的内容没有可转换的文字。');
    var modalOptions = result.thinking ? { thinking: result.thinking } : undefined;
    if (command === 'LATEST' && fromReply && typeof adapter.getQuestionForReply === 'function') {
      modalOptions = modalOptions || {};
      modalOptions.question = adapter.getQuestionForReply(container);
    }
    window.ChatSavorCore.showPreviewModal(result.markdown, modalOptions);
    return { ok: true, converted: true, status: status() };
  }

  function removeLegacyLauncher() {
    var legacy = document.getElementById('chatsavor-launcher');
    if (legacy) legacy.remove();
  }

  window.ChatSavorBridge = {
    version: SCRIPT_VERSION,
    supportsMultiQA: true,
    supportsMinimap: true,
    supportsHighlighter: true,
    supportsBasket: true,
    register: function(value) {
      adapter = value;
      if (window.ChatSavorMinimap && typeof window.ChatSavorMinimap.attach === 'function') {
        try { window.ChatSavorMinimap.attach(value); } catch (ignored) { recordError(ignored); }
      }
      if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.attach === 'function') {
        try { window.ChatSavorHighlighter.attach(value); } catch (ignored) { recordError(ignored); }
      }
    },
    status: status,
    handle: handle,
    recordError: recordError,
    removeLegacyLauncher: removeLegacyLauncher,
    connect: connect,
    dispose: function() {
      if (cleanupObserver) cleanupObserver.disconnect();
      clearSelectMode();
      if (window.ChatSavorMultiQAPicker) window.ChatSavorMultiQAPicker.close();
      if (window.ChatSavorHighlighter && typeof window.ChatSavorHighlighter.dispose === 'function') {
        try { window.ChatSavorHighlighter.dispose(); } catch (ignored) {}
      }
      if (window.ChatSavorMinimap && typeof window.ChatSavorMinimap.dispose === 'function') {
        try { window.ChatSavorMinimap.dispose(); } catch (ignored) {}
      }
      adapter = null;
      window.removeEventListener('error', onScriptError);
      try { chrome.runtime.onMessage.removeListener(onMessage); } catch (ignored) {}
    }
  };
  function onScriptError(event) {
    if (event.filename && event.filename.indexOf('chrome-extension://') === 0) recordError(event.message);
  }
  function onMessage(message, sender, sendResponse) {
    if (!message || message.type !== 'CHATSAVOR_COMMAND') return;
    try {
      var res = handle(message.command);
      if (res && typeof res.then === 'function') {
        res.then(function(value) { sendResponse(value); }, function(err) {
          recordError(err);
          sendResponse({ ok: false, error: cleanError(err), status: status() });
        });
        return true;
      }
      sendResponse(res);
    }
    catch (error) {
      recordError(error);
      sendResponse({ ok: false, error: cleanError(error), status: status() });
    }
  }
  function connect() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;
    try {
      var event = chrome.runtime.onMessage;
      if (event.hasListener ? !event.hasListener(onMessage) : !listenerInstalled) {
        event.addListener(onMessage);
        listenerInstalled = true;
      }
    } catch (error) { listenerInstalled = false; recordError(error); }
  }
  window.addEventListener('error', onScriptError);
  connect();
  removeLegacyLauncher();
  // Remove floating controls left by 2.0.3 timers without adding any page-wide control.
  if (previousBridge && document.documentElement) {
    cleanupObserver = new MutationObserver(removeLegacyLauncher);
    cleanupObserver.observe(document.documentElement, { childList: true });
  }
})();
