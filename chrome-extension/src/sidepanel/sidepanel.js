/**
 * ChatSavor Side Panel Companion Basket & Multi-Model Compare Controller
 * Zero-build IIFE, exposed as window.ChatSavorSidePanel for testability.
 */
(function () {
  'use strict';

  var store = window.ChatSavorBasketStore;
  var reporter = window.ChatSavorCompareReport;

  var uiState = {
    storeState: null,
    platformFilter: '',
    diffHighlight: false,
    splitView: false,
    splitLeftId: '',
    splitRightId: '',
    expandedIds: Object.create(null),
    prefs: {
      theme: 'auto',
      lang: 'auto',
      redaction: false,
      redactMode: 'placeholder',
      redactWords: '',
      redactionPolicyRules: [],
      historyEnabled: true,
      activeVaultProfile: '',
      vaultDir: '',
      cardTheme: 'light',
      cardLayout: 'standard',
    },
    busy: false,
    reviewItems: [],
  };

  var toastTimer = null;
  var metaDebounceTimers = Object.create(null);
  var currentSocialThread = [];

  function $(id) { return document.getElementById(id); }

  function showToast(message, kind) {
    var el = $('sp-toast');
    if (!el) return;
    el.textContent = String(message || '');
    el.dataset.kind = kind || 'info';
    el.hidden = !message;
    if (toastTimer) clearTimeout(toastTimer);
    if (message) {
      toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
    }
  }

  function currentLang() {
    if (window.ChatSavorI18n && typeof window.ChatSavorI18n.getLang === 'function') {
      return window.ChatSavorI18n.getLang() === 'en' ? 'en' : 'zh';
    }
    return uiState.prefs.lang === 'en' ? 'en' : 'zh';
  }

  function activeBasket() {
    var st = uiState.storeState;
    if (!st || !Array.isArray(st.baskets) || !st.baskets.length) return null;
    for (var i = 0; i < st.baskets.length; i++) {
      if (st.baskets[i].id === st.activeBasketId) return st.baskets[i];
    }
    return st.baskets[0];
  }

  function applyTheme(theme) {
    var root = document.documentElement;
    if (theme === 'dark' || theme === 'light') root.setAttribute('data-theme', theme);
    else root.removeAttribute('data-theme');
  }

  function loadPrefs() {
    return new Promise(function (resolve) {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
          chrome.storage.local.get('prefs', function (res) {
            var parsed = {};
            try { parsed = typeof res.prefs === 'string' ? (JSON.parse(res.prefs || '{}') || {}) : (res.prefs || {}); } catch (ignored) {}
            Object.keys(uiState.prefs).forEach(function (k) {
              if (parsed[k] !== undefined) uiState.prefs[k] = parsed[k];
            });
            applyTheme(uiState.prefs.theme);
            if (window.ChatSavorI18n) {
              window.ChatSavorI18n.setLang(uiState.prefs.lang || 'auto');
              window.ChatSavorI18n.applyToDocument(document);
            }
            var redactBox = $('sp-opt-redact');
            if (redactBox) redactBox.checked = uiState.prefs.redaction === true || uiState.prefs.redaction === 'true';
            resolve(uiState.prefs);
          });
          return;
        }
      } catch (ignored) {}
      resolve(uiState.prefs);
    });
  }

  function renderMarkdownHtml(markdown, consensusTerms, uniqueTerms) {
    var html = '';
    if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.render === 'function') {
      html = window.ChatSavorMarkdown.render(String(markdown || ''));
    } else {
      var div = document.createElement('div');
      div.textContent = String(markdown || '');
      html = '<div class="sp-plain" style="white-space:pre-wrap">' + div.innerHTML + '</div>';
    }
    if (uiState.diffHighlight && reporter && typeof reporter.highlightTermsInHtml === 'function') {
      html = reporter.highlightTermsInHtml(html, consensusTerms || [], uniqueTerms || []);
    }
    return html;
  }

  function renderBasketSelector(st, basket) {
    var sel = $('sp-basket-select');
    if (!sel) return;
    sel.innerHTML = '';
    (st.baskets || []).forEach(function (b) {
      var opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.name + ' (' + (b.items ? b.items.length : 0) + ')';
      if (basket && b.id === basket.id) opt.selected = true;
      sel.appendChild(opt);
    });
    var countEl = $('sp-item-count');
    if (countEl) countEl.textContent = String(basket && basket.items ? basket.items.length : 0);
  }

  function renderModeTabs(basket) {
    var mode = (basket && basket.mode) || 'compare';
    var compareBtn = $('sp-mode-compare');
    var collBtn = $('sp-mode-collection');
    if (compareBtn) {
      compareBtn.classList.toggle('active', mode === 'compare');
      compareBtn.setAttribute('aria-selected', mode === 'compare' ? 'true' : 'false');
    }
    if (collBtn) {
      collBtn.classList.toggle('active', mode === 'collection');
      collBtn.setAttribute('aria-selected', mode === 'collection' ? 'true' : 'false');
    }
    var fullBodyWrap = $('sp-opt-fullbody-wrap');
    if (fullBodyWrap) fullBodyWrap.hidden = mode !== 'compare';
    var conclusionLabel = $('sp-conclusion-label');
    if (conclusionLabel) {
      conclusionLabel.textContent = mode === 'compare'
        ? (currentLang() === 'en' ? 'Overall Conclusion' : '综合评审结论')
        : (currentLang() === 'en' ? 'Collection Summary' : '专题导语');
    }
  }

  function renderMatrix(basket) {
    var card = $('sp-matrix-card');
    var tbody = $('sp-matrix-body');
    if (!card || !tbody) return;
    var items = (basket && basket.items) || [];
    if (!items.length) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    tbody.innerHTML = '';
    var lang = currentLang();
    items.forEach(function (item) {
      var m = item.metrics || (store ? store.computeMetrics(item.markdown, item.citations) : {});
      var tr = document.createElement('tr');
      var cells = [
        { text: reporter ? reporter.displayModelName(item) : (item.platform || 'AI'), cls: '' },
        { text: reporter ? reporter.formatStars(item.rating) : '—', cls: '' },
        { text: (reporter && reporter.verdictLabel(item.verdictTag, lang)) || '—', cls: '' },
        { text: String(m.chars || 0), cls: 'num' },
        { text: String(m.codeBlocks || 0), cls: 'num' },
        { text: String(m.formulas || 0), cls: 'num' },
        { text: String(m.tables || 0), cls: 'num' },
        { text: String(m.citations || 0), cls: 'num' },
      ];
      cells.forEach(function (c) {
        var td = document.createElement('td');
        if (c.cls) td.className = c.cls;
        td.textContent = c.text;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderConsensusAndSplit(basket, analysis) {
    var card = $('sp-consensus-card');
    var chipsEl = $('sp-consensus-chips');
    var splitViewEl = $('sp-split-view');
    var splitPickers = $('sp-split-pickers');
    if (!card || !chipsEl) return;
    var items = (basket && basket.items) || [];
    if (items.length < 2) {
      card.hidden = true;
      if (splitViewEl) splitViewEl.hidden = true;
      return;
    }
    card.hidden = false;
    chipsEl.innerHTML = '';
    var consensus = (analysis && analysis.consensus) || [];
    if (consensus.length) {
      consensus.forEach(function (term) {
        var span = document.createElement('span');
        span.className = 'sp-chip sp-chip-consensus';
        span.textContent = term;
        chipsEl.appendChild(span);
      });
    } else {
      var emptyChip = document.createElement('span');
      emptyChip.className = 'sp-chip';
      emptyChip.textContent = currentLang() === 'en' ? 'No shared high-frequency terms yet' : '暂无显著高频共识词';
      chipsEl.appendChild(emptyChip);
    }

    var leftSel = $('sp-split-left-select');
    var rightSel = $('sp-split-right-select');
    if (!items.some(function (i) { return i.id === uiState.splitLeftId; })) uiState.splitLeftId = items[0].id;
    if (!items.some(function (i) { return i.id === uiState.splitRightId; }) || uiState.splitRightId === uiState.splitLeftId) {
      uiState.splitRightId = (items[1] || items[0]).id;
    }
    if (leftSel && rightSel) {
      [leftSel, rightSel].forEach(function (sel, sIdx) {
        sel.innerHTML = '';
        items.forEach(function (it, idx) {
          var opt = document.createElement('option');
          opt.value = it.id;
          opt.textContent = (idx + 1) + '. ' + (reporter ? reporter.displayModelName(it) : it.platform);
          if ((sIdx === 0 && it.id === uiState.splitLeftId) || (sIdx === 1 && it.id === uiState.splitRightId)) {
            opt.selected = true;
          }
          sel.appendChild(opt);
        });
      });
    }

    if (splitPickers) splitPickers.hidden = !uiState.splitView;
    if (splitViewEl) {
      splitViewEl.hidden = !uiState.splitView;
      if (uiState.splitView) {
        var leftItem = items.find(function (i) { return i.id === uiState.splitLeftId; }) || items[0];
        var rightItem = items.find(function (i) { return i.id === uiState.splitRightId; }) || items[1] || items[0];
        var lh = $('sp-split-left-head');
        var lb = $('sp-split-left-body');
        var rh = $('sp-split-right-head');
        var rb = $('sp-split-right-body');
        if (lh) lh.textContent = reporter ? reporter.displayModelName(leftItem) : leftItem.platform;
        if (rh) rh.textContent = reporter ? reporter.displayModelName(rightItem) : rightItem.platform;
        if (lb) lb.innerHTML = renderMarkdownHtml(leftItem.markdown, consensus, analysis && analysis.uniqueByItem[leftItem.id]);
        if (rb) rb.innerHTML = renderMarkdownHtml(rightItem.markdown, consensus, analysis && analysis.uniqueByItem[rightItem.id]);
      }
    }
  }

  function renderPlatformFilters(basket) {
    var bar = $('sp-collection-bar');
    var row = $('sp-platform-filters');
    if (!bar || !row) return;
    var items = (basket && basket.items) || [];
    if (!items.length || (basket && basket.mode !== 'collection')) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    var platforms = [];
    items.forEach(function (it) {
      if (it.platform && platforms.indexOf(it.platform) === -1) platforms.push(it.platform);
    });
    if (uiState.platformFilter && platforms.indexOf(uiState.platformFilter) === -1) {
      uiState.platformFilter = '';
    }
    row.innerHTML = '';
    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'sp-chip sp-chip-filter' + (!uiState.platformFilter ? ' active' : '');
    allBtn.textContent = (currentLang() === 'en' ? 'All (' : '全部 (') + items.length + ')';
    allBtn.addEventListener('click', function () { uiState.platformFilter = ''; render(); });
    row.appendChild(allBtn);

    platforms.forEach(function (p) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-chip sp-chip-filter' + (uiState.platformFilter === p ? ' active' : '');
      btn.textContent = p;
      btn.addEventListener('click', function () { uiState.platformFilter = p; render(); });
      row.appendChild(btn);
    });
  }

  function createItemCard(basket, item, index, total, analysis) {
    var lang = currentLang();
    var mode = basket.mode || 'compare';
    var card = document.createElement('article');
    card.className = 'sp-item-card';
    card.dataset.itemId = item.id;

    // Header
    var head = document.createElement('div');
    head.className = 'sp-item-head';
    var idBox = document.createElement('div');
    idBox.className = 'sp-item-identity';

    var badge = document.createElement('span');
    badge.className = 'sp-platform-badge';
    badge.textContent = item.platform || 'AI';
    idBox.appendChild(badge);

    var titleEl = document.createElement('span');
    titleEl.className = 'sp-item-title';
    titleEl.textContent = item.sectionTitle || item.title || '未命名回答';
    titleEl.title = item.sectionTitle || item.title || '';
    idBox.appendChild(titleEl);
    head.appendChild(idBox);

    var ops = document.createElement('div');
    ops.className = 'sp-item-ops';

    if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
      var link = document.createElement('a');
      link.className = 'sp-item-op';
      link.href = item.sourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = '↗';
      link.title = lang === 'en' ? 'Open source tab' : '打开原对话';
      ops.appendChild(link);
    }

    var upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'sp-item-op';
    upBtn.textContent = '↑';
    upBtn.disabled = index === 0;
    upBtn.title = '上移';
    upBtn.addEventListener('click', function () {
      store.moveItem(basket.id, item.id, 'up').then(function (r) { if (r.state) { uiState.storeState = r.state; render(); } });
    });
    ops.appendChild(upBtn);

    var downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'sp-item-op';
    downBtn.textContent = '↓';
    downBtn.disabled = index === total - 1;
    downBtn.title = '下移';
    downBtn.addEventListener('click', function () {
      store.moveItem(basket.id, item.id, 'down').then(function (r) { if (r.state) { uiState.storeState = r.state; render(); } });
    });
    ops.appendChild(downBtn);

    var delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'sp-item-op sp-danger-btn';
    delBtn.textContent = '✕';
    delBtn.title = '移出知识篮';
    delBtn.addEventListener('click', function () {
      store.removeItem(basket.id, item.id).then(function (r) { if (r.state) { uiState.storeState = r.state; render(); } });
    });
    ops.appendChild(delBtn);

    head.appendChild(ops);
    card.appendChild(head);

    // Compare mode: rating & verdict tag
    if (mode === 'compare') {
      var evalRow = document.createElement('div');
      evalRow.className = 'sp-item-eval';

      var stars = document.createElement('div');
      stars.className = 'sp-stars';
      stars.setAttribute('role', 'group');
      stars.setAttribute('aria-label', '评分');
      for (var s = 1; s <= 5; s++) {
        (function (starVal) {
          var sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'sp-star-btn' + (starVal <= (item.rating || 0) ? ' filled' : '');
          sb.textContent = '★';
          sb.dataset.star = String(starVal);
          sb.title = starVal + ' 星';
          sb.addEventListener('click', function () {
            var nextRating = item.rating === starVal ? 0 : starVal;
            store.updateItem(basket.id, item.id, { rating: nextRating }).then(function (r) {
              if (r.state) { uiState.storeState = r.state; render(); }
            });
          });
          stars.appendChild(sb);
        })(s);
      }
      evalRow.appendChild(stars);

      var verdictSel = document.createElement('select');
      verdictSel.className = 'sp-verdict-select';
      verdictSel.setAttribute('aria-label', '结论标签');
      var noneOpt = document.createElement('option');
      noneOpt.value = '';
      noneOpt.textContent = lang === 'en' ? 'Tag...' : '选择标签…';
      verdictSel.appendChild(noneOpt);
      (store.VERDICT_TAGS || []).forEach(function (tag) {
        var opt = document.createElement('option');
        opt.value = tag;
        opt.textContent = reporter ? reporter.verdictLabel(tag, lang) : tag;
        if (item.verdictTag === tag) opt.selected = true;
        verdictSel.appendChild(opt);
      });
      verdictSel.addEventListener('change', function () {
        store.updateItem(basket.id, item.id, { verdictTag: verdictSel.value }).then(function (r) {
          if (r.state) { uiState.storeState = r.state; render(); }
        });
      });
      evalRow.appendChild(verdictSel);
      card.appendChild(evalRow);
    } else {
      // Collection mode: editable section title
      var secInput = document.createElement('input');
      secInput.type = 'text';
      secInput.className = 'sp-input';
      secInput.placeholder = lang === 'en' ? 'Custom section heading (optional)...' : '自定义小节标题（可选）...';
      secInput.value = item.sectionTitle || '';
      secInput.addEventListener('change', function () {
        store.updateItem(basket.id, item.id, { sectionTitle: secInput.value }).then(function (r) {
          if (r.state) uiState.storeState = r.state;
        });
      });
      card.appendChild(secInput);
    }

    // Metrics strip
    var m = item.metrics || (store ? store.computeMetrics(item.markdown, item.citations) : {});
    var strip = document.createElement('div');
    strip.className = 'sp-metrics-strip';
    strip.textContent = (m.chars || 0) + ' 字 · 代码 ' + (m.codeBlocks || 0) + ' · 公式 ' + (m.formulas || 0) + ' · 表格 ' + (m.tables || 0) + ' · 引用 ' + (m.citations || 0);
    card.appendChild(strip);

    // Markdown preview
    var isExpanded = !!uiState.expandedIds[item.id];
    var preview = document.createElement('div');
    preview.className = 'sp-md-preview' + (isExpanded ? '' : ' collapsed');
    var consensusTerms = analysis ? analysis.consensus : [];
    var uniqueTerms = analysis && analysis.uniqueByItem ? analysis.uniqueByItem[item.id] : [];
    preview.innerHTML = renderMarkdownHtml(item.markdown, consensusTerms, uniqueTerms);
    card.appendChild(preview);

    var expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'sp-expand-btn';
    expandBtn.textContent = isExpanded ? (lang === 'en' ? 'Collapse ▲' : '收起正文 ▲') : (lang === 'en' ? 'Expand ▼' : '展开全文 ▼');
    expandBtn.addEventListener('click', function () {
      uiState.expandedIds[item.id] = !uiState.expandedIds[item.id];
      render();
    });
    card.appendChild(expandBtn);

    // Reviewer note
    var noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'sp-input sp-item-note';
    noteInput.placeholder = lang === 'en' ? 'Add review note...' : '写一句评审备注或亮点点评...';
    noteInput.value = item.note || '';
    noteInput.addEventListener('change', function () {
      store.updateItem(basket.id, item.id, { note: noteInput.value }).then(function (r) {
        if (r.state) uiState.storeState = r.state;
      });
    });
    card.appendChild(noteInput);

    return card;
  }

  function render() {
    var st = uiState.storeState;
    var basket = activeBasket();
    if (!st || !basket) return;

    renderBasketSelector(st, basket);
    renderModeTabs(basket);

    var items = basket.items || [];
    var emptyEl = $('sp-empty-state');
    var comparePanel = $('sp-compare-panel');
    var conclusionPanel = $('sp-conclusion-panel');
    var listEl = $('sp-items-list');
    var footer = $('sp-footer');

    if (!items.length) {
      if (emptyEl) emptyEl.hidden = false;
      if (comparePanel) comparePanel.hidden = true;
      if (conclusionPanel) conclusionPanel.hidden = true;
      if (listEl) listEl.innerHTML = '';
      var colBar = $('sp-collection-bar');
      if (colBar) colBar.hidden = true;
      if (footer) {
        Array.from(footer.querySelectorAll('.sp-exp-btn')).forEach(function (b) { b.disabled = true; });
      }
      return;
    }

    if (emptyEl) emptyEl.hidden = true;
    if (footer) {
      Array.from(footer.querySelectorAll('.sp-exp-btn')).forEach(function (b) { b.disabled = false; });
    }

    var isCompare = (basket.mode || 'compare') === 'compare';
    if (comparePanel) comparePanel.hidden = !isCompare;
    if (conclusionPanel) conclusionPanel.hidden = false;

    var promptEl = $('sp-topic-prompt');
    if (promptEl && document.activeElement !== promptEl) {
      promptEl.value = basket.topicPrompt || '';
    }
    var concEl = $('sp-overall-conclusion');
    if (concEl && document.activeElement !== concEl) {
      concEl.value = basket.overallConclusion || '';
    }

    var analysis = isCompare && reporter && items.length >= 2 ? reporter.analyzeConsensus(items) : null;
    if (isCompare) {
      renderMatrix(basket);
      renderConsensusAndSplit(basket, analysis);
    } else {
      renderPlatformFilters(basket);
    }

    var visibleItems = (!isCompare && uiState.platformFilter)
      ? items.filter(function (it) { return it.platform === uiState.platformFilter; })
      : items;

    if (listEl) {
      listEl.innerHTML = '';
      visibleItems.forEach(function (it, idx) {
        listEl.appendChild(createItemCard(basket, it, idx, visibleItems.length, analysis));
      });
    }
  }

  function buildCurrentReport() {
    var basket = activeBasket();
    if (!basket || !basket.items || !basket.items.length) return '';
    var redactChecked = !!($('sp-opt-redact') && $('sp-opt-redact').checked);
    var thinkingChecked = !!($('sp-opt-thinking') && $('sp-opt-thinking').checked);
    var fullBodyChecked = !($('sp-opt-fullbody') && !$('sp-opt-fullbody').checked);
    return reporter.buildReport(basket, {
      lang: currentLang(),
      mode: basket.mode || 'compare',
      includeFullBody: fullBodyChecked,
      includeThinking: thinkingChecked,
      includeConsensus: true,
      redact: redactChecked,
      redactOptions: {
        mode: uiState.prefs.redactMode || 'placeholder',
        customWords: uiState.prefs.redactWords || '',
        policyRules: Array.isArray(uiState.prefs.redactionPolicyRules) ? uiState.prefs.redactionPolicyRules : [],
      },
    });
  }

  function safeFilename(base, ext) {
    var clean = String(base || 'chatsavor-report')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, '_')
      .slice(0, 60) || 'chatsavor-report';
    var d = new Date();
    var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return stamp + '_' + clean + '.' + ext;
  }

  function recordHistory(markdown) {
    var basket = activeBasket();
    if (!basket || uiState.prefs.historyEnabled === false) return;
    var db = window.ChatSavorHistoryDB;
    if (db && typeof db.addRecord === 'function') {
      try {
        db.addRecord({
          title: (basket.mode === 'compare' ? '多模型对比：' : '专题合集：') + basket.name,
          platform: 'Multi-Model',
          mode: basket.mode || 'compare',
          markdown: markdown,
          tags: [basket.mode === 'compare' ? '多模型对比' : '知识篮合集'],
        });
      } catch (ignored) {}
    }
  }

  function runCapture(captureMode) {
    if (uiState.busy) return;
    var basket = activeBasket();
    uiState.busy = true;
    showToast('正在抓取当前标签页内容…', 'info');
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) {
      uiState.busy = false;
      showToast('当前环境不支持跨标签页抓取。', 'error');
      return;
    }
    chrome.runtime.sendMessage({
      type: 'CHATSAVOR_BASKET_CAPTURE_ACTIVE',
      captureMode: captureMode,
      basketId: basket ? basket.id : undefined,
    }, function (res) {
      uiState.busy = false;
      if (chrome.runtime && chrome.runtime.lastError) {
        showToast(chrome.runtime.lastError.message || '抓取失败', 'error');
        return;
      }
      if (!res || !res.ok) {
        showToast((res && res.error) || '抓取失败，请确认当前标签页为支持的 AI 聊天页。', 'error');
        return;
      }
      if (res.state) uiState.storeState = res.state;
      render();
      if (res.duplicate) {
        showToast('该内容已在当前知识篮中（已自动去重）。', 'info');
      } else {
        showToast('✅ 已收入「' + (res.basket ? res.basket.name : '知识篮') + '」（共 ' + (res.totalInBasket || 1) + ' 条）', 'info');
      }
    });
  }

  function copyLocalText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return Promise.resolve(navigator.clipboard.writeText(String(text || '')));
    }
    if (window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.copy === 'function') {
      return Promise.resolve(window.ChatSavorMarkdown.copy(String(text || ''), false));
    }
    return Promise.reject(new Error('当前浏览器不支持剪贴板写入'));
  }

  function renderSocialThread(items) {
    currentSocialThread = items || [];
    var panel = $('sp-social-preview');
    var list = $('sp-social-thread-list');
    if (!panel || !list) return;
    list.textContent = '';
    if ($('sp-social-preview-title')) $('sp-social-preview-title').textContent = 'X Thread · 共 ' + currentSocialThread.length + ' 条';
    currentSocialThread.forEach(function (item, index) {
      var card = document.createElement('article');
      card.className = 'sp-social-thread-item' + (item.weight > 280 ? ' is-overweight' : '');
      var meta = document.createElement('div');
      meta.className = 'sp-social-thread-meta';
      var number = document.createElement('span'); number.textContent = '第 ' + (index + 1) + ' 条'; meta.appendChild(number);
      var weight = document.createElement('span'); weight.className = 'sp-social-weight'; weight.textContent = item.weight + '/280'; meta.appendChild(weight);
      var copy = document.createElement('button'); copy.type = 'button'; copy.className = 'sp-mini-btn sp-social-copy-one'; copy.textContent = '复制';
      copy.addEventListener('click', function () {
        copyLocalText(item.text).then(function () { copy.textContent = '✓ 已复制'; showToast('已复制第 ' + (index + 1) + ' 条 Thread'); setTimeout(function () { copy.textContent = '复制'; }, 1500); })
          .catch(function (error) { showToast('复制失败：' + String(error && error.message || error), 'error'); });
      });
      meta.appendChild(copy); card.appendChild(meta);
      var pre = document.createElement('pre'); pre.textContent = item.text; card.appendChild(pre);
      list.appendChild(card);
    });
    panel.hidden = false;
  }

  function reviewExcerpt(record) {
    var markdown = String(record && record.markdown || '');
    var quoted = markdown.match(/^>\s*(?! \[!)(.+)$/m);
    var line = quoted ? quoted[1] : (markdown.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) {
      return s && !/^(#|```|\||---|\- \[)/.test(s);
    })[0] || record.title || '星标记录');
    return line.replace(/[*_`>\[\]]/g, '').slice(0, 280);
  }

  function loadReviewCandidates() {
    var highlights = window.ChatSavorHighlightStore;
    var history = window.ChatSavorHistoryDB;
    var hp = highlights && typeof highlights.listAll === 'function'
      ? Promise.resolve(highlights.listAll()).catch(function () { return []; }) : Promise.resolve([]);
    var rp = history && (typeof history.listAll === 'function' || typeof history.listRecords === 'function')
      ? Promise.resolve(typeof history.listAll === 'function' ? history.listAll() : history.listRecords({})).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([hp, rp]).then(function (results) {
      var fromHighlights = (results[0] || []).filter(function (h) { return h && h.quote; }).map(function (h) {
        return {
          id: 'highlight_' + h.id,
          text: h.quote,
          note: h.note || '',
          title: h.title || '划词高亮',
          platform: h.platform || 'Highlight',
          sourceUrl: h.sourceUrl || ''
        };
      });
      var fromHistory = (results[1] || []).filter(function (r) { return r && r.starred && (r.markdown || r.title); }).map(function (r) {
        return { id: 'history_' + r.id, text: reviewExcerpt(r), title: r.title || '星标记录', platform: r.platform || 'AI', sourceUrl: r.sourceUrl || '' };
      });
      return fromHighlights.concat(fromHistory);
    });
  }

  function effectiveReviewText(item) {
    var text = String(item && item.text || '');
    var redactor = window.ChatSavorRedactor;
    if ($('sp-opt-redact') && $('sp-opt-redact').checked && redactor && typeof redactor.redact === 'function') {
      return redactor.redact(text, {
        mode: uiState.prefs.redactMode || 'placeholder',
        customWords: uiState.prefs.redactWords || '',
        policyRules: Array.isArray(uiState.prefs.redactionPolicyRules) ? uiState.prefs.redactionPolicyRules : []
      }).text;
    }
    return text;
  }

  function renderReviewItems(items) {
    uiState.reviewItems = items || [];
    var list = $('sp-review-list');
    if (!list) return;
    list.textContent = '';
    if ($('sp-review-count')) $('sp-review-count').textContent = uiState.reviewItems.length + ' 条';
    if (!uiState.reviewItems.length) {
      var empty = document.createElement('div'); empty.className = 'sp-review-empty'; empty.textContent = '暂无高亮或星标历史，先在对话页收藏一些内容吧。'; list.appendChild(empty); return;
    }
    uiState.reviewItems.forEach(function (item) {
      var card = document.createElement('article'); card.className = 'sp-review-item';
      var quote = document.createElement('div'); quote.className = 'sp-review-quote'; quote.textContent = effectiveReviewText(item); card.appendChild(quote);
      var noteText = String(item && item.note || '').trim();
      if (noteText) {
        var noteEl = document.createElement('div');
        noteEl.className = 'sp-review-note';
        noteEl.textContent = '✎ 批注：' + noteText;
        card.appendChild(noteEl);
      }
      var source = document.createElement('div'); source.className = 'sp-review-source'; source.textContent = item.platform + ' · ' + item.title; card.appendChild(source);
      var actions = document.createElement('div'); actions.className = 'sp-review-actions';
      var copy = document.createElement('button'); copy.type = 'button'; copy.className = 'sp-mini-btn sp-review-copy'; copy.textContent = '复制金句';
      copy.addEventListener('click', function () {
        var combined = effectiveReviewText(item) + (noteText ? ('\n\n批注：' + noteText) : '');
        copyLocalText(combined).then(function () { copy.textContent = '✓ 已复制'; setTimeout(function () { copy.textContent = '复制金句'; }, 1500); })
          .catch(function (error) { showToast('复制失败：' + String(error && error.message || error), 'error'); });
      });
      var add = document.createElement('button'); add.type = 'button'; add.className = 'sp-mini-btn sp-review-add'; add.textContent = '加入当前知识篮';
      add.addEventListener('click', function () {
        var basket = activeBasket();
        if (!basket || !store) { showToast('当前知识篮不可用', 'error'); return; }
        var md = effectiveReviewText(item) + (noteText ? ('\n\n**批注**：' + noteText) : '');
        store.addItem({
          platform: item.platform, title: '每日回顾：' + item.title, sourceUrl: item.sourceUrl || '',
          markdown: md, question: '每日回顾', captureType: 'daily-review'
        }, basket.id).then(function (res) {
          if (res && res.state) { uiState.storeState = res.state; render(); }
          showToast(res && res.ok ? '✅ 已加入当前知识篮' : ((res && res.error) || '入篮失败'), res && res.ok ? 'info' : 'error');
        });
      });
      actions.appendChild(copy); actions.appendChild(add);
      if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
        var link = document.createElement('a');
        link.className = 'sp-mini-btn sp-review-link';
        link.href = item.sourceUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = '原对话';
        actions.appendChild(link);
      }
      card.appendChild(actions); list.appendChild(card);
    });
  }

  function refreshDailyReview() {
    var refresh = $('sp-review-refresh');
    if (refresh) refresh.disabled = true;
    return loadReviewCandidates().then(function (candidates) {
      for (var i = candidates.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = candidates[i]; candidates[i] = candidates[j]; candidates[j] = tmp;
      }
      renderReviewItems(candidates.slice(0, 3));
    }).catch(function () { renderReviewItems([]); }).then(function () { if (refresh) refresh.disabled = false; });
  }

  function handleExport(format) {
    var basket = activeBasket();
    if (!basket || !basket.items || !basket.items.length) return;
    var markdown = buildCurrentReport();
    if (!markdown.trim()) return;
    var title = (basket.mode === 'compare' ? '多模型对比：' : '专题合集：') + basket.name;
    var runner = window.ChatSavorExportRunner;

    if (format === 'copy') {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(markdown).then(function () {
          recordHistory(markdown);
          showToast('✅ 已复制对比报告 Markdown 到剪贴板');
        }).catch(function () {
          showToast('剪贴板写入失败，请尝试下载 .md', 'error');
        });
      }
      return;
    }
    if (format === 'md') {
      if (runner) runner.downloadBlob(markdown, safeFilename(basket.name, 'md'), 'text/markdown');
      recordHistory(markdown);
      showToast('✅ 已导出 Markdown 报告');
      return;
    }
    if (format === 'docx') {
      if (window.ChatSavorDocx && typeof window.ChatSavorDocx.build === 'function') {
        var useAsync = typeof window.ChatSavorDocx.needsAsyncMedia === 'function' && window.ChatSavorDocx.needsAsyncMedia(markdown);
        var p = useAsync && typeof window.ChatSavorDocx.buildAsync === 'function'
          ? window.ChatSavorDocx.buildAsync(markdown, { title: title })
          : Promise.resolve(window.ChatSavorDocx.build(markdown, { title: title }));
        p.then(function (blob) {
          if (runner) runner.saveBlob(blob, safeFilename(basket.name, 'docx'));
          recordHistory(markdown);
          showToast('✅ 已导出原生 Word (.docx) 报告');
        }).catch(function (err) {
          showToast('Word 导出失败：' + String(err && err.message || err), 'error');
        });
      }
      return;
    }
    if (format === 'pptx') {
      if (window.ChatSavorPptx && typeof window.ChatSavorPptx.build === 'function') {
        var pptxP = typeof window.ChatSavorPptx.buildAsync === 'function'
          ? window.ChatSavorPptx.buildAsync(markdown, { title: title, platform: 'Multi-Model' })
          : Promise.resolve(window.ChatSavorPptx.build(markdown, { title: title, platform: 'Multi-Model' }));
        pptxP.then(function (blob) {
          if (runner) runner.saveBlob(blob, safeFilename(basket.name, 'pptx'));
          recordHistory(markdown);
          showToast('✅ 已导出原生可编辑 PPTX 报告');
        }).catch(function (err) {
          showToast('PPTX 导出失败：' + String(err && err.message || err), 'error');
        });
      }
      return;
    }
    if (format === 'wechat') {
      if (window.ChatSavorWechat && typeof window.ChatSavorWechat.copyForWechat === 'function') {
        window.ChatSavorWechat.copyForWechat(markdown, { theme: 'tech-blue', footnotes: true }).then(function (res) {
          if (res && res.ok) {
            showToast('✅ 已复制公众号排版，可直接粘贴至微信编辑器');
          } else {
            showToast('复制公众号排版失败', 'error');
          }
        });
      }
      return;
    }
    if (format === 'social') {
      var social = window.ChatSavorSocial;
      if (!social) { showToast('分发模块未加载，请重新打开 Side Panel', 'error'); return; }
      var target = $('sp-social-platform') ? $('sp-social-platform').value : 'zhihu';
      if (target === 'x') {
        var thread = social.splitThread(markdown, { maxWeight: 280, numbering: true });
        renderSocialThread(thread);
        showToast('已生成 ' + thread.length + ' 条 X Thread 预览');
        return;
      }
      var formatted = social.formatForPlatform(markdown, target);
      copyLocalText(formatted.markdown).then(function () {
        recordHistory(markdown);
        var button = $('sp-export-social');
        if (button) { button.textContent = '✓ 已复制'; setTimeout(function () { button.textContent = '分发'; }, 1500); }
        showToast('✅ 已复制' + formatted.label + '分发 Markdown（脱敏设置已生效）');
      }).catch(function (error) { showToast('分发复制失败：' + String(error && error.message || error), 'error'); });
      return;
    }
    if (format === 'pdf') {
      if (runner && typeof runner.downloadPdf === 'function') {
        runner.downloadPdf(markdown, {
          text: markdown,
          filename: safeFilename(basket.name, 'pdf'),
          meta: { title: title, platform: 'Multi-Model' },
        });
        recordHistory(markdown);
        showToast('✅ 已打开 PDF 打印工作台');
      }
      return;
    }
    if (format === 'slides') {
      if (window.ChatSavorSlides && typeof window.ChatSavorSlides.buildSlidesHtml === 'function') {
        var slidesHtml = window.ChatSavorSlides.buildSlidesHtml(markdown, { title: title, platform: 'Multi-Model' });
        if (runner) runner.downloadBlob(slidesHtml, safeFilename(basket.name, 'slides.html'), 'text/html');
        recordHistory(markdown);
        showToast('✅ 已导出离线幻灯片');
      }
      return;
    }
    if (format === 'card') {
      if (window.ChatSavorCardImage && typeof window.ChatSavorCardImage.renderToBlobs === 'function') {
        showToast('正在渲染高清对比长图…');
        window.ChatSavorCardImage.renderToBlobs(markdown, { title: title, platform: 'Multi-Model' }, {
          theme: uiState.prefs.cardTheme || 'light',
          layout: uiState.prefs.cardLayout || 'standard',
        }).then(function (blobs) {
          (blobs || []).forEach(function (blob, i) {
            var suffix = blobs.length > 1 ? ('_' + (i + 1)) : '';
            if (runner) runner.saveBlob(blob, safeFilename(basket.name + suffix, 'png'));
          });
          recordHistory(markdown);
          showToast('✅ 已导出 ' + (blobs ? blobs.length : 0) + ' 张高清长图');
        }).catch(function (err) {
          showToast('长图渲染失败：' + String(err && err.message || err), 'error');
        });
      }
      return;
    }
    if (format === 'vault') {
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({
          type: 'CHATSAVOR_SAVE_TO_VAULT',
          vaultId: uiState.prefs.activeVaultProfile || undefined,
          subDir: uiState.prefs.vaultDir || '',
          filename: safeFilename(basket.name, 'md'),
          markdown: markdown,
          assets: [],
        }, function (res) {
          if (chrome.runtime && chrome.runtime.lastError) {
            showToast('写入本地库失败：' + chrome.runtime.lastError.message, 'error');
            return;
          }
          if (res && res.ok) {
            recordHistory(markdown);
            showToast(res.mode === 'silent' ? '✅ 已静默写入本地知识库' : '✅ 已打开本地库写入授权页');
          } else {
            showToast('写入本地库失败：' + ((res && res.error) || '未知错误'), 'error');
          }
        });
      }
    }
  }

  function bindEvents() {
    var sel = $('sp-basket-select');
    if (sel) {
      sel.addEventListener('change', function () {
        store.setActiveBasket(sel.value).then(function (r) {
          if (r && r.state) { uiState.storeState = r.state; uiState.platformFilter = ''; render(); }
        });
      });
    }

    function openInlinePrompt(title, defaultValue, onConfirm) {
      var existing = document.getElementById('sp-inline-prompt-overlay');
      if (existing) existing.remove();
      var overlay = document.createElement('div');
      overlay.id = 'sp-inline-prompt-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;padding:16px;';
      var box = document.createElement('div');
      box.style.cssText = 'width:100%;max-width:300px;background:var(--sp-bg,#fff);color:var(--sp-text,#0f172a);border:1px solid var(--sp-border,#e2e8f0);border-radius:10px;padding:14px;box-shadow:0 12px 32px rgba(0,0,0,.22);';
      var heading = document.createElement('div');
      heading.style.cssText = 'font-size:13px;font-weight:600;margin-bottom:8px;';
      heading.textContent = title;
      var input = document.createElement('input');
      input.type = 'text';
      input.value = defaultValue || '';
      input.style.cssText = 'width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid var(--sp-border,#cbd5e1);border-radius:7px;font-size:12.5px;background:var(--sp-surface,#fff);color:var(--sp-text,#0f172a);margin-bottom:10px;';
      var actions = document.createElement('div');
      actions.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'sp-mini-btn';
      cancelBtn.textContent = '取消';
      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'sp-exp-btn sp-exp-primary';
      okBtn.style.cssText = 'padding:4px 12px;font-size:12px;';
      okBtn.textContent = '确定';
      function cleanup() { overlay.remove(); }
      function submit() {
        var val = (input.value || '').trim();
        if (!val) { input.focus(); return; }
        cleanup();
        onConfirm(val);
      }
      cancelBtn.addEventListener('click', cleanup);
      okBtn.addEventListener('click', submit);
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
        else if (e.key === 'Escape') { e.preventDefault(); cleanup(); }
      });
      overlay.addEventListener('click', function (e) { if (e.target === overlay) cleanup(); });
      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      box.appendChild(heading);
      box.appendChild(input);
      box.appendChild(actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      input.focus();
      input.select();
    }

    var newBtn = $('sp-basket-new');
    if (newBtn) {
      newBtn.addEventListener('click', function () {
        openInlinePrompt('请输入新知识篮名称', '新对比专题', function (name) {
          store.createBasket(name).then(function (r) {
            if (!r.ok) { showToast(r.error, 'error'); return; }
            uiState.storeState = r.state;
            uiState.platformFilter = '';
            render();
            showToast('✅ 已创建知识篮「' + r.basket.name + '」');
          });
        });
      });
    }

    var renameBtn = $('sp-basket-rename');
    if (renameBtn) {
      renameBtn.addEventListener('click', function () {
        var b = activeBasket();
        if (!b) return;
        openInlinePrompt('重命名当前知识篮', b.name, function (next) {
          store.renameBasket(b.id, next).then(function (r) {
            if (!r.ok) { showToast(r.error, 'error'); return; }
            uiState.storeState = r.state;
            render();
          });
        });
      });
    }

    function openInlineConfirm(title, desc, confirmLabel, onConfirm) {
      var prev = document.getElementById('sp-inline-prompt');
      if (prev) prev.remove();
      var overlay = document.createElement('div');
      overlay.id = 'sp-inline-prompt';
      overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;padding:16px;';
      var box = document.createElement('div');
      box.style.cssText = 'width:100%;max-width:300px;background:var(--sp-bg,#fff);color:var(--sp-text,#0f172a);border:1px solid var(--sp-border,#e2e8f0);border-radius:10px;padding:14px;box-shadow:0 16px 40px rgba(0,0,0,0.22);display:flex;flex-direction:column;gap:10px;';
      var heading = document.createElement('div');
      heading.style.cssText = 'font-size:13px;font-weight:600;';
      heading.textContent = title;
      var body = document.createElement('div');
      body.style.cssText = 'font-size:12px;color:var(--sp-muted,#64748b);line-height:1.5;';
      body.textContent = desc;
      var actions = document.createElement('div');
      actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
      var cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'sp-mini-btn';
      cancelBtn.textContent = '取消';
      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'sp-mini-btn sp-danger-btn';
      okBtn.style.cssText = 'padding:4px 12px;font-size:12px;';
      okBtn.textContent = confirmLabel || '确定';
      function cleanup() { overlay.remove(); }
      cancelBtn.addEventListener('click', cleanup);
      okBtn.addEventListener('click', function () { cleanup(); onConfirm(); });
      overlay.addEventListener('click', function (e) { if (e.target === overlay) cleanup(); });
      actions.appendChild(cancelBtn);
      actions.appendChild(okBtn);
      box.appendChild(heading);
      box.appendChild(body);
      box.appendChild(actions);
      overlay.appendChild(box);
      document.body.appendChild(overlay);
      okBtn.focus();
    }

    var clearBtn = $('sp-basket-clear');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        var b = activeBasket();
        if (!b || !b.items.length) return;
        openInlineConfirm(
          '清空当前知识篮？',
          '将移除「' + b.name + '」中的全部 ' + b.items.length + ' 条记录（不影响离线知识库历史）。',
          '确认清空',
          function () {
            store.clearBasket(b.id).then(function (r) {
              if (r && r.state) { uiState.storeState = r.state; render(); showToast('已清空当前知识篮'); }
            });
          }
        );
      });
    }

    var delBtn = $('sp-basket-delete');
    if (delBtn) {
      delBtn.addEventListener('click', function () {
        var b = activeBasket();
        if (!b) return;
        openInlineConfirm(
          '删除当前知识篮？',
          '将删除「' + b.name + '」（含 ' + (b.items ? b.items.length : 0) + ' 条记录）。若这是最后一个篮子，会自动新建空默认篮。',
          '确认删除',
          function () {
            store.deleteBasket(b.id).then(function (r) {
              if (r && r.state) { uiState.storeState = r.state; render(); showToast('已删除知识篮'); }
            });
          }
        );
      });
    }

    ['sp-mode-compare', 'sp-mode-collection'].forEach(function (id) {
      var btn = $(id);
      if (!btn) return;
      btn.addEventListener('click', function () {
        var b = activeBasket();
        if (!b) return;
        store.updateBasketMeta(b.id, { mode: btn.dataset.mode }).then(function (r) {
          if (r && r.state) { uiState.storeState = r.state; render(); }
        });
      });
    });

    var capLatest = $('sp-capture-latest');
    if (capLatest) capLatest.addEventListener('click', function () { runCapture('latest'); });
    var capSel = $('sp-capture-selection');
    if (capSel) capSel.addEventListener('click', function () { runCapture('selection'); });
    var capDigest = $('sp-capture-digest');
    if (capDigest) capDigest.addEventListener('click', function () { runCapture('digest'); });

    var dailyReview = $('sp-daily-review');
    if (dailyReview) dailyReview.addEventListener('toggle', function () { if (dailyReview.open) refreshDailyReview(); });
    var reviewRefresh = $('sp-review-refresh');
    if (reviewRefresh) reviewRefresh.addEventListener('click', refreshDailyReview);
    var socialCopyAll = $('sp-social-copy-all');
    if (socialCopyAll) socialCopyAll.addEventListener('click', function () {
      if (!currentSocialThread.length) return;
      copyLocalText(currentSocialThread.map(function (item) { return item.text; }).join('\n\n---\n\n')).then(function () {
        socialCopyAll.textContent = '✓ 已复制'; showToast('已复制全部 ' + currentSocialThread.length + ' 条 Thread');
        setTimeout(function () { socialCopyAll.textContent = '复制全部'; }, 1500);
      }).catch(function (error) { showToast('复制失败：' + String(error && error.message || error), 'error'); });
    });
    var socialClose = $('sp-social-close');
    if (socialClose) socialClose.addEventListener('click', function () { if ($('sp-social-preview')) $('sp-social-preview').hidden = true; });

    var popoutBtn = $('sp-popout-btn');
    if (popoutBtn) {
      popoutBtn.addEventListener('click', function () {
        try {
          if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
            chrome.tabs.create({ url: chrome.runtime.getURL('src/sidepanel/sidepanel.html?expanded=1') });
          }
        } catch (ignored) {}
      });
    }

    var optionsBtn = $('sp-options-btn');
    if (optionsBtn) {
      optionsBtn.addEventListener('click', function () {
        try {
          var targetUrl = 'src/options/options.html#kb';
          if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.create === 'function' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
            chrome.tabs.create({ url: chrome.runtime.getURL(targetUrl) });
          } else if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
          }
        } catch (ignored) {}
      });
    }

    // ── Unified Side Panel: Basket | Offline Knowledge Base ──
    var topTabs = document.querySelectorAll('.sp-top-tab');
    topTabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTopView(btn.dataset.spView === 'kb' ? 'kb' : 'basket');
      });
    });
    document.querySelectorAll('.sp-kb-subtab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchKbSubView(btn.dataset.spKbTab === 'highlights' ? 'highlights' : 'notes');
      });
    });
    var kbOpenFull = $('sp-kb-open-full');
    if (kbOpenFull) {
      kbOpenFull.addEventListener('click', function () {
        try {
          if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create && chrome.runtime && chrome.runtime.getURL) {
            chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html#kb') });
          }
        } catch (ignored) {}
      });
    }
    ['sp-kb-search', 'sp-kb-platform', 'sp-kb-starred'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener(id === 'sp-kb-search' ? 'input' : 'change', renderKbNotes);
    });
    if ($('sp-kb-unified-search')) $('sp-kb-unified-search').addEventListener('input', renderKbUnifiedSearch);
    if ($('sp-kb-unified-clear')) $('sp-kb-unified-clear').addEventListener('click', function () {
      kbState.unifiedType = '';
      if ($('sp-kb-unified-search')) $('sp-kb-unified-search').value = '';
      renderKbUnifiedSearch();
    });
    if ($('sp-kb-unified-handoff-target')) {
      var updateUnifiedHandoffBadge = function () {
        var b = $('sp-kb-unified-handoff-badge');
        var api = window.ChatSavorHandoff;
        if (!b || !api || typeof api.getFileUploadSupport !== 'function') return;
        var sup = api.getFileUploadSupport($('sp-kb-unified-handoff-target').value);
        b.textContent = sup.label || '';
        b.setAttribute('data-level', sup.level || 'fallback');
      };
      $('sp-kb-unified-handoff-target').addEventListener('change', updateUnifiedHandoffBadge);
      updateUnifiedHandoffBadge();
    }
    if ($('sp-kb-unified-export')) $('sp-kb-unified-export').addEventListener('click', function () {
      var us = window.ChatSavorUnifiedSearch;
      if (!us || typeof us.formatUnifiedMarkdown !== 'function') return;
      var q = ($('sp-kb-unified-search') && $('sp-kb-unified-search').value || '').trim();
      var basket = typeof activeBasket === 'function' ? activeBasket() : null;
      var out = us.searchAll(q, {
        history: kbState.notes || [],
        highlights: kbState.highlights || [],
        basketItems: (basket && Array.isArray(basket.items)) ? basket.items : []
      });
      var md = us.formatUnifiedMarkdown(out, kbState.unifiedType || '');
      var fn = 'chatsavor-unified-' + new Date().toISOString().slice(0, 10) + '.md';
      var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a'); a.href = url; a.download = fn;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 500);
      showToast('✓ 已导出 ' + fn);
    });
    if ($('sp-kb-unified-handoff')) $('sp-kb-unified-handoff').addEventListener('click', function () {
      var us = window.ChatSavorUnifiedSearch;
      var handoffApi = window.ChatSavorHandoff;
      if (!us || typeof us.formatUnifiedMarkdown !== 'function') return;
      var q = ($('sp-kb-unified-search') && $('sp-kb-unified-search').value || '').trim();
      var basket = typeof activeBasket === 'function' ? activeBasket() : null;
      var out = us.searchAll(q, {
        history: kbState.notes || [],
        highlights: kbState.highlights || [],
        basketItems: (basket && Array.isArray(basket.items)) ? basket.items : []
      });
      var md = us.formatUnifiedMarkdown(out, kbState.unifiedType || '');
      var targetId = ($('sp-kb-unified-handoff-target') && $('sp-kb-unified-handoff-target').value) || 'gemini';
      var filename = 'chatsavor-unified-' + new Date().toISOString().slice(0, 10) + '.md';
      if (handoffApi && typeof handoffApi.startHandoff === 'function') {
        handoffApi.startHandoff(targetId, md, {
          sourcePlatform: 'ChatSavor KB',
          title: '全库检索专题' + (q ? ('：' + q) : ''),
          turnCount: out.total,
          mode: 'file',
          filename: filename
        }).then(function (res) {
          if (res && res.ok) showToast('✓ 正在打开目标平台并上传 ' + filename);
          else copyLocalText(md).then(function () { showToast('接力失败，已复制专题 Markdown', 'error'); }).catch(function () {});
        });
      } else {
        copyLocalText(md).then(function () { showToast('已复制专题 Markdown（请粘贴到目标平台）'); }).catch(function () {});
      }
    });
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', function (ev) {
        if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && String(ev.key || '').toLowerCase() === 'f') {
          ev.preventDefault();
          if (typeof switchTopView === 'function') switchTopView('kb');
          if (typeof switchKbSubView === 'function') switchKbSubView('unified');
          var inputEl = $('sp-kb-unified-search');
          if (inputEl && typeof inputEl.focus === 'function') inputEl.focus();
        }
      });
    }
    ['sp-kb-hl-search', 'sp-kb-hl-color', 'sp-kb-hl-only-notes'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener(id === 'sp-kb-hl-search' ? 'input' : 'change', renderKbHighlights);
    });
    var kbDetailBack = $('sp-kb-detail-back');
    if (kbDetailBack) kbDetailBack.addEventListener('click', function () { closeKbDetail(); });
    var kbHlRefresh = $('sp-kb-hl-refresh');
    if (kbHlRefresh) kbHlRefresh.addEventListener('click', function () { refreshKbAll(); });
    var kbHlMigrate = $('sp-kb-hl-migrate');
    if (kbHlMigrate) kbHlMigrate.addEventListener('click', migrateLegacyHighlightsFromSidepanel);

    var closeBtn = $('sp-close-btn');
    if (closeBtn) {
      var isExpandedTab = typeof location !== 'undefined' && location.search && location.search.indexOf('expanded=1') !== -1;
      if (isExpandedTab) {
        closeBtn.textContent = '←';
        closeBtn.setAttribute('title', '返回 / 关闭当前页');
        closeBtn.setAttribute('aria-label', '返回');
      }
      closeBtn.addEventListener('click', function () {
        try {
          if (isExpandedTab && typeof history !== 'undefined' && history.length > 1) {
            history.back();
            return;
          }
          if (typeof window !== 'undefined' && typeof window.close === 'function') {
            window.close();
          }
        } catch (ignored) {}
      });
    }

    function scheduleMetaSave(field, el) {
      if (!el) return;
      function flushSave(basketId, val) {
        if (metaDebounceTimers[field]) {
          clearTimeout(metaDebounceTimers[field]);
          delete metaDebounceTimers[field];
        }
        var patch = {};
        patch[field] = val;
        store.updateBasketMeta(basketId, patch).then(function (r) {
          if (r && r.state) uiState.storeState = r.state;
        });
      }
      el.addEventListener('input', function () {
        var b = activeBasket();
        if (!b) return;
        var val = el.value;
        var bid = b.id;
        if (metaDebounceTimers[field]) clearTimeout(metaDebounceTimers[field]);
        metaDebounceTimers[field] = setTimeout(function () { flushSave(bid, val); }, 250);
      });
      el.addEventListener('blur', function () {
        var b = activeBasket();
        if (!b) return;
        if (metaDebounceTimers[field]) flushSave(b.id, el.value);
      });
    }
    scheduleMetaSave('topicPrompt', $('sp-topic-prompt'));
    scheduleMetaSave('overallConclusion', $('sp-overall-conclusion'));

    var diffToggle = $('sp-diff-highlight-toggle');
    if (diffToggle) {
      diffToggle.addEventListener('change', function () {
        uiState.diffHighlight = diffToggle.checked;
        render();
      });
    }

    var splitToggle = $('sp-split-view-toggle');
    if (splitToggle) {
      splitToggle.addEventListener('change', function () {
        uiState.splitView = splitToggle.checked;
        render();
      });
    }

    var leftSel = $('sp-split-left-select');
    if (leftSel) leftSel.addEventListener('change', function () { uiState.splitLeftId = leftSel.value; render(); });
    var rightSel = $('sp-split-right-select');
    if (rightSel) rightSel.addEventListener('change', function () { uiState.splitRightId = rightSel.value; render(); });

    var expMap = {
      'sp-export-copy': 'copy',
      'sp-export-md': 'md',
      'sp-export-docx': 'docx',
      'sp-export-pptx': 'pptx',
      'sp-export-wechat': 'wechat',
      'sp-export-social': 'social',
      'sp-export-pdf': 'pdf',
      'sp-export-slides': 'slides',
      'sp-export-card': 'card',
      'sp-export-vault': 'vault',
    };
    Object.keys(expMap).forEach(function (id) {
      var btn = $(id);
      if (btn) btn.addEventListener('click', function () { handleExport(expMap[id]); });
    });
  }

  function init() {
    if (!store || !reporter) return Promise.resolve();
    bindEvents();
    store.subscribe(function (nextState) {
      uiState.storeState = nextState;
      var activeEl = document.activeElement;
      var isTypingMeta = activeEl && (activeEl.id === 'sp-topic-prompt' || activeEl.id === 'sp-overall-conclusion');
      if (isTypingMeta) {
        var b = activeBasket();
        renderBasketSelector(nextState, b);
        renderMatrix(b);
        return;
      }
      render();
    });
    return Promise.all([loadPrefs(), store.loadState()]).then(function (results) {
      uiState.storeState = results[1];
      var aiBtn = $('sp-ai-judge');
      var localAiCfg = uiState.prefs && uiState.prefs.localAi;
      if (aiBtn) aiBtn.hidden = !(localAiCfg && localAiCfg.enabled === true);
      var crossBtn = $('sp-citation-crosscheck');
      var crossReport = $('sp-citation-report');
      if (crossBtn && !crossBtn.dataset.bound) {
        crossBtn.dataset.bound = '1';
        crossBtn.addEventListener('click', function () {
          var scholar = globalThis.ChatSavorScholar;
          var b = activeBasket();
          if (!scholar || !b || !b.items.length || !crossReport) return;
          var check = scholar.crossCheckCitations(b.items);
          crossReport.hidden = false;
          crossReport.textContent = '共去重 ' + check.totalUniqueUrls + ' 条引用：共识来源 ' + check.consensus.length + ' 条 / 孤立来源 ' + check.isolated.length + ' 条。';
        });
      }
      if (aiBtn && !aiBtn.dataset.bound) {
        aiBtn.dataset.bound = '1';
        aiBtn.addEventListener('click', function () {
          var ai = globalThis.ChatSavorLocalAI;
          var b = activeBasket();
          var ta = $('sp-overall-conclusion');
          if (!ai || !b || !b.items.length || !ta) return;
          if (ta.value && ta.value.trim()) {
            showToast('结论框已有手写内容，请先清空后再使用 AI 对比裁判。', 'error');
            return;
          }
          showToast('正在调用本机 AI 归纳共识与分歧…');
          ai.judgeCompare(b.items, uiState.prefs && uiState.prefs.localAi).then(function (res) {
            if (res && res.ok && res.markdown) {
              ta.value = res.markdown;
              showToast('✅ 已生成 AI 对比裁判摘要。');
            } else {
              showToast('本地 AI 未连通（已降级）：' + ((res && res.error) || '请检查本机服务'), 'error');
            }
          });
        });
      }
      var captureAllBtn = $('sp-capture-all-tabs');
      if (captureAllBtn && !captureAllBtn.dataset.bound) {
        captureAllBtn.dataset.bound = '1';
        captureAllBtn.addEventListener('click', function () {
          var b = activeBasket();
          if (!chrome || !chrome.runtime || !chrome.runtime.sendMessage) return;
          showToast('正在扫描并抓取当前窗口全部 AI 标签页…');
          chrome.runtime.sendMessage({ type: 'CHATSAVOR_BASKET_CAPTURE_ALL', basketId: b && b.id }, function (res) {
            if (chrome.runtime && chrome.runtime.lastError) {
              showToast('批量抓取失败：' + chrome.runtime.lastError.message, 'error');
              return;
            }
            if (!res || !res.ok) {
              showToast('批量抓取失败：' + ((res && res.error) || '请重试'), 'error');
              return;
            }
            store.loadState().then(function (nextState) {
              uiState.storeState = nextState;
              render();
              showToast('✅ 已抓取 ' + (res.capturedCount || 0) + ' 个标签页（跳过 ' + (res.skippedCount || 0) + ' 个）。');
            });
          });
        });
      }
      render();
      refreshKbAll();
      applyInitialSidepanelView();
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
          chrome.storage.onChanged.addListener(function (changes, area) {
            if (!changes) return;
            if (area === 'session' && changes.cs_sidepanel_view && changes.cs_sidepanel_view.newValue) {
              var nextView = changes.cs_sidepanel_view.newValue;
              if (nextView === 'kb' || nextView === 'basket') {
                switchTopView(nextView);
                try { chrome.storage.session.remove('cs_sidepanel_view'); } catch (ignored) {}
              }
            }
            if (area === 'local' && (changes.chatsavor_highlights || changes.history)) {
              refreshKbAll();
            }
          });
        }
      } catch (ignored) {}
      return uiState.storeState;
    });
  }

  // ── Unified Side Panel: Offline Knowledge Base Drawer Logic ──
  var kbState = {
    topView: 'basket',
    subView: 'notes',
    notes: [],
    highlights: [],
    hlSelected: {},
    detailId: '',
  };

  function formatKbTime(ts) {
    if (!ts) return '';
    try {
      var d = new Date(ts);
      var p2 = function (n) { return n < 10 ? '0' + n : String(n); };
      return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    } catch (ignored) { return ''; }
  }

  function loadKbNotesData() {
    var db = window.ChatSavorHistoryDB;
    if (db && typeof db.listAll === 'function') {
      return Promise.resolve(db.listAll()).catch(function () { return []; });
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
      return new Promise(function (resolve) {
        chrome.storage.local.get('history', function (res) {
          var raw = res && res.history;
          if (typeof raw === 'string') {
            try { raw = JSON.parse(raw); } catch (ignored) { raw = []; }
          }
          resolve(Array.isArray(raw) ? raw : []);
        });
      });
    }
    return Promise.resolve([]);
  }

  function loadKbHighlightsData() {
    var hl = window.ChatSavorHighlightStore;
    if (hl && typeof hl.listAll === 'function') {
      return Promise.resolve(hl.listAll()).catch(function () { return []; });
    }
    return Promise.resolve([]);
  }

  function updateKbBadges() {
    var notesCount = kbState.notes.length;
    var hlCount = kbState.highlights.length;
    var starredCount = kbState.notes.filter(function (n) { return n && n.starred; }).length;
    if ($('sp-kb-top-count')) $('sp-kb-top-count').textContent = String(notesCount + hlCount);
    if ($('sp-kb-notes-count')) $('sp-kb-notes-count').textContent = String(notesCount);
    if ($('sp-kb-hl-count')) $('sp-kb-hl-count').textContent = String(hlCount);
    if ($('sp-kb-stats-text')) {
      $('sp-kb-stats-text').textContent = '笔记 ' + notesCount + ' · 高亮 ' + hlCount + ' · 星标 ' + starredCount;
    }
    var platformSel = $('sp-kb-platform');
    if (platformSel) {
      var prev = platformSel.value;
      var seen = Object.create(null);
      kbState.notes.forEach(function (n) { if (n && n.platform) seen[n.platform] = true; });
      platformSel.textContent = '';
      var allOpt = document.createElement('option');
      allOpt.value = ''; allOpt.textContent = '全部平台';
      platformSel.appendChild(allOpt);
      Object.keys(seen).sort().forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p; opt.textContent = p;
        platformSel.appendChild(opt);
      });
      if (prev && seen[prev]) platformSel.value = prev;
    }
  }

  function toggleNoteStar(note) {
    if (!note || !note.id) return Promise.resolve();
    var next = !note.starred;
    var db = window.ChatSavorHistoryDB;
    var promise = (db && typeof db.update === 'function')
      ? Promise.resolve(db.update(note.id, { starred: next }))
      : new Promise(function (resolve) {
          var nextNotes = kbState.notes.map(function (n) { return n.id === note.id ? Object.assign({}, n, { starred: next }) : n; });
          kbState.notes = nextNotes;
          try {
            if (chrome && chrome.storage && chrome.storage.local && chrome.storage.local.set) {
              chrome.storage.local.set({ history: JSON.stringify(nextNotes) }, resolve);
              return;
            }
          } catch (ignored) {}
          resolve();
        });
    return promise.then(function () {
      note.starred = next;
      updateKbBadges();
      renderKbNotes();
      if (kbState.detailId === note.id && $('sp-kb-detail-star')) {
        $('sp-kb-detail-star').textContent = next ? '★' : '☆';
      }
      showToast(next ? '★ 已标为星标' : '已取消星标');
    });
  }

  function addKbEntryToBasket(entry) {
    var basket = activeBasket();
    if (!basket || !store) { showToast('当前知识篮不可用', 'error'); return; }
    store.addItem(entry, basket.id).then(function (res) {
      if (res && res.state) uiState.storeState = res.state;
      if (res && res.ok) {
        showToast(res.duplicate ? '该条目已在当前知识篮中' : ('✓ 已加入知识篮（共 ' + (res.totalInBasket || 0) + ' 条）'));
        renderBasketSelector(uiState.storeState, activeBasket());
      } else {
        showToast('入篮失败：' + ((res && res.error) || '未知错误'), 'error');
      }
    });
  }

  function openKbDetail(note) {
    if (!note) return;
    kbState.detailId = note.id;
    if ($('sp-kb-notes-view')) $('sp-kb-notes-view').hidden = true;
    if ($('sp-kb-highlights-view')) $('sp-kb-highlights-view').hidden = true;
    if ($('sp-kb-detail-view')) $('sp-kb-detail-view').hidden = false;
    if ($('sp-kb-detail-title')) $('sp-kb-detail-title').textContent = note.title || '未命名笔记';
    if ($('sp-kb-detail-meta')) {
      $('sp-kb-detail-meta').textContent = (note.platform || 'AI') + (note.createdAt ? (' · ' + formatKbTime(note.createdAt)) : '');
    }
    if ($('sp-kb-detail-body')) {
      $('sp-kb-detail-body').innerHTML = renderMarkdownHtml(note.markdown || '');
    }
    var starBtn = $('sp-kb-detail-star');
    if (starBtn) {
      starBtn.textContent = note.starred ? '★' : '☆';
      starBtn.onclick = function () { toggleNoteStar(note); };
    }
    var copyBtn = $('sp-kb-detail-copy');
    if (copyBtn) {
      copyBtn.onclick = function () {
        copyLocalText(String(note.markdown || '')).then(function () { showToast('✓ 已复制笔记 Markdown'); })
          .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
      };
    }
    var basketBtn = $('sp-kb-detail-basket');
    if (basketBtn) {
      basketBtn.onclick = function () {
        addKbEntryToBasket({
          platform: note.platform || 'AI',
          title: note.title || '未命名笔记',
          sourceUrl: note.sourceUrl || '',
          markdown: String(note.markdown || ''),
          question: note.question || '',
          captureType: 'reply',
        });
      };
    }
    var link = $('sp-kb-detail-link');
    if (link) {
      if (note.sourceUrl && /^https?:\/\//i.test(note.sourceUrl)) {
        link.href = note.sourceUrl;
        link.hidden = false;
      } else {
        link.hidden = true;
      }
    }
  }

  function closeKbDetail() {
    kbState.detailId = '';
    if ($('sp-kb-detail-view')) $('sp-kb-detail-view').hidden = true;
    switchKbSubView(kbState.subView);
  }

  function renderKbNotes() {
    var list = $('sp-kb-notes-list');
    if (!list) return;
    var q = ($('sp-kb-search') && $('sp-kb-search').value || '').trim().toLowerCase();
    var platform = ($('sp-kb-platform') && $('sp-kb-platform').value) || '';
    var starredOnly = !!($('sp-kb-starred') && $('sp-kb-starred').checked);
    var sorted = kbState.notes.slice().sort(function (a, b) {
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    var filtered = sorted.filter(function (n) {
      if (!n) return false;
      if (platform && n.platform !== platform) return false;
      if (starredOnly && !n.starred) return false;
      if (q) {
        var tags = Array.isArray(n.tags) ? n.tags.join(' ') : String(n.tags || '');
        var hay = [n.title, n.platform, n.markdown, tags].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    list.textContent = '';
    if (!filtered.length) {
      var empty = document.createElement('div');
      empty.className = 'sp-kb-empty';
      empty.textContent = kbState.notes.length ? '没有匹配筛选条件的笔记。' : '暂无离线导出笔记，导出或保存到本地库后会自动出现在这里。';
      list.appendChild(empty);
      return;
    }
    filtered.forEach(function (note) {
      var card = document.createElement('article');
      card.className = 'sp-kb-card';
      var head = document.createElement('div');
      head.className = 'sp-kb-card-head';
      var badge = document.createElement('span');
      badge.className = 'sp-kb-badge';
      badge.textContent = note.platform || 'AI';
      var title = document.createElement('span');
      title.className = 'sp-kb-card-title';
      title.textContent = note.title || '未命名笔记';
      var star = document.createElement('button');
      star.type = 'button';
      star.className = 'sp-kb-star';
      star.textContent = note.starred ? '★' : '☆';
      star.title = note.starred ? '取消星标' : '标为星标';
      star.addEventListener('click', function () { toggleNoteStar(note); });
      head.appendChild(badge); head.appendChild(title); head.appendChild(star);
      card.appendChild(head);

      var excerpt = document.createElement('div');
      excerpt.className = 'sp-kb-excerpt';
      excerpt.textContent = String(note.markdown || '').replace(/\s+/g, ' ').trim().slice(0, 180);
      card.appendChild(excerpt);

      var meta = document.createElement('div');
      meta.className = 'sp-kb-meta';
      meta.textContent = formatKbTime(note.updatedAt || note.createdAt);
      card.appendChild(meta);

      var actions = document.createElement('div');
      actions.className = 'sp-kb-actions';
      var detailBtn = document.createElement('button');
      detailBtn.type = 'button'; detailBtn.className = 'sp-mini-btn sp-kb-open-detail'; detailBtn.textContent = '详情';
      detailBtn.addEventListener('click', function () { openKbDetail(note); });
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button'; copyBtn.className = 'sp-mini-btn'; copyBtn.textContent = '复制 MD';
      copyBtn.addEventListener('click', function () {
        copyLocalText(String(note.markdown || '')).then(function () { showToast('✓ 已复制笔记 Markdown'); })
          .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
      });
      var addBtn = document.createElement('button');
      addBtn.type = 'button'; addBtn.className = 'sp-mini-btn sp-kb-add-basket'; addBtn.textContent = '🧺 入篮';
      addBtn.addEventListener('click', function () {
        addKbEntryToBasket({
          platform: note.platform || 'AI',
          title: note.title || '未命名笔记',
          sourceUrl: note.sourceUrl || '',
          markdown: String(note.markdown || ''),
          question: note.question || '',
          captureType: 'reply',
        });
      });
      actions.appendChild(detailBtn); actions.appendChild(copyBtn); actions.appendChild(addBtn);
      if (note.sourceUrl && /^https?:\/\//i.test(note.sourceUrl)) {
        var link = document.createElement('a');
        link.className = 'sp-mini-btn sp-review-link';
        link.href = note.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.textContent = '原对话';
        actions.appendChild(link);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function appendHighlightedText(container, text, query) {
    var raw = String(text == null ? '' : text);
    var q = String(query || '').trim();
    if (!q) {
      container.textContent = raw;
      return;
    }
    var lowerRaw = raw.toLowerCase();
    var lowerQ = q.toLowerCase();
    var cursor = 0;
    var idx = lowerRaw.indexOf(lowerQ, cursor);
    container.textContent = '';
    while (idx !== -1) {
      if (idx > cursor) container.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      var mark = document.createElement('mark');
      mark.className = 'sp-search-hit';
      mark.textContent = raw.slice(idx, idx + q.length);
      container.appendChild(mark);
      cursor = idx + q.length;
      idx = lowerRaw.indexOf(lowerQ, cursor);
    }
    if (cursor < raw.length) container.appendChild(document.createTextNode(raw.slice(cursor)));
  }

  var spHlMod = (typeof window !== 'undefined' && window.ChatSavorSidePanelHighlights) || null;

  function buildHighlightsDigestMarkdown(items) {
    if (spHlMod) return spHlMod.buildHighlightsDigestMarkdown(items);
    return (items || []).map(function (h, i) {
      var head = '### ' + (i + 1) + '. ' + (h.title || h.platform || '划词高亮');
      var quote = '> ' + String(h.quote || '').split(/\r?\n/).join('\n> ');
      var note = String(h.note || '').trim();
      return head + '\n\n' + quote + (note ? ('\n\n**批注**：' + note) : '');
    }).join('\n\n---\n\n');
  }

  function renderKbHighlightChips(baseItems) {
    var host = $('sp-kb-hl-chips');
    if (!host) return;
    var stat = spHlMod ? spHlMod.computePlatformCounts(baseItems) : (function () {
      var counts = {}; var order = [];
      (baseItems || []).forEach(function (h) {
        var p = String((h && h.platform) || '其他').trim() || '其他';
        if (!counts[p]) { counts[p] = 0; order.push(p); }
        counts[p] += 1;
      });
      order.sort(function (a, b) { return counts[b] - counts[a] || a.localeCompare(b); });
      return { counts: counts, order: order };
    })();
    var counts = stat.counts;
    var order = stat.order;
    if (kbState.hlPlatform && !counts[kbState.hlPlatform]) kbState.hlPlatform = '';
    host.textContent = '';
    if (!baseItems.length) return;
    function makeChip(label, value) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-kb-chip' + ((kbState.hlPlatform || '') === value ? ' is-active' : '');
      btn.textContent = label;
      btn.setAttribute('data-platform', value);
      btn.addEventListener('click', function () {
        kbState.hlPlatform = (kbState.hlPlatform === value && value) ? '' : value;
        renderKbHighlights();
      });
      host.appendChild(btn);
    }
    makeChip('全部 (' + baseItems.length + ')', '');
    order.forEach(function (p) { makeChip(p + ' (' + counts[p] + ')', p); });
  }

  function downloadHighlightMarkdown(items) {
    if (spHlMod) return spHlMod.downloadHighlightMarkdown(items);
    var md = buildHighlightsDigestMarkdown(items);
    var filename = 'chatsavor-highlights-' + new Date().toISOString().slice(0, 10) + '.md';
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 500);
    return filename;
  }

  function renderKbHighlights() {
    var list = $('sp-kb-hl-list');
    if (!list) return;
    var q = ($('sp-kb-hl-search') && $('sp-kb-hl-search').value || '').trim().toLowerCase();
    var color = ($('sp-kb-hl-color') && $('sp-kb-hl-color').value) || '';
    var onlyNotes = !!($('sp-kb-hl-only-notes') && $('sp-kb-hl-only-notes').checked);
    var sorted = kbState.highlights.slice().sort(function (a, b) {
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    var valid = sorted.filter(function (h) { return h && h.quote; });
    renderKbHighlightChips(valid);
    var filtered = spHlMod
      ? spHlMod.filterHighlights(valid, { platform: kbState.hlPlatform || '', color: color, onlyNotes: onlyNotes, query: q })
      : valid.filter(function (h) {
        if (kbState.hlPlatform) {
          var hp = String(h.platform || '其他').trim() || '其他';
          if (hp !== kbState.hlPlatform) return false;
        }
        if (color && h.color !== color) return false;
        if (onlyNotes && !String(h.note || '').trim()) return false;
        if (q) {
          var hay = [h.quote, h.note, h.title, h.platform].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
    var selectedMap = kbState.hlSelected || (kbState.hlSelected = {});
    function activeBatchItems() {
      var picked = filtered.filter(function (h) { return h && h.id && selectedMap[h.id]; });
      return picked.length ? picked : filtered;
    }
    list.textContent = '';
    if (!filtered.length) {
      var empty = document.createElement('div');
      empty.className = 'sp-kb-empty';
      empty.textContent = kbState.highlights.length
        ? '没有匹配筛选条件的高亮或批注。'
        : '暂无保存的高亮与批注。若是旧版本保存的高亮，可保持对应 AI 对话页打开并点击上方「迁移」。';
      list.appendChild(empty);
      return;
    }
    var pickedCountInit = filtered.filter(function (h) { return h && h.id && selectedMap[h.id]; }).length;
    var targetLabelCount = pickedCountInit || filtered.length;
    var batchBar = document.createElement('div');
    batchBar.className = 'sp-kb-batch-bar';
    var batchDigestBtn = document.createElement('button');
    batchDigestBtn.type = 'button';
    batchDigestBtn.className = 'sp-mini-btn sp-kb-hl-batch-digest';
    batchDigestBtn.textContent = (pickedCountInit ? '复制已选 (' : '复制摘要 (') + targetLabelCount + ')';
    batchDigestBtn.addEventListener('click', function () {
      var targets = activeBatchItems();
      var md = buildHighlightsDigestMarkdown(targets);
      copyLocalText(md).then(function () { showToast('✓ 已复制 ' + targets.length + ' 条高亮摘要'); })
        .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
    });
    var batchPromptBtn = document.createElement('button');
    batchPromptBtn.type = 'button';
    batchPromptBtn.className = 'sp-mini-btn sp-kb-hl-batch-prompt';
    batchPromptBtn.textContent = '生成深挖 Prompt';
    batchPromptBtn.addEventListener('click', function () {
      var targets = activeBatchItems();
      var prompt = spHlMod
        ? spHlMod.buildDeepDivePrompt(targets)
        : ('请基于以下 ' + targets.length + ' 条我标记的高亮与批注，提炼核心共识、潜在冲突点，并给出 3 个值得继续验证的追问：\n\n' + buildHighlightsDigestMarkdown(targets));
      copyLocalText(prompt).then(function () { showToast('✓ 已复制深挖 Prompt'); })
        .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
    });
    var batchBasketBtn = document.createElement('button');
    batchBasketBtn.type = 'button';
    batchBasketBtn.className = 'sp-mini-btn sp-kb-hl-batch-basket';
    batchBasketBtn.textContent = pickedCountInit ? ('已选入篮 (' + pickedCountInit + ')') : '全部入篮';
    batchBasketBtn.addEventListener('click', function () {
      var bStore = window.ChatSavorBasketStore;
      if (!bStore || typeof bStore.addItem !== 'function') {
        showToast('知识篮模块未就绪', 'error');
        return;
      }
      var targets = activeBatchItems();
      var added = 0;
      var dup = 0;
      var chain = Promise.resolve();
      targets.forEach(function (h) {
        chain = chain.then(function () {
          var noteText = String(h.note || '').trim();
          return bStore.addItem({
            platform: h.platform || 'Highlight',
            title: h.title || '划词高亮',
            sourceUrl: h.sourceUrl || '',
            markdown: String(h.quote || '') + (noteText ? ('\n\n**批注**：' + noteText) : ''),
            question: '高亮复用',
            captureType: 'highlight',
          }).then(function (res) {
            if (res && res.duplicate) dup += 1;
            else if (res && res.ok) added += 1;
          }).catch(function () {});
        });
      });
      chain.then(function () {
        showToast('✓ 已入篮 ' + added + ' 条' + (dup ? ('（跳过重复 ' + dup + ' 条）') : ''));
        if (typeof refreshBasket === 'function') refreshBasket();
      });
    });
    var batchExportBtn = document.createElement('button');
    batchExportBtn.type = 'button';
    batchExportBtn.className = 'sp-mini-btn sp-kb-hl-batch-export';
    batchExportBtn.textContent = '导出 .md';
    batchExportBtn.addEventListener('click', function () {
      var targets = activeBatchItems();
      var fn = downloadHighlightMarkdown(targets);
      showToast('✓ 已导出 ' + fn);
    });
    batchBar.appendChild(batchDigestBtn);
    batchBar.appendChild(batchPromptBtn);
    batchBar.appendChild(batchBasketBtn);
    batchBar.appendChild(batchExportBtn);
    if (pickedCountInit > 0) {
      var clearSelBtn = document.createElement('button');
      clearSelBtn.type = 'button';
      clearSelBtn.className = 'sp-mini-btn sp-kb-hl-clear-selection';
      clearSelBtn.textContent = '取消勾选';
      clearSelBtn.addEventListener('click', function () {
        kbState.hlSelected = {};
        renderKbHighlights();
      });
      batchBar.appendChild(clearSelBtn);
    }
    if (q || color || onlyNotes || kbState.hlPlatform) {
      var resetFilterBtn = document.createElement('button');
      resetFilterBtn.type = 'button';
      resetFilterBtn.className = 'sp-mini-btn sp-kb-hl-reset-filter';
      resetFilterBtn.textContent = '清空筛选';
      resetFilterBtn.addEventListener('click', function () {
        kbState.hlPlatform = '';
        if ($('sp-kb-hl-search')) $('sp-kb-hl-search').value = '';
        if ($('sp-kb-hl-color')) $('sp-kb-hl-color').value = '';
        if ($('sp-kb-hl-only-notes')) $('sp-kb-hl-only-notes').checked = false;
        renderKbHighlights();
      });
      batchBar.appendChild(resetFilterBtn);
    }

    var handoffApi = window.ChatSavorHandoff;
    if (handoffApi && typeof handoffApi.listTargets === 'function' && typeof handoffApi.startHandoff === 'function') {
      var targetSel = document.createElement('select');
      targetSel.className = 'sp-select sp-kb-hl-handoff-target';
      targetSel.setAttribute('aria-label', '接力目标平台');
      handoffApi.listTargets().forEach(function (t) {
        var opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.label;
        targetSel.appendChild(opt);
      });
      var capBadge = document.createElement('span');
      capBadge.className = 'sp-kb-hl-handoff-badge';
      capBadge.style.cssText = 'font-size:11px;color:var(--cs-muted);white-space:nowrap;';
      function updateCapBadge() {
        if (typeof handoffApi.getFileUploadSupport !== 'function') { capBadge.textContent = ''; return; }
        var sup = handoffApi.getFileUploadSupport(targetSel.value);
        capBadge.textContent = sup.label || '';
        capBadge.setAttribute('data-level', sup.level || 'fallback');
      }
      targetSel.addEventListener('change', updateCapBadge);
      updateCapBadge();
      var handoffBtn = document.createElement('button');
      handoffBtn.type = 'button';
      handoffBtn.className = 'sp-mini-btn sp-kb-hl-batch-handoff';
      handoffBtn.textContent = '接力深挖 →';
      handoffBtn.addEventListener('click', function () {
        var targets = activeBatchItems();
        var md = buildHighlightsDigestMarkdown(targets);
        var filename = typeof handoffApi.buildFilename === 'function'
          ? handoffApi.buildFilename('highlights-digest', 'ChatSavor')
          : 'highlights-digest.md';
        handoffApi.startHandoff(targetSel.value, md, {
          sourcePlatform: 'ChatSavor KB',
          title: '高亮摘要（' + targets.length + ' 条）',
          turnCount: targets.length,
          mode: 'file',
          filename: filename,
        }).then(function (res) {
          if (res && res.ok) {
            showToast('✓ 正在打开目标平台并上传 ' + filename);
          } else {
            copyLocalText(md).then(function () {
              showToast('接力失败，已复制到剪贴板', 'error');
            }).catch(function () {});
          }
        });
      });
      var handoffRow = document.createElement('div');
      handoffRow.className = 'sp-kb-batch-handoff-row';
      handoffRow.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;width:100%;margin-top:4px;';
      handoffRow.appendChild(targetSel);
      handoffRow.appendChild(capBadge);
      handoffRow.appendChild(handoffBtn);
      batchBar.appendChild(handoffRow);
    }
    list.appendChild(batchBar);
    var hlStore = window.ChatSavorHighlightStore;
    filtered.forEach(function (h) {
      var card = document.createElement('article');
      card.className = 'sp-kb-card';
      var head = document.createElement('div');
      head.className = 'sp-kb-card-head';
      if (h.id) {
        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.className = 'sp-kb-hl-check';
        chk.checked = !!selectedMap[h.id];
        chk.setAttribute('aria-label', '选择高亮');
        chk.addEventListener('change', function () {
          if (chk.checked) selectedMap[h.id] = true;
          else delete selectedMap[h.id];
          renderKbHighlights();
        });
        head.appendChild(chk);
      }
      var dot = document.createElement('span');
      dot.className = 'sp-kb-hl-dot';
      dot.setAttribute('data-color', h.color || 'yellow');
      var badge = document.createElement('span');
      badge.className = 'sp-kb-badge';
      badge.textContent = h.platform || 'Highlight';
      var title = document.createElement('span');
      title.className = 'sp-kb-card-title';
      title.textContent = h.title || '划词高亮';
      head.appendChild(dot); head.appendChild(badge); head.appendChild(title);
      card.appendChild(head);

      var quote = document.createElement('div');
      quote.className = 'sp-kb-excerpt';
      appendHighlightedText(quote, h.quote, q);
      card.appendChild(quote);

      var noteText = String(h.note || '').trim();
      if (noteText) {
        var noteEl = document.createElement('div');
        noteEl.className = 'sp-kb-hl-note';
        noteEl.appendChild(document.createTextNode('✎ 批注：'));
        var noteSpan = document.createElement('span');
        appendHighlightedText(noteSpan, noteText, q);
        noteEl.appendChild(noteSpan);
        card.appendChild(noteEl);
      }

      var actions = document.createElement('div');
      actions.className = 'sp-kb-actions';
      var editBtn = document.createElement('button');
      editBtn.type = 'button'; editBtn.className = 'sp-mini-btn sp-kb-hl-edit';
      editBtn.textContent = noteText ? '编辑批注' : '添加批注';
      editBtn.addEventListener('click', function () {
        var exist = card.querySelector('.sp-kb-note-editor');
        if (exist) { exist.remove(); return; }
        var wrap = document.createElement('div');
        wrap.className = 'sp-kb-note-editor';
        var ta = document.createElement('textarea');
        ta.value = h.note || '';
        ta.placeholder = '输入批注内容…';
        var btns = document.createElement('div');
        btns.className = 'sp-kb-actions';
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button'; saveBtn.className = 'sp-mini-btn'; saveBtn.textContent = '保存';
        var cancelBtn = document.createElement('button');
        cancelBtn.type = 'button'; cancelBtn.className = 'sp-mini-btn'; cancelBtn.textContent = '取消';
        saveBtn.addEventListener('click', function () {
          var nextNote = String(ta.value || '').trim();
          if (hlStore && typeof hlStore.update === 'function') {
            Promise.resolve(hlStore.update(h.id, { note: nextNote })).then(function () {
              wrap.remove();
              showToast('✓ 已保存批注');
              refreshKbAll();
            });
          }
        });
        cancelBtn.addEventListener('click', function () { wrap.remove(); });
        btns.appendChild(saveBtn); btns.appendChild(cancelBtn);
        wrap.appendChild(ta); wrap.appendChild(btns);
        card.insertBefore(wrap, actions);
        try { ta.focus(); } catch (ignored) {}
      });
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button'; copyBtn.className = 'sp-mini-btn'; copyBtn.textContent = '复制';
      copyBtn.addEventListener('click', function () {
        var txt = '> ' + String(h.quote || '').split(/\r?\n/).join('\n> ') + (noteText ? ('\n\n**批注**：' + noteText) : '');
        copyLocalText(txt).then(function () { showToast('✓ 已复制高亮与批注'); })
          .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
      });
      var calloutBtn = document.createElement('button');
      calloutBtn.type = 'button'; calloutBtn.className = 'sp-mini-btn sp-kb-hl-callout'; calloutBtn.textContent = '引用卡';
      calloutBtn.title = '复制 Obsidian [!quote] Callout 引用卡片';
      calloutBtn.addEventListener('click', function () {
        var out = spHlMod && typeof spHlMod.formatHighlightCallout === 'function'
          ? spHlMod.formatHighlightCallout(h)
          : ('> [!quote] ' + (h.title || h.platform || '划词高亮') + '\n> ' + String(h.quote || '').split(/\r?\n/).join('\n> '));
        copyLocalText(out).then(function () { showToast('✓ 已复制 Obsidian 引用卡片'); })
          .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
      });
      var addBtn = document.createElement('button');
      addBtn.type = 'button'; addBtn.className = 'sp-mini-btn sp-kb-hl-basket'; addBtn.textContent = '🧺 入篮';
      addBtn.addEventListener('click', function () {
        addKbEntryToBasket({
          platform: h.platform || 'Highlight',
          title: h.title || '划词高亮',
          sourceUrl: h.sourceUrl || '',
          markdown: String(h.quote || '') + (noteText ? ('\n\n**批注**：' + noteText) : ''),
          question: '高亮复用',
          captureType: 'highlight',
        });
      });
      var delBtn = document.createElement('button');
      delBtn.type = 'button'; delBtn.className = 'sp-mini-btn sp-danger-btn'; delBtn.textContent = '删除';
      delBtn.addEventListener('click', function () {
        if (hlStore && typeof hlStore.remove === 'function') {
          Promise.resolve(hlStore.remove(h.id)).then(function () {
            showToast('已删除高亮');
            refreshKbAll();
          });
        }
      });
      actions.appendChild(editBtn); actions.appendChild(copyBtn); actions.appendChild(calloutBtn); actions.appendChild(addBtn);
      if (h.sourceUrl && /^https?:\/\//i.test(h.sourceUrl)) {
        var link = document.createElement('a');
        link.className = 'sp-mini-btn sp-review-link';
        link.href = h.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.textContent = '原对话';
        link.addEventListener('click', function (ev) {
          if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.query === 'function') {
            ev.preventDefault();
            openOrFocusSourceUrl(h.sourceUrl);
          }
        });
        actions.appendChild(link);
      }
      actions.appendChild(delBtn);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function normalizeSourceUrl(raw) {
    try {
      var u = new URL(String(raw || ''));
      u.hash = '';
      return u.href;
    } catch (ignored) {
      return String(raw || '').split('#')[0];
    }
  }

  function openOrFocusSourceUrl(rawUrl) {
    var target = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(target)) return Promise.resolve(false);
    var normTarget = normalizeSourceUrl(target);
    if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.query === 'function') {
      return new Promise(function (resolve) {
        chrome.tabs.query({}, function (tabs) {
          var match = (tabs || []).find(function (t) {
            return t && t.url && normalizeSourceUrl(t.url) === normTarget;
          });
          if (match && typeof match.id === 'number' && typeof chrome.tabs.update === 'function') {
            chrome.tabs.update(match.id, { active: true });
            if (typeof match.windowId === 'number' && chrome.windows && typeof chrome.windows.update === 'function') {
              chrome.windows.update(match.windowId, { focused: true });
            }
            resolve(true);
            return;
          }
          if (typeof chrome.tabs.create === 'function') {
            chrome.tabs.create({ url: target });
            resolve(true);
            return;
          }
          resolve(false);
        });
      });
    }
    return Promise.resolve(false);
  }

  function refreshKbAll() {
    return Promise.all([loadKbNotesData(), loadKbHighlightsData()]).then(function (pair) {
      kbState.notes = Array.isArray(pair[0]) ? pair[0] : [];
      kbState.highlights = Array.isArray(pair[1]) ? pair[1] : [];
      updateKbBadges();
      if (!document.querySelector('#sp-kb-hl-list .sp-kb-note-editor')) renderKbHighlights();
      renderKbNotes();
      return kbState;
    });
  }

  function migrateLegacyHighlightsFromSidepanel() {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.tabs.query || !chrome.tabs.sendMessage) {
      showToast('当前环境无法扫描其他标签页', 'error');
      return Promise.resolve();
    }
    return new Promise(function (resolve) {
      chrome.tabs.query({}, function (tabs) {
        var targets = (tabs || []).filter(function (t) { return t && t.id && /^https?:\/\//i.test(t.url || ''); });
        var total = 0;
        var jobs = targets.map(function (tab) {
          return new Promise(function (done) {
            try {
              chrome.tabs.sendMessage(tab.id, { type: 'CHATSAVOR_COMMAND', command: 'MIGRATE_LEGACY_HIGHLIGHTS' }, function (res) {
                try { void (chrome.runtime && chrome.runtime.lastError); } catch (ignored) {}
                if (res && res.ok && res.migrated > 0) total += res.migrated;
                done();
              });
            } catch (ignored) { done(); }
          });
        });
        Promise.all(jobs).then(function () {
          refreshKbAll().then(function () {
            showToast(total > 0 ? ('已迁移 ' + total + ' 条旧版高亮') : '未发现新的旧版高亮');
            resolve({ migrated: total });
          });
        });
      });
    });
  }

  function renderKbUnifiedSearch() {
    var list = $('sp-kb-unified-list');
    var statsEl = $('sp-kb-unified-stats');
    var chipsHost = $('sp-kb-unified-chips');
    if (!list) return;
    var q = ($('sp-kb-unified-search') && $('sp-kb-unified-search').value || '').trim();
    var us = window.ChatSavorUnifiedSearch;
    if (!us || typeof us.searchAll !== 'function') {
      list.textContent = '统一检索模块未就绪。';
      return;
    }
    var basket = typeof activeBasket === 'function' ? activeBasket() : null;
    var out = us.searchAll(q, {
      history: kbState.notes || [],
      highlights: kbState.highlights || [],
      basketItems: (basket && Array.isArray(basket.items)) ? basket.items : []
    });
    var activeType = kbState.unifiedType || '';
    if ($('sp-kb-unified-clear')) $('sp-kb-unified-clear').hidden = !(q || activeType);
    var spUniMod = window.ChatSavorSidePanelUnified || null;
    if (chipsHost) {
      chipsHost.textContent = '';
      var chipSpecs = spUniMod
        ? spUniMod.buildChipSpecs(out)
        : [
          { label: '全部 (' + out.total + ')', value: '' },
          { label: '历史 (' + out.counts.history + ')', value: 'history' },
          { label: '高亮 (' + out.counts.highlight + ')', value: 'highlight' },
          { label: '知识篮 (' + out.counts.basket + ')', value: 'basket' }
        ];
      chipSpecs.forEach(function (spec) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sp-kb-chip' + (activeType === spec.value ? ' is-active' : '');
        chip.textContent = spec.label;
        chip.setAttribute('data-unified-type', spec.value);
        chip.addEventListener('click', function () {
          kbState.unifiedType = (activeType === spec.value && spec.value) ? '' : spec.value;
          renderKbUnifiedSearch();
        });
        chipsHost.appendChild(chip);
      });
    }
    var visible = spUniMod
      ? spUniMod.filterByType(out.items, activeType)
      : (activeType ? out.items.filter(function (x) { return x.type === activeType; }) : out.items);
    if (statsEl) {
      statsEl.textContent = spUniMod
        ? spUniMod.buildStatsText(out)
        : ('共命中 ' + out.total + ' 项（历史 ' + out.counts.history + ' · 高亮 ' + out.counts.highlight + ' · 知识篮 ' + out.counts.basket + '）');
    }
    list.textContent = '';
    if (!visible.length) {
      var empty = document.createElement('div');
      empty.className = 'sp-kb-empty';
      empty.textContent = q ? '没有匹配「' + q + '」的历史、高亮或知识篮条目。' : '输入关键词，一次同时检索历史笔记、划词高亮与知识篮。';
      list.appendChild(empty);
      return;
    }
    var typeLabel = { history: '历史', highlight: '高亮', basket: '知识篮' };
    var firstTerm = q.split(/\s+/)[0] || '';
    visible.forEach(function (hit) {
      var card = document.createElement('article');
      card.className = 'sp-kb-card sp-kb-unified-item';
      var head = document.createElement('div');
      head.className = 'sp-kb-card-head';
      var badge = document.createElement('span');
      badge.className = 'sp-kb-badge';
      badge.textContent = typeLabel[hit.type] || hit.type;
      var title = document.createElement('span');
      title.className = 'sp-kb-card-title';
      if (firstTerm && typeof appendHighlightedText === 'function') appendHighlightedText(title, hit.title || '未命名', firstTerm);
      else title.textContent = hit.title || '未命名';
      head.appendChild(badge); head.appendChild(title);
      card.appendChild(head);
      if (hit.snippet) {
        var excerpt = document.createElement('div');
        excerpt.className = 'sp-kb-excerpt';
        if (firstTerm && typeof appendHighlightedText === 'function') appendHighlightedText(excerpt, hit.snippet, firstTerm);
        else excerpt.textContent = hit.snippet;
        card.appendChild(excerpt);
      }
      var actions = document.createElement('div');
      actions.className = 'sp-kb-actions';
      if (hit.type === 'highlight') {
        var calloutBtn = document.createElement('button');
        calloutBtn.type = 'button'; calloutBtn.className = 'sp-mini-btn sp-kb-hl-callout'; calloutBtn.textContent = '引用卡';
        calloutBtn.addEventListener('click', function () {
          var raw = hit.raw || {};
          var outCallout = spHlMod && typeof spHlMod.formatHighlightCallout === 'function'
            ? spHlMod.formatHighlightCallout(raw)
            : ('> [!quote] ' + (hit.title || '划词高亮') + '\n> ' + String(raw.quote || '').split(/\r?\n/).join('\n> '));
          copyLocalText(outCallout).then(function () { showToast('✓ 已复制 Obsidian 引用卡片'); })
            .catch(function (err) { showToast('复制失败：' + String(err && err.message || err), 'error'); });
        });
        actions.appendChild(calloutBtn);
      }
      if (hit.type !== 'basket') {
        var addBtn = document.createElement('button');
        addBtn.type = 'button'; addBtn.className = 'sp-mini-btn'; addBtn.textContent = '🧺 入篮';
        addBtn.addEventListener('click', function () {
          var raw = hit.raw || {};
          addKbEntryToBasket({
            platform: hit.platform || 'KB',
            title: hit.title || '知识条目',
            sourceUrl: hit.sourceUrl || '',
            markdown: hit.type === 'highlight' ? String(raw.quote || '') : String(raw.markdown || ''),
            question: hit.type === 'highlight' ? '高亮复用' : '知识库引用',
            captureType: hit.type === 'highlight' ? 'highlight' : 'note'
          });
        });
        actions.appendChild(addBtn);
      }
      if (hit.sourceUrl && /^https?:\/\//i.test(hit.sourceUrl)) {
        var link = document.createElement('a');
        link.className = 'sp-mini-btn sp-review-link';
        link.href = hit.sourceUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.textContent = '原对话';
        actions.appendChild(link);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function switchKbSubView(sub) {
    kbState.subView = (sub === 'highlights' || sub === 'unified') ? sub : 'notes';
    kbState.detailId = '';
    document.querySelectorAll('.sp-kb-subtab').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.spKbTab === kbState.subView);
    });
    if ($('sp-kb-detail-view')) $('sp-kb-detail-view').hidden = true;
    if ($('sp-kb-notes-view')) $('sp-kb-notes-view').hidden = kbState.subView !== 'notes';
    if ($('sp-kb-highlights-view')) $('sp-kb-highlights-view').hidden = kbState.subView !== 'highlights';
    if ($('sp-kb-unified-view')) $('sp-kb-unified-view').hidden = kbState.subView !== 'unified';
    if (kbState.subView === 'unified') renderKbUnifiedSearch();
  }

  function switchTopView(view) {
    kbState.topView = view === 'kb' ? 'kb' : 'basket';
    var app = $('sp-app');
    if (app) app.setAttribute('data-sp-view', kbState.topView);
    document.querySelectorAll('.sp-top-tab').forEach(function (btn) {
      var active = btn.dataset.spView === kbState.topView;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    var kbPane = $('sp-kb-pane');
    if (kbPane) kbPane.hidden = kbState.topView !== 'kb';
    if (kbState.topView === 'kb') {
      switchKbSubView(kbState.subView);
      refreshKbAll();
    }
  }

  function applyInitialSidepanelView() {
    try {
      var params = typeof location !== 'undefined' ? new URLSearchParams(location.search || '') : null;
      if (params && params.get('view') === 'kb') {
        switchTopView('kb');
        return;
      }
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.session && chrome.storage.session.get) {
        chrome.storage.session.get('cs_sidepanel_view', function (res) {
          var v = res && res.cs_sidepanel_view;
          if (v === 'kb' || v === 'basket') {
            switchTopView(v);
            try { chrome.storage.session.remove('cs_sidepanel_view'); } catch (ignored) {}
          }
        });
      }
    } catch (ignored) {}
  }

  window.ChatSavorSidePanel = {
    init: init,
    render: render,
    buildCurrentReport: buildCurrentReport,
    handleExport: handleExport,
    runCapture: runCapture,
    refreshDailyReview: refreshDailyReview,
    switchTopView: switchTopView,
    switchKbSubView: switchKbSubView,
    refreshKbAll: refreshKbAll,
    getState: function () { return uiState; },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
