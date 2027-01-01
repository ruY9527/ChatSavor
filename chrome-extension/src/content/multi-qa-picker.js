// An isolated, disposable Multi-QA workbench. Extraction only runs after close().
(function () {
  'use strict';

  if (window.ChatSavorMultiQAPicker) window.ChatSavorMultiQAPicker.close();
  var active = null;
  var css = [
    ':host{all:initial;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC",sans-serif;font-size:13px;color:#334155}',
    '*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer}button:disabled{opacity:.45;cursor:default}',
    '.overlay{position:fixed;inset:0;background:rgba(15,23,42,.52);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px}',
    '.workbench{--bg:#fff;--surface:#f8fafc;--text:#334155;--muted:#64748b;--border:#e2e8f0;--accent:#4f46e5;--soft:#eef2ff;background:var(--bg);color:var(--text);width:900px;max-width:96vw;max-height:90vh;display:flex;flex-direction:column;border:1px solid var(--border);border-radius:16px;box-shadow:0 25px 65px -12px rgba(15,23,42,.32);overflow:hidden}',
    '.workbench.dark{color-scheme:dark;--bg:#1f2937;--surface:#111827;--text:#e5e7eb;--muted:#94a3b8;--border:#475569;--accent:#a5b4fc;--soft:#312e81}',
    'header{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--border);flex-wrap:wrap}h2{font-size:15px;margin:0;font-weight:600}',
    '.mqa-count{font-size:12px;color:var(--accent);background:var(--soft);border-radius:999px;padding:4px 10px}.mqa-close{margin-left:auto}',
    'button,select{border:1px solid var(--border);border-radius:7px;padding:6px 10px;background:var(--bg);color:var(--text)}button:hover:enabled{border-color:var(--accent);color:var(--accent);background:var(--soft)}',
    'button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}',
    '.toolbar{display:flex;flex-direction:column;gap:10px;padding:14px 20px;background:var(--surface);border-bottom:1px solid var(--border)}.mqa-search{width:100%;border:1px solid var(--border);border-radius:8px;padding:9px 12px;background:var(--bg);color:var(--text)}',
    '.actions,.settings{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mqa-list{overflow:auto;overscroll-behavior:contain;padding:14px 20px;min-height:100px;flex:1}',
    '.mqa-item{display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;background:var(--bg)}.mqa-item.selected{border-color:var(--accent)}',
    '.mqa-item input{accent-color:var(--accent);width:17px;height:17px;margin:2px 0}.mqa-badge{color:var(--accent);font-size:11px;background:var(--soft);padding:3px 5px;border-radius:5px}',
    '.mqa-content{flex:1;min-width:0;cursor:pointer}.mqa-question{font-weight:600;margin:0 0 5px;overflow-wrap:anywhere}.missing{font-weight:400;font-style:italic;color:var(--muted)}.mqa-answer{font-size:12px;line-height:1.6;color:var(--muted);margin:0;overflow-wrap:anywhere}',
    '.mqa-meta{display:flex;gap:6px;margin-top:8px;font-size:11px;color:var(--muted)}.mqa-meta span{background:var(--surface);border-radius:4px;padding:2px 6px}.mqa-item-actions{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}',
    'footer{padding:14px 20px;border-top:1px solid var(--border);background:var(--surface);display:flex;flex-direction:column;gap:12px}.settings{gap:12px;font-size:12px}.settings label{display:inline-flex;align-items:center;gap:5px}.settings input{accent-color:var(--accent)}',
    '.export-actions{justify-content:flex-end}.mqa-preview{background:#4f46e5;color:#fff;border-color:#4f46e5}.mqa-preview:hover:enabled{background:#4338ca;color:#fff}.mqa-status{margin:0;color:var(--muted);font-size:12px}.mqa-status:empty{display:none}.empty{text-align:center;color:var(--muted);padding:24px}',
    '.chips{display:flex;gap:6px;flex-wrap:wrap}.chip{border:1px solid var(--border);border-radius:999px;padding:4px 10px;font-size:12px;background:var(--bg);color:var(--text)}.chip.active{background:var(--soft);border-color:var(--accent);color:var(--accent)}.chip-n{color:var(--muted);margin-left:4px}',
    '.mqa-vault{background:var(--bg)}',
    '@media(max-width:600px){.overlay{padding:8px}.workbench{max-height:95vh;max-width:100%}header,.toolbar,footer{padding:12px}.mqa-list{padding:10px}.mqa-item{gap:7px;flex-wrap:wrap}.mqa-item-actions{width:100%}.settings{gap:8px}.mqa-count{order:3;width:100%}.export-actions button{flex:1}}'
  ].join('\n');

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function button(text, className, action) {
    var node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function clearHighlight(state) {
    if (!state || !state.highlight) return;
    var record = state.highlight;
    clearTimeout(record.timer);
    ['outline', 'outline-offset'].forEach(function (property) {
      var saved = record.styles[property];
      if (saved.value) record.element.style.setProperty(property, saved.value, saved.priority);
      else record.element.style.removeProperty(property);
    });
    state.host.style.removeProperty('visibility');
    state.highlight = null;
  }

  function close() {
    if (!active) return;
    var state = active;
    active = null;
    clearHighlight(state);
    document.removeEventListener('keydown', state.keydown);
    state.host.remove();
    if (state.previousFocus && state.previousFocus.isConnected) state.previousFocus.focus({ preventScroll: true });
  }

  function locate(state, item) {
    clearHighlight(state);
    var target = item.replyEl;
    var record = { element: target, styles: {} };
    ['outline', 'outline-offset'].forEach(function (property) {
      record.styles[property] = { value: target.style.getPropertyValue(property), priority: target.style.getPropertyPriority(property) };
    });
    state.highlight = record;
    target.style.setProperty('outline', '3px solid #818cf8', 'important');
    target.style.setProperty('outline-offset', '4px', 'important');
    state.host.style.visibility = 'hidden';
    try { if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    finally { record.timer = setTimeout(function () { clearHighlight(state); }, 1200); }
  }

  var FILTERS = [['all', '全部'], ['selected', '已选'], ['thinking', '含思考'], ['math', '含公式'], ['code', '含代码']];

  function matchesFilter(item, filter) {
    if (!filter || filter === 'all') return true;
    if (filter === 'selected') return !!item.selected;
    if (filter === 'new') return !!item.isNew;
    if (filter === 'thinking') return !!(item.hasThinking || item._extracted && item._extracted.thinking);
    if (filter === 'math') return !!item.hasMath;
    if (filter === 'code') return !!item.hasCode;
    return true;
  }

  function visibleItems(state) {
    var term = state.search.trim().toLowerCase();
    return state.items.filter(function (item) {
      if (!matchesFilter(item, state.filter)) return false;
      return !term || (item.questionPreview + '\n' + item.answerPreview).toLowerCase().indexOf(term) !== -1;
    });
  }

  function filterCount(state, filter) {
    return state.items.filter(function (item) { return matchesFilter(item, filter); }).length;
  }

  function updateStats(state) {
    var count = state.items.filter(function (item) { return item.selected; }).length;
    state.count.textContent = '已选 ' + count + ' / 共 ' + state.items.length + ' 组问答';
    state.preview.textContent = '预览并导出 (已选 ' + count + ' 组)';
    state.preview.disabled = state.split.disabled = count === 0;
    if (state.vault) state.vault.disabled = count === 0;
    if (state.anki) state.anki.disabled = !visibleItems(state).some(function (item) { return item.selected; });
    if (state.code) {
      var codeCount = selectedCodeBlockCount(state);
      state.code.hidden = codeCount < 2;
      state.code.disabled = codeCount < 2;
      state.code.title = codeCount >= 2 ? '合并 ' + codeCount + ' 段代码，保留每文件最新版与演进补丁' : '选中条目共含至少 2 段代码块时可用';
    }
    if (!state.chips) return;
    Array.prototype.forEach.call(state.chips.querySelectorAll('.chip'), function (chip) {
      var key = chip.dataset.filter;
      chip.classList.toggle('active', key === state.filter);
      chip.setAttribute('aria-pressed', key === state.filter ? 'true' : 'false');
      var label = chip.querySelector('.chip-n');
      if (label) label.textContent = String(filterCount(state, key));
    });
  }

  // Shift-click selects the whole visible range, anchored on the last clicked card.
  function applyRangeSelection(state, item, anchorId) {
    var visible = visibleItems(state);
    var from = visible.findIndex(function (entry) { return entry.id === anchorId; });
    var to = visible.indexOf(item);
    if (from === -1 || to === -1) { state.lastClickedId = item.id; renderList(state); return; }
    var target = !item.selected;
    visible.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(function (entry) { entry.selected = target; });
    state.lastClickedId = item.id;
    renderList(state);
  }

  function renderList(state) {
    state.list.textContent = '';
    var visible = visibleItems(state);
    visible.forEach(function (item, visibleIndex) {
      var index = state.items.indexOf(item);
      var card = el('article', 'mqa-item' + (item.selected ? ' selected' : ''));
      card.dataset.id = item.id;
      var checkbox = el('input', 'mqa-check');
      checkbox.type = 'checkbox'; checkbox.checked = item.selected;
      checkbox.setAttribute('aria-label', '选择问答 ' + (index + 1));
      checkbox.addEventListener('click', function (event) {
        if (event && event.shiftKey && state.lastClickedId && state.lastClickedId !== item.id) {
          // Cancelling click keeps the toggle out of the DOM so only the range applies.
          event.preventDefault();
          applyRangeSelection(state, item, state.lastClickedId);
          return;
        }
        state.lastClickedId = item.id;
      });
      checkbox.addEventListener('change', function () {
        item.selected = checkbox.checked;
        card.classList.toggle('selected', item.selected);
        if (state.filter === 'selected') renderList(state);
        else updateStats(state);
      });
      card.appendChild(checkbox);
      card.appendChild(el('span', 'mqa-badge', 'Q' + (index + 1)));
      var content = el('div', 'mqa-content');
      content.addEventListener('click', function () {
        checkbox.checked = !checkbox.checked;
        checkbox.dispatchEvent(new Event('change'));
      });
      content.appendChild(el('p', 'mqa-question' + (item.hasQuestion ? '' : ' missing'), item.hasQuestion ? item.questionPreview.slice(0, 80) : '（无前置提问）'));
      content.appendChild(el('p', 'mqa-answer', item.answerPreview.slice(0, 110)));
      var meta = el('div', 'mqa-meta');
      meta.appendChild(el('span', '', (item.charCount >= 1000 ? (item.charCount / 1000).toFixed(1) + 'k' : item.charCount) + ' 字'));
      if (item.isNew) {
        var newBadge = el('span', 'mqa-new-badge', '新增');
        newBadge.style.cssText = 'background:#ecfdf5;color:#059669;font-weight:600';
        meta.appendChild(newBadge);
      }
      if (item.hasThinking || item._extracted && item._extracted.thinking) meta.appendChild(el('span', '', '含思考'));
      if (item.hasMath) meta.appendChild(el('span', '', '含公式'));
      if (item.hasCode) meta.appendChild(el('span', '', '含代码'));
      if (item.hasImage) meta.appendChild(el('span', '', '含图'));
      content.appendChild(meta); card.appendChild(content);
      var actions = el('div', 'mqa-item-actions');
      [-1, 1].forEach(function (offset) {
        var move = button(offset < 0 ? '↑' : '↓', offset < 0 ? 'mqa-up' : 'mqa-down', function () {
          var at = state.items.indexOf(item);
          var neighbor = visible[visibleIndex + offset];
          if (!neighbor) return;
          var other = state.items.indexOf(neighbor);
          state.items[at] = neighbor; state.items[other] = item;
          renderList(state);
        });
        move.disabled = visibleIndex + offset < 0 || visibleIndex + offset >= visible.length;
        move.setAttribute('aria-label', (offset < 0 ? '上移' : '下移') + '问答 ' + (index + 1));
        actions.appendChild(move);
      });
      actions.appendChild(button('定位', 'mqa-locate', function () { locate(state, item); }));
      card.appendChild(actions); state.list.appendChild(card);
    });
    if (!state.list.childNodes.length) state.list.appendChild(el('p', 'empty', '没有匹配的问答'));
    updateStats(state);
  }

  function exportSelected(state, mode) {
    var model = window.ChatSavorMultiQAModel;
    var selected = (mode === 'anki' ? visibleItems(state) : state.items).filter(function (item) { return item.selected; });
    if (!selected.length) return;
    var preserved = { items: state.items, prefs: Object.assign({}, state.prefs), search: state.search, filter: state.filter, lastClickedId: state.lastClickedId, scrollTop: state.list.scrollTop };
    // Remove Shadow DOM and restore every page highlight BEFORE touching converters.
    close();
    try {
      var extracted = selected.map(function (item) { return model.extractQAItem(state.adapter, item); });
      if (window.ChatSavorIncremental && typeof window.ChatSavorIncremental.saveCursor === 'function') {
        window.ChatSavorIncremental.saveCursor(location.href, state.items);
      }
      if (mode === 'zip' || mode === 'vault' || mode === 'anki' || mode === 'code') {
        var redactFn = window.ChatSavorCore && typeof window.ChatSavorCore.applyRedaction === 'function'
          ? window.ChatSavorCore.applyRedaction : null;
        if (redactFn) {
          extracted = extracted.map(function (item) {
            return Object.assign({}, item, {
              question: item.question ? redactFn(item.question).text : item.question,
              answer: item.answer ? redactFn(item.answer).text : item.answer,
              thinking: item.thinking ? redactFn(item.thinking).text : item.thinking,
            });
          });
        }
      }
      if (mode === 'anki') {
        exportAnki(state, extracted, preserved);
      } else if (mode === 'code') {
        exportCodeEvolution(state, extracted, preserved);
      } else if (mode === 'zip') {
        model.buildSplitZip(extracted, preserved.prefs);
        open(state.adapter, preserved);
      } else if (mode === 'vault') {
        writeToVault(state, extracted, preserved);
      } else {
        var markdown = model.composeMultiQAMarkdown(extracted, preserved.prefs);
        if (!markdown.trim()) throw new Error('选中的问答没有可导出的内容。');
        window.ChatSavorCore.showPreviewModal(markdown, {
          mode: 'multi-qa', turnsCount: selected.length,
          qaPairs: extracted.map(function(item) { return { question: item.questionMd || '', answer: item.answerMd || '', platform: state.adapter.platform || '' }; }),
          onBackToPicker: function () { open(state.adapter, preserved); }
        });
      }
    } catch (error) {
      open(state.adapter, preserved);
      active.status.textContent = '导出未完成：' + String(error && error.message || error);
    }
  }

  function triggerPickerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename;
    (document.body || document.documentElement).appendChild(anchor);
    anchor.click(); anchor.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function restorePickerStatus(state, preserved, text) {
    open(state.adapter, preserved);
    if (active) active.status.textContent = text;
  }

  function exportAnki(state, extracted, preserved) {
    var loader = window.ChatSavorLazyLoader;
    var ready = window.ChatSavorAnki
      ? Promise.resolve({ ok: true })
      : (loader && typeof loader.ensureLoaded === 'function'
        ? loader.ensureLoaded('anki')
        : Promise.resolve({ ok: false, error: 'LAZY_LOADER_UNAVAILABLE' }));
    Promise.resolve(ready).then(function (loaded) {
      if (!loaded.ok || !window.ChatSavorAnki) throw new Error('Anki 模块加载失败：' + (loaded.error || '请重新连接页面后重试'));
      var pairs = extracted.map(function (item) {
        return {
          question: item.questionMd || item.question || '',
          answer: item.answerMd || item.answer || '',
          platform: state.adapter.platform || 'AI',
          tags: ['multi-qa']
        };
      });
      var built = window.ChatSavorAnki.buildFromQaPairs(pairs, {
        mode: state.ankiMode && state.ankiMode.value || 'basic',
        basename: 'chatsavor-multi-qa',
        tags: ['chatsavor', 'multi-qa']
      });
      if (!built.count) throw new Error('当前勾选且可见的问答没有可导出的内容。');
      triggerPickerDownload(new Blob([built.tsv], { type: 'text/tab-separated-values;charset=utf-8' }), built.filename);
      restorePickerStatus(state, preserved, '✅ 已导出 ' + built.count + ' 张 Anki 闪卡（仅当前勾选且可见条目）。');
    }).catch(function (error) {
      restorePickerStatus(state, preserved, 'Anki 导出未完成：' + String(error && error.message || error));
    });
  }

  function exportCodeEvolution(state, extracted, preserved) {
    function run() {
      var dev = window.ChatSavorDevHub;
      var zip = window.ChatSavorZip;
      if (!dev || !zip) throw new Error('代码工程或 ZIP 模块尚未加载。');
      var merged = dev.mergeCodeEvolution(extracted.map(function (item) {
        return { role: 'assistant', markdown: item.answerMd || item.answer || '' };
      }));
      var codeCount = merged.files.reduce(function (sum, file) { return sum + file.revisions.length; }, 0);
      if (codeCount < 2) throw new Error('选中条目共需至少包含 2 段代码块。');
      var summary = [
        '# 目录树与变更摘要',
        '',
        '> 共 ' + extracted.length + ' 组问答 · ' + merged.files.length + ' 个文件 · ' + codeCount + ' 段代码',
        '',
        '```text', merged.tree, '```',
        '',
        '## 文件版本'
      ];
      var entries = [];
      merged.files.forEach(function (file) {
        summary.push('- `' + file.filename + '`：' + file.revisionCount + ' 个版本；最新版位于 `latest/' + file.filename + '`；统一补丁位于 `patches/' + file.filename + '.patch`。');
        entries.push({ name: 'latest/' + file.filename, data: file.latestCode });
        var patches = [];
        for (var i = 1; i < file.revisions.length; i++) {
          var diff = dev.unifiedDiff(file.revisions[i - 1].code, file.revisions[i].code, file.filename);
          if (diff) patches.push(diff);
        }
        entries.push({ name: 'patches/' + file.filename + '.patch', data: patches.join('\n\n') });
      });
      entries.unshift({ name: '00_目录树与变更摘要.md', data: summary.join('\n') + '\n' });
      var filename = 'chatsavor-latest-code-' + new Date().toISOString().slice(0, 10) + '.zip';
      triggerPickerDownload(zip.pack(entries, 'application/zip'), filename);
      restorePickerStatus(state, preserved, '✅ 已打包最新代码工程：' + merged.files.length + ' 个文件、' + codeCount + ' 段代码。');
    }
    try {
      if (!window.ChatSavorDevHub && window.ChatSavorLazyLoader && typeof window.ChatSavorLazyLoader.ensureLoaded === 'function') {
        window.ChatSavorLazyLoader.ensureLoaded('dev-hub').then(function (res) {
          if (!res || !res.ok || !window.ChatSavorDevHub) {
            restorePickerStatus(state, preserved, '代码工程模块加载失败：' + ((res && res.error) || '请刷新页面重试'));
            return;
          }
          try { run(); } catch (err) {
            restorePickerStatus(state, preserved, '代码工程导出未完成：' + String(err && err.message || err));
          }
        });
        return;
      }
      run();
    } catch (error) {
      restorePickerStatus(state, preserved, '代码工程导出未完成：' + String(error && error.message || error));
    }
  }

  function buildCodeEvolutionSummary(state) {
    var dev = window.ChatSavorDevHub;
    if (!dev || !state || !Array.isArray(state.items)) return null;
    var selected = state.items.filter(function (item) { return item.selected; });
    var blocks = [];
    selected.forEach(function (item) {
      var md = (item._extracted && item._extracted.answerMd) || item.answerPreview || '';
      dev.extractCodeBlocks(md).forEach(function (b) { blocks.push(b); });
    });
    if (!blocks.length) return null;
    var merged = typeof dev.mergeCodeEvolution === 'function' ? dev.mergeCodeEvolution(blocks) : { files: [], totalBlocks: blocks.length };
    return {
      blockCount: blocks.length,
      fileCount: (merged.files || []).length,
      files: (merged.files || []).map(function (f) {
        return { filename: f.filename || f.path || 'snippet', revisions: (f.revisions && f.revisions.length) || 1 };
      })
    };
  }

  function selectedCodeBlockCount(state) {
    var dev = window.ChatSavorDevHub;
    return state.items.filter(function (item) { return item.selected; }).reduce(function (sum, item) {
      if (item._extracted && dev) return sum + dev.extractCodeBlocks(item._extracted.answerMd || '').length;
      var preCount = item.replyEl && typeof item.replyEl.querySelectorAll === 'function'
        ? item.replyEl.querySelectorAll('pre').length : 0;
      if (preCount) return sum + preCount;
      var fences = (String(item.answerPreview || '').match(/^ {0,3}(?:```|~~~)/gm) || []).length;
      return sum + (fences >= 2 ? Math.floor(fences / 2) : (item.hasCode ? 1 : 0));
    }, 0);
  }

  // One permission round-trip for the whole bundle; writer.html opens only if needed.
  function writeToVault(state, extracted, preserved) {
    var model = window.ChatSavorMultiQAModel;
    var status = function (text) { if (active) active.status.textContent = text; };
    if (typeof model.buildSplitFilesAsync !== 'function') throw new Error('本地库批量写入模块缺失。');
    model.buildSplitFilesAsync(extracted, Object.assign({}, preserved.prefs, { bundleAssets: true })).then(function (result) {
      var files = result.files.map(function (file) {
        return typeof file.data === 'string'
          ? { relativePath: file.relativePath, data: file.data }
          : { relativePath: file.relativePath, base64: toBase64(file.data) };
      });
      var corePrefs = window.ChatSavorCore && typeof window.ChatSavorCore.getPrefs === 'function' ? window.ChatSavorCore.getPrefs() : {};
      var dir = String((corePrefs.vaultDir || '')).replace(/^\/+|\/+$/g, '');
      var vaultId = String(corePrefs.activeVaultProfile || '') || undefined;
      return new Promise(function (resolve, reject) {
        try {
          chrome.runtime.sendMessage({
            type: 'CHATSAVOR_WRITE_VAULT_BATCH', vaultId: vaultId, subDir: dir, filename: result.filename, files: files
          }, function (response) {
            if (chrome.runtime && chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message)); return; }
            if (!response || !response.ok) { reject(new Error(response && response.error || '写入失败')); return; }
            resolve(response);
          });
        } catch (error) { reject(error); }
      });
    }).then(function (response) {
      open(state.adapter, preserved);
      if (!active) return;
      active.status.textContent = response.mode === 'silent'
        ? '✅ 已写入本地库：' + (response.written || 0) + ' 个文件。'
        : '已在新标签页中打开授权页，授权后会写入 ' + (response.written || 0) + ' 个文件。';
    }).catch(function (error) {
      open(state.adapter, preserved);
      if (active) active.status.textContent = '写入本地库未完成：' + String(error && error.message || error);
    });
  }

  function toBase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function open(adapter, preservedState) {
    close();
    var model = window.ChatSavorMultiQAModel;
    var items = preservedState && preservedState.items || model.collectQAItems(adapter);
    if (!items.length) throw new Error('暂时没有识别到可选择的问答。');
    var state = {
      adapter: adapter, items: items.slice(), prefs: {}, controls: {},
      search: preservedState && preservedState.search || '',
      filter: preservedState && preservedState.filter || 'all',
      lastClickedId: preservedState && preservedState.lastClickedId || null,
      previousFocus: document.activeElement, dirty: false
    };
    active = state;
    if (!preservedState && window.ChatSavorIncremental && typeof window.ChatSavorIncremental.getCursor === 'function') {
      window.ChatSavorIncremental.getCursor(location.href, function (cursor) {
        if (active !== state) return;
        var res = window.ChatSavorIncremental.markNewItems(state.items, cursor);
        if (res.newCount > 0 && state.chips && !state.chips.querySelector('[data-filter="new"]')) {
          var newChip = button('仅新增', 'chip', function () { state.filter = 'new'; renderList(state); });
          newChip.dataset.filter = 'new';
          newChip.appendChild(el('span', 'chip-n', String(res.newCount)));
          state.chips.appendChild(newChip);
        }
        if (state.list) renderList(state);
      });
    }
    state.prefs = preservedState ? Object.assign({}, preservedState.prefs) : model.loadPrefs(function (prefs) {
      if (active !== state || state.dirty) return;
      state.prefs = prefs;
      Object.keys(state.controls).forEach(function (key) {
        var control = state.controls[key];
        if (control.type === 'checkbox') control.checked = prefs[key];
        else control.value = prefs[key];
      });
    });
    // The shared DOM traverser already prunes this UI marker, including its shadow
    // tree. Reuse that exclusion contract without modifying any shared scanner.
    state.host = el('div', 'ai-saver-multiqa-host ai-saver-launcher-host');
    state.host.style.cssText = 'position:fixed;inset:0;z-index:2147483642;pointer-events:auto;';
    var shadow = state.host.attachShadow({ mode: 'open' });
    shadow.appendChild(el('style', '', css));
    var overlay = el('div', 'overlay');
    var panel = el('section', 'workbench');
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'mqa-title');
    var theme = window.ChatSavorCore.getPrefs().theme;
    if (theme === 'dark' || theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) panel.classList.add('dark');
    var header = el('header');
    var title = el('h2', '', '多问答选择与导出'); title.id = 'mqa-title'; header.appendChild(title);
    state.count = el('span', 'mqa-count'); state.count.setAttribute('aria-live', 'polite'); header.appendChild(state.count);
    var closeBtn = button('✕', 'mqa-close', close); closeBtn.setAttribute('aria-label', '关闭'); header.appendChild(closeBtn); panel.appendChild(header);
    var toolbar = el('div', 'toolbar');
    var search = el('input', 'mqa-search'); search.type = 'search'; search.placeholder = '搜索提问或回答'; search.setAttribute('aria-label', '搜索提问或回答'); search.value = state.search;
    search.addEventListener('input', function () { state.search = search.value; renderList(state); }); toolbar.appendChild(search);
    state.chips = el('div', 'chips');
    state.chips.setAttribute('role', 'group');
    state.chips.setAttribute('aria-label', '按元信息筛选');
    FILTERS.forEach(function (pair) {
      var chip = button(pair[1], 'chip', function () {
        state.filter = pair[0];
        renderList(state);
      });
      chip.dataset.filter = pair[0];
      chip.setAttribute('aria-pressed', 'false');
      chip.appendChild(el('span', 'chip-n', '0'));
      state.chips.appendChild(chip);
    });
    toolbar.appendChild(state.chips);
    var actions = el('div', 'actions');
    [['全选', 'all'], ['清空', 'clear'], ['反选', 'invert'], ['最近 3 组', 'recent'], ['恢复原序', 'reset']].forEach(function (pair) {
      actions.appendChild(button(pair[0], 'mqa-' + pair[1], function () {
        if (pair[1] === 'reset') state.items.sort(function (a, b) { return a.originalIndex - b.originalIndex; });
        else if (pair[1] === 'recent') {
          var recent = state.items.slice().sort(function (a, b) { return b.originalIndex - a.originalIndex; }).slice(0, 3);
          state.items.forEach(function (item) { item.selected = recent.indexOf(item) !== -1; });
        } else visibleItems(state).forEach(function (item) { item.selected = pair[1] === 'invert' ? !item.selected : pair[1] === 'all'; });
        renderList(state);
      }));
    });
    toolbar.appendChild(actions); panel.appendChild(toolbar);
    state.list = el('div', 'mqa-list'); panel.appendChild(state.list);
    var footer = el('footer');
    var settings = el('div', 'settings');
    function setting(key, text, choices) {
      var label = el('label');
      var control = el(choices ? 'select' : 'input');
      control.dataset.pref = key;
      if (choices) {
        label.appendChild(el('span', '', text));
        choices.forEach(function (pair) { var option = el('option', '', pair[1]); option.value = pair[0]; control.appendChild(option); });
        control.value = state.prefs[key];
      } else { control.type = 'checkbox'; control.checked = state.prefs[key]; }
      label.appendChild(control);
      if (!choices) label.appendChild(el('span', '', text));
      control.addEventListener('change', function () {
        state.dirty = true;
        state.prefs[key] = choices ? control.value : control.checked;
        state.prefs = model.savePrefs(state.prefs);
      });
      state.controls[key] = control; settings.appendChild(label);
    }
    setting('includeQuestions', '包含提问');
    setting('qaStyle', '样式', [['callout', '问题卡片'], ['heading', '章节标题'], ['quote', '极简引用'], ['dialogue', '经典对话']]);
    setting('numbering', '题号'); setting('includeToc', '顶部目录');
    setting('cotMode', '思考过程', [['omit', '隐藏思考'], ['details', '折叠思考'], ['callout', 'Obsidian Callout']]);
    setting('includeCitations', '引用脚注');
    footer.appendChild(settings);
    state.status = el('p', 'mqa-status'); state.status.setAttribute('role', 'status'); footer.appendChild(state.status);
    var exports = el('div', 'actions export-actions');
    state.vault = button('写入本地库', 'mqa-vault', function () { exportSelected(state, 'vault'); });
    state.split = button('拆分导出 ZIP', 'mqa-split', function () { exportSelected(state, 'zip'); });
    state.ankiMode = el('select', 'mqa-anki-mode');
    state.ankiMode.setAttribute('aria-label', '多问答 Anki 卡片模式');
    [['basic', 'Basic'], ['cloze', 'Cloze']].forEach(function (pair) {
      var option = el('option', '', pair[1]); option.value = pair[0]; state.ankiMode.appendChild(option);
    });
    state.anki = button('导出 Anki 闪卡 (.tsv)', 'mqa-anki', function () { exportSelected(state, 'anki'); });
    state.code = button('打包最新代码工程 (.zip)', 'mqa-code-evolution', function () { exportSelected(state, 'code'); });
    state.preview = button('', 'mqa-preview', function () { exportSelected(state, 'preview'); });
    exports.appendChild(state.vault); exports.appendChild(state.split);
    exports.appendChild(state.ankiMode); exports.appendChild(state.anki); exports.appendChild(state.code);
    exports.appendChild(state.preview);
    footer.appendChild(exports); panel.appendChild(footer);
    overlay.appendChild(panel); shadow.appendChild(overlay);
    overlay.addEventListener('click', function (event) { if (event.target === overlay) close(); });
    state.keydown = function (event) {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      if (event.key === 'Tab') {
        var focusable = Array.from(shadow.querySelectorAll('button:not(:disabled),input,select'));
        var first = focusable[0]; var last = focusable[focusable.length - 1];
        if (event.shiftKey && shadow.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && shadow.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', state.keydown);
    (document.body || document.documentElement).appendChild(state.host);
    renderList(state);
    state.list.scrollTop = preservedState && preservedState.scrollTop || 0;
    search.focus({ preventScroll: true });
    return { count: items.length };
  }

  window.ChatSavorMultiQAPicker = { open: open, close: close, isOpen: function () { return !!active; } };
})();
