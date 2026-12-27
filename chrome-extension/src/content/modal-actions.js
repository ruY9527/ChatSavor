// ChatSavor — Preview Modal button state machine & semantic status helper
// Exposed as window.ChatSavorModalActions
(function() {
  'use strict';

  function setBtnLabel(btn, text) {
    if (!btn) return;
    var label = btn.querySelector('.btn-label');
    if (label) label.textContent = text;
    else btn.textContent = text;
  }

  function cooldownBtn(button, durationMs) {
    if (!button) return;
    if (button._csResetTimer) clearTimeout(button._csResetTimer);
    button.disabled = true;
    button.dataset.csCooling = '1';
    button.classList.add('is-success');
    button._csResetTimer = setTimeout(function() {
      button._csResetTimer = null;
      delete button.dataset.csCooling;
      button.classList.remove('is-success');
      button.disabled = false;
    }, durationMs || 1200);
  }

  function flashBtnSuccess(button, label, durationMs) {
    if (!button) return;
    var orig = button.dataset.csOrigLabel || button.textContent;
    button.dataset.csOrigLabel = orig;
    if (button._csResetTimer) clearTimeout(button._csResetTimer);
    button.disabled = true;
    button.dataset.csCooling = '1';
    setBtnLabel(button, label || '✓ 已导出');
    button.classList.add('is-success');
    button._csResetTimer = setTimeout(function() {
      button._csResetTimer = null;
      delete button.dataset.csCooling;
      button.classList.remove('is-success');
      setBtnLabel(button, orig);
      button.disabled = false;
    }, durationMs || 1200);
  }

  function resetBtnState(button) {
    if (!button) return;
    if (button._csResetTimer) { clearTimeout(button._csResetTimer); button._csResetTimer = null; }
    delete button.dataset.csCooling;
    button.classList.remove('is-success');
    if (button.dataset.csOrigLabel) setBtnLabel(button, button.dataset.csOrigLabel);
    button.disabled = false;
  }

  function setStatus(statusEl, text, kind) {
    if (!statusEl) return;
    statusEl.classList.remove('is-info', 'is-success', 'is-error');
    if (kind === 'info' || kind === 'success' || kind === 'error') {
      statusEl.classList.add('is-' + kind);
    }
    statusEl.textContent = text;
  }

  function createModuleRunner(opts) {
    var ensureModules = opts.ensureModules;
    var moduleErrorText = opts.moduleErrorText;
    var statusEl = opts.statusEl;
    return function runWithModules(moduleKeys, button, actionLabel, action) {
      if (button && button.disabled) return;
      var origLabel = button ? button.textContent : '';
      var loadingLabel = (window.ChatSavorI18n && window.ChatSavorI18n.t)
        ? window.ChatSavorI18n.t('modalGenerating')
        : '生成中…';
      if (button) {
        if (button._csResetTimer) { clearTimeout(button._csResetTimer); button._csResetTimer = null; }
        delete button.dataset.csCooling;
        button.classList.remove('is-success');
        button.disabled = true;
        setBtnLabel(button, loadingLabel);
      }
      var preparingText = (window.ChatSavorI18n && window.ChatSavorI18n.t)
        ? window.ChatSavorI18n.t('modalPreparing', { action: actionLabel })
        : '正在准备' + actionLabel + '…';
      setStatus(statusEl, preparingText, 'info');
      ensureModules(moduleKeys).then(function(loaded) {
        if (!loaded.ok) {
          var failure = new Error(loaded.error || 'INJECT_FAILED');
          failure.moduleResult = loaded;
          throw failure;
        }
        return action();
      }).catch(function(error) {
        setStatus(statusEl, error && error.moduleResult
          ? moduleErrorText(error.moduleResult)
          : actionLabel + '失败：' + String(error && error.message || error), 'error');
      }).then(function() {
        if (!button) return;
        if (button.textContent === loadingLabel) setBtnLabel(button, origLabel);
        if (button.dataset.csCooling !== '1') button.disabled = false;
      });
    };
  }

  function openCommandPalette(modalEl, options) {
    if (!modalEl) return null;
    options = options || {};
    var existing = modalEl.querySelector('.cs-cmd-overlay');
    if (existing) { existing.remove(); return null; }

    var recentLabels = Array.isArray(options.recentLabels) ? options.recentLabels : [];
    var onRun = typeof options.onRun === 'function' ? options.onRun : null;
    var recentTag = (window.ChatSavorI18n && window.ChatSavorI18n.getLang() === 'en') ? 'Recent' : '最近';

    var buttons = Array.from(modalEl.querySelectorAll('.modal-footer button, .structured-dock button, .research-dock button'))
      .filter(function(btn) { return !btn.disabled && btn.textContent && btn.textContent.trim(); });
    var rawCommands = buttons.map(function(btn) {
      var label = btn.textContent.trim().replace(/\s+/g, ' ');
      return { label: label, el: btn, recentIndex: recentLabels.indexOf(label) };
    });
    var wfSel = modalEl.querySelector('.cs-workflow-select');
    var wfRun = modalEl.querySelector('.cs-workflow-run');
    if (wfSel && wfRun && wfSel.options) {
      Array.from(wfSel.options).forEach(function(opt) {
        var wfVal = opt.value;
        var wfLabel = '工作流：' + String(opt.textContent || wfVal).trim();
        rawCommands.push({
          label: wfLabel,
          recentIndex: recentLabels.indexOf(wfLabel),
          run: function() {
            wfSel.value = wfVal;
            wfRun.click();
          }
        });
      });
    }
    var commands = rawCommands.slice().sort(function(a, b) {
      var ar = a.recentIndex >= 0 ? a.recentIndex : 999;
      var br = b.recentIndex >= 0 ? b.recentIndex : 999;
      return ar - br;
    });

    var wrap = document.createElement('div');
    wrap.className = 'cs-cmd-overlay';
    var box = document.createElement('div');
    box.className = 'cs-cmd-box';
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'cs-cmd-input';
    input.placeholder = (window.ChatSavorI18n && window.ChatSavorI18n.getLang() === 'en')
      ? 'Search export format or action… (Enter to run, Esc to close)'
      : '搜索导出格式或工具…（Enter 执行，Esc 关闭）';
    var list = document.createElement('div');
    list.className = 'cs-cmd-list';
    box.appendChild(input);
    box.appendChild(list);
    wrap.appendChild(box);
    modalEl.appendChild(wrap);

    var filtered = commands.slice();
    var activeIdx = 0;

    function close() { wrap.remove(); }
    function execute(cmd) {
      if (!cmd) return;
      if (onRun) { try { onRun(cmd.label); } catch (ignored) {} }
      close();
      if (typeof cmd.run === 'function') cmd.run();
      else if (cmd.el && typeof cmd.el.click === 'function') cmd.el.click();
    }
    function render() {
      list.innerHTML = '';
      if (!filtered.length) {
        var empty = document.createElement('div');
        empty.className = 'cs-cmd-empty';
        empty.textContent = (window.ChatSavorI18n && window.ChatSavorI18n.getLang() === 'en') ? 'No matching actions' : '无匹配操作';
        list.appendChild(empty);
        return;
      }
      if (activeIdx >= filtered.length) activeIdx = 0;
      if (activeIdx < 0) activeIdx = filtered.length - 1;
      filtered.forEach(function(cmd, i) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'cs-cmd-item' + (i === activeIdx ? ' is-active' : '');
        var nameSpan = document.createElement('span');
        nameSpan.textContent = cmd.label;
        item.appendChild(nameSpan);
        if (cmd.recentIndex >= 0) {
          var tag = document.createElement('span');
          tag.className = 'cs-cmd-tag';
          tag.textContent = recentTag;
          item.appendChild(tag);
        }
        item.addEventListener('click', function() { execute(cmd); });
        list.appendChild(item);
      });
    }

    input.addEventListener('input', function() {
      var q = input.value.trim().toLowerCase();
      filtered = q ? commands.filter(function(c) { return c.label.toLowerCase().indexOf(q) !== -1; }) : commands.slice();
      activeIdx = 0;
      render();
    });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); activeIdx++; render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); activeIdx--; render(); }
      else if (e.key === 'Enter' && filtered[activeIdx]) {
        e.preventDefault();
        execute(filtered[activeIdx]);
      }
    });
    wrap.addEventListener('click', function(e) { if (e.target === wrap) close(); });
    render();
    setTimeout(function() { try { input.focus(); } catch (ignored) {} }, 0);
    return { close: close, input: input, list: list };
  }

  window.ChatSavorModalActions = {
    setBtnLabel: setBtnLabel,
    cooldownBtn: cooldownBtn,
    flashBtnSuccess: flashBtnSuccess,
    resetBtnState: resetBtnState,
    setStatus: setStatus,
    createModuleRunner: createModuleRunner,
    openCommandPalette: openCommandPalette,
  };
})();
