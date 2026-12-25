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

  function isInputCandidateUsable(el) {
    if (!el || el.disabled || el.readOnly || el.hidden) return false;
    if (el.getAttribute) {
      if (el.getAttribute('aria-hidden') === 'true') return false;
      if (String(el.getAttribute('type') || '').toLowerCase() === 'hidden') return false;
    }
    try {
      if (typeof getComputedStyle === 'function') {
        var cs = getComputedStyle(el);
        if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) return false;
      }
    } catch (ignored) {}
    return true;
  }

  function hasNonZeroBox(el) {
    try {
      if (!el || typeof el.getBoundingClientRect !== 'function') return false;
      var rect = el.getBoundingClientRect();
      return !!(rect && rect.width > 0 && rect.height > 0);
    } catch (ignored) {
      return false;
    }
  }

  function findInputEl(selectors) {
    var list = (selectors && selectors.length) ? selectors.concat(DEFAULT_SELECTORS) : DEFAULT_SELECTORS;
    var fallback = null;
    for (var i = 0; i < list.length; i++) {
      try {
        var nodes = document.querySelectorAll(list[i]);
        for (var j = 0; j < nodes.length; j++) {
          var el = nodes[j];
          if (!isInputCandidateUsable(el)) continue;
          if (hasNonZeroBox(el)) return el;
          if (!fallback) fallback = el;
        }
      } catch (ignored) {}
    }
    return fallback;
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

  var DECORATIVE_ALT_RE = /^(logo|icon|avatar|badge|favicon|emoji)$/i;

  function extractImageUrls(text, options) {
    var opts = options || {};
    var max = typeof opts.max === 'number' ? opts.max : 5;
    var skipDecorative = opts.skipDecorative !== false;
    var urls = [];
    var seen = Object.create(null);
    var re = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g;
    var m;
    while ((m = re.exec(String(text || ''))) !== null) {
      var alt = String(m[1] || '').trim();
      var url = String(m[2] || '').trim();
      if (!url || seen[url]) continue;
      if (skipDecorative && DECORATIVE_ALT_RE.test(alt)) continue;
      seen[url] = true;
      urls.push(url);
      if (urls.length >= max) break;
    }
    return urls;
  }

  function findFileInputEl() {
    var nodes = document.querySelectorAll('input[type="file"]');
    var fallback = null;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || el.disabled) continue;
      var accept = String(el.getAttribute && el.getAttribute('accept') || '').toLowerCase();
      if (!accept || accept.indexOf('image') !== -1 || accept.indexOf('*') !== -1) return el;
      if (!fallback) fallback = el;
    }
    return fallback;
  }

  function base64ToUint8(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function fetchImageAsFile(url, idx) {
    return new Promise(function(resolve) {
      try {
        if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
          resolve(null); return;
        }
        chrome.runtime.sendMessage({ type: 'CHATSAVOR_FETCH_IMAGE', url: url }, function(res) {
          if (chrome.runtime && chrome.runtime.lastError) { resolve(null); return; }
          if (!res || !res.ok || !res.base64) { resolve(null); return; }
          try {
            var mime = res.contentType || 'image/png';
            var ext = mime.indexOf('jpeg') !== -1 ? 'jpg' : (mime.indexOf('webp') !== -1 ? 'webp' : (mime.indexOf('gif') !== -1 ? 'gif' : 'png'));
            var bytes = base64ToUint8(res.base64);
            var name = 'chatsavor_handoff_' + (idx + 1) + '.' + ext;
            if (typeof File === 'function') {
              resolve(new File([bytes], name, { type: mime }));
            } else {
              resolve(null);
            }
          } catch (ignored) {
            resolve(null);
          }
        });
      } catch (ignored) {
        resolve(null);
      }
    });
  }

  function uploadImagesToTarget(imageUrls) {
    var urls = Array.isArray(imageUrls) ? imageUrls : [];
    if (!urls.length) return Promise.resolve({ ok: false, uploaded: 0, total: 0, reason: 'empty' });
    var fileInput = findFileInputEl();
    if (!fileInput || typeof DataTransfer !== 'function') {
      return Promise.resolve({ ok: false, uploaded: 0, total: urls.length, reason: 'no-file-input' });
    }
    return Promise.all(urls.map(function(u, i) { return fetchImageAsFile(u, i); })).then(function(files) {
      var valid = files.filter(Boolean);
      if (!valid.length) return { ok: false, uploaded: 0, total: urls.length, reason: 'fetch-failed' };
      try {
        var dt = new DataTransfer();
        valid.forEach(function(f) { dt.items.add(f); });
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('input', { bubbles: true }));
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, uploaded: valid.length, total: urls.length };
      } catch (err) {
        return { ok: false, uploaded: 0, total: urls.length, reason: String(err && err.message || err) };
      }
    });
  }

  function showToast(message, inputEl, imageUrls) {
    try {
      var existing = document.getElementById('cs-handoff-toast');
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      var bar = document.createElement('div');
      bar.id = 'cs-handoff-toast';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483644;display:flex;align-items:center;gap:10px;padding:10px 16px;background:#0f172a;color:#f8fafc;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,0.28);font:13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;max-width:90vw;flex-wrap:wrap;';
      var span = document.createElement('span');
      span.textContent = message;
      bar.appendChild(span);

      var urls = Array.isArray(imageUrls) ? imageUrls : [];
      var hideTimer = null;
      var scheduleHide = function(ms) {
        if (hideTimer) clearTimeout(hideTimer);
        hideTimer = setTimeout(function() {
          if (bar.parentNode) bar.parentNode.removeChild(bar);
        }, ms);
      };

      if (urls.length > 0) {
        var uploadBtn = document.createElement('button');
        uploadBtn.type = 'button';
        uploadBtn.className = 'cs-handoff-upload-images';
        uploadBtn.textContent = '📎 上传图片 (' + urls.length + ')';
        uploadBtn.style.cssText = 'padding:3px 9px;border:1px solid rgba(96,165,250,0.55);background:rgba(59,130,246,0.22);color:#dbeafe;border-radius:6px;cursor:pointer;font-size:12px;';
        uploadBtn.addEventListener('click', function() {
          if (hideTimer) clearTimeout(hideTimer);
          uploadBtn.disabled = true;
          uploadBtn.textContent = '上传中…';
          uploadImagesToTarget(urls).then(function(res) {
            if (res && res.ok) {
              span.textContent = '✅ 已注入 ' + res.uploaded + '/' + res.total + ' 张图片，请等待平台解析后手动发送';
              uploadBtn.remove();
            } else if (res && res.reason === 'no-file-input') {
              copyFallback(urls.join('\n'));
              span.textContent = '⚠️ 未找到上传框，已复制图片链接';
              uploadBtn.remove();
            } else {
              span.textContent = '⚠️ 图片拉取失败（可能含防盗链或已过期）';
              uploadBtn.remove();
            }
            scheduleHide(8000);
          });
        });
        bar.appendChild(uploadBtn);
      }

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
        if (hideTimer) clearTimeout(hideTimer);
        if (bar.parentNode) bar.parentNode.removeChild(bar);
      });
      bar.appendChild(closeBtn);

      document.body.appendChild(bar);
      scheduleHide(urls.length > 0 ? 20000 : 9000);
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
            var imageUrls = extractImageUrls(text);
            showToast('✅ 已载入' + srcPart + countPart + '上下文，请检查后手动发送', inputEl, imageUrls);
            resolve({ ok: true, mode: 'prefill', imageCount: imageUrls.length });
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
        var host = (typeof location !== 'undefined' && location.hostname) ? location.hostname : '';
        chrome.runtime.sendMessage({ type: 'CHATSAVOR_CONSUME_HANDOFF', host: host }, function(res) {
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
    findFileInputEl: findFileInputEl,
    extractImageUrls: extractImageUrls,
    uploadImagesToTarget: uploadImagesToTarget,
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
