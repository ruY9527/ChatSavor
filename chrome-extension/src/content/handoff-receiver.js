// ChatSavor — Cross-Platform Context Handoff receiver (v2.3-C).
// Consumes a one-shot session handoff token on the target AI page, pre-fills
// the chat input safely (NEVER clicks send or submits), and degrades to clipboard copy.
(function() {
  'use strict';

  var DEFAULT_SELECTORS = [
    '#prompt-textarea',
    'div.ProseMirror[contenteditable="true"]',
    'textarea#chat-input',
    'rich-textarea [contenteditable="true"]',
    '.ql-editor[contenteditable="true"]',
    'textarea[data-testid="chat_input_input"]',
    '[contenteditable="true"][data-lexical-editor]',
    'textarea[placeholder]',
    'div[contenteditable="true"]',
    'textarea',
  ];

  function findInputEl(selectors) {
    var list = (selectors && selectors.length) ? selectors.concat(DEFAULT_SELECTORS) : DEFAULT_SELECTORS;
    for (var i = 0; i < list.length; i++) {
      try {
        var nodes = document.querySelectorAll(list[i]);
        for (var j = 0; j < nodes.length; j++) {
          var el = nodes[j];
          if (!el || el.disabled || el.readOnly) continue;
          if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') continue;
          return el;
        }
      } catch (ignored) {}
    }
    return null;
  }

  function fillInputElement(el, text) {
    if (!el) return false;
    var tag = String(el.tagName || '').toLowerCase();
    var value = String(text == null ? '' : text);

    try {
      if (typeof el.focus === 'function') el.focus();
    } catch (ignored) {}

    if (tag === 'textarea' || tag === 'input') {
      try {
        var proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        var desc = Object.getOwnPropertyDescriptor(proto, 'value');
        if (desc && typeof desc.set === 'function') {
          desc.set.call(el, value);
        } else {
          el.value = value;
        }
      } catch (ignored) {
        el.value = value;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    if (el.isContentEditable || (el.getAttribute && el.getAttribute('contenteditable') === 'true')) {
      var inserted = false;
      try {
        if (typeof document.execCommand === 'function') {
          inserted = document.execCommand('insertText', false, value);
        }
      } catch (ignored) {
        inserted = false;
      }
      if (!inserted) {
        el.textContent = value;
      }
      try {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
      } catch (ignored) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return true;
    }

    return false;
  }

  function copyFallback(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function() { return true; }).catch(function() { return false; });
    }
    return Promise.resolve(false);
  }

  function showToast(message, inputEl) {
    try {
      var existing = document.getElementById('cs-handoff-toast');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      var bar = document.createElement('div');
      bar.id = 'cs-handoff-toast';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:10px;padding:10px 16px;background:#0f172a;color:#f8fafc;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,0.28);font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:90vw;';
      var span = document.createElement('span');
      span.textContent = message;
      bar.appendChild(span);

      if (inputEl) {
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.textContent = '清空';
        clearBtn.style.cssText = 'padding:3px 9px;border:1px solid rgba(255,255,255,0.25);background:transparent;color:#e2e8f0;border-radius:6px;cursor:pointer;font-size:12px;';
        clearBtn.addEventListener('click', function() {
          fillInputElement(inputEl, '');
          if (bar.parentNode) bar.parentNode.removeChild(bar);
        });
        bar.appendChild(clearBtn);
      }

      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.style.cssText = 'border:0;background:transparent;color:#94a3b8;cursor:pointer;font-size:16px;line-height:1;padding:0 2px;';
      closeBtn.addEventListener('click', function() {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      });
      bar.appendChild(closeBtn);

      document.body.appendChild(bar);
      setTimeout(function() {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      }, 9000);
    } catch (ignored) {}
  }

  function applyHandoffPayload(payload, options) {
    var data = payload || {};
    var opts = options || {};
    var text = String(data.promptText || '');
    if (!text) return Promise.resolve({ ok: false, reason: 'empty' });

    var host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '';
    var api = globalThis.ChatSavorHandoff;
    var target = (api && typeof api.findTarget === 'function') ? (api.findTarget(data.targetPlatform) || api.findTarget(host)) : null;
    var selectors = target ? target.selectors : DEFAULT_SELECTORS;
    var maxWaitMs = typeof opts.maxWaitMs === 'number' ? opts.maxWaitMs : 8000;
    var stepMs = typeof opts.stepMs === 'number' ? opts.stepMs : 250;
    var start = Date.now();

    return new Promise(function(resolve) {
      function attempt() {
        var inputEl = findInputEl(selectors);
        if (inputEl) {
          var ok = fillInputElement(inputEl, text);
          if (ok) {
            var countPart = data.turnCount ? (' ' + data.turnCount + ' 轮') : '';
            var srcPart = data.sourcePlatform ? ('来自 ' + data.sourcePlatform + ' 的') : '';
            showToast('✅ 已载入' + srcPart + countPart + '上下文，请检查后手动发送', inputEl);
            resolve({ ok: true, mode: 'prefill' });
            return;
          }
        }
        if (Date.now() - start < maxWaitMs) {
          setTimeout(attempt, stepMs);
          return;
        }
        copyFallback(text).then(function(copied) {
          showToast(copied ? '📋 未检测到输入框，已为您复制接力上下文，请 Ctrl+V 粘贴' : '⚠️ 未检测到输入框，请手动粘贴接力上下文', null);
          resolve({ ok: copied, mode: 'clipboard' });
        });
      }
      attempt();
    });
  }

  function checkPendingHandoff() {
    if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
      return Promise.resolve(null);
    }
    return new Promise(function(resolve) {
      try {
        chrome.runtime.sendMessage({ type: 'CHATSAVOR_CONSUME_HANDOFF' }, function(res) {
          if (chrome.runtime.lastError || !res || !res.ok || !res.payload) {
            resolve(null);
            return;
          }
          applyHandoffPayload(res.payload).then(resolve);
        });
      } catch (ignored) {
        resolve(null);
      }
    });
  }

  globalThis.ChatSavorHandoffReceiver = {
    findInputEl: findInputEl,
    fillInputElement: fillInputElement,
    applyHandoffPayload: applyHandoffPayload,
    checkPendingHandoff: checkPendingHandoff,
  };

  if (typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', checkPendingHandoff);
    } else {
      checkPendingHandoff();
    }
  }
})();
