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

  window.ChatSavorModalActions = {
    setBtnLabel: setBtnLabel,
    cooldownBtn: cooldownBtn,
    flashBtnSuccess: flashBtnSuccess,
    resetBtnState: resetBtnState,
    setStatus: setStatus,
    createModuleRunner: createModuleRunner,
  };
})();
