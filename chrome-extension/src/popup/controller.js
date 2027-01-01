(function() {
  'use strict';
  var tab;
  var lastStatus;
  var lastError;
  var lastFrames = [];
  var connection = ChatSavorConnection(chrome);
  var busy = false;
  var manifest = chrome.runtime.getManifest();
  var statusText = document.getElementById('page-status');
  var detailText = document.getElementById('page-detail');
  var statusDot = document.getElementById('status-dot');
  var buttons = Array.from(document.querySelectorAll('button'));
  document.getElementById('version').textContent = manifest.version;

  function setStatusDot(state) {
    if (!statusDot) return;
    statusDot.dataset.state = state;
  }

  function displayStatus(status) {
    lastStatus = status;
    if (!status.coreReady || !status.markdownReady) { statusText.textContent = '转换脚本加载不完整'; setStatusDot('error'); }
    else if (!status.adapter) { statusText.textContent = '网页已连接，但回复识别模块未加载'; setStatusDot('idle'); }
    else if (!status.responseCount) { statusText.textContent = '网页已连接，暂未识别到回复'; setStatusDot('idle'); }
    else { statusText.textContent = '已识别 ' + status.responseCount + ' 条回复，' + status.buttonCount + ' 个回复转换按钮'; setStatusDot('ready'); }
    detailText.textContent = status.host + ' · 页面脚本 ' + status.version;
  }

  function cleanError(error) {
    return String(error && error.message || error).replace(/https?:\/\/[^\s"'<>]+/gi, function(url) {
      try { return new URL(url).origin + '/[redacted]'; } catch (ignored) { return '[redacted URL]'; }
    });
  }

  async function run(action) {
    if (busy) return;
    busy = true; buttons.forEach(function(button) { button.disabled = true; });
    try { await action(); }
    catch (error) { lastError = cleanError(error); statusText.textContent = '操作未完成'; detailText.textContent = lastError; setStatusDot('error'); }
    finally { busy = false; buttons.forEach(function(button) { button.disabled = false; }); }
  }

  async function command(value, reconnect) {
    if (!tab || !/^https?:\/\//.test(tab.url || '')) throw new Error('请先切换到支持的 AI 对话网页（如 ChatGPT、DeepSeek、Gemini 等），再打开扩展。');
    var response = await connection.connect(tab.id, { command: value, force: reconnect === true });
    lastFrames = response.frames || [];
    if (response.status) lastStatus = response.status;
    if (!response.ok) throw new Error(response.error);
    if (response.status) displayStatus(response.status);
    lastError = null;
    if (response.converted) window.close();
  }

  document.getElementById('scan-page').addEventListener('click', function() { run(function() { return command('SCAN', true); }); });
  var openOptions = document.getElementById('open-options');
  if (openOptions) {
    openOptions.addEventListener('click', function() {
      try {
        if (chrome.runtime && typeof chrome.runtime.openOptionsPage === 'function') chrome.runtime.openOptionsPage();
        else chrome.tabs.create({ url: chrome.runtime.getURL('src/options/options.html') });
      } catch (ignored) {}
    });
  }
  function openSidepanelWithView(view, fallbackUrl) {
    run(async function() {
      try {
        if (chrome.storage && chrome.storage.session && typeof chrome.storage.session.set === 'function') {
          await chrome.storage.session.set({ cs_sidepanel_view: view });
        }
      } catch (ignored) {}
      if (chrome.sidePanel && typeof chrome.sidePanel.open === 'function' && tab && tab.windowId) {
        await chrome.sidePanel.open({ windowId: tab.windowId });
        window.close();
        return;
      }
      if (chrome.runtime && typeof chrome.runtime.sendMessage === 'function') {
        var res = await chrome.runtime.sendMessage({
          type: 'CHATSAVOR_OPEN_SIDEPANEL',
          windowId: tab && tab.windowId,
          tabId: tab && tab.id,
        });
        if (res && res.ok) { window.close(); return; }
      }
      chrome.tabs.create({ url: chrome.runtime.getURL(fallbackUrl || 'src/sidepanel/sidepanel.html?expanded=1&view=' + encodeURIComponent(view)) });
      window.close();
    });
  }
  var openKb = document.getElementById('open-kb');
  if (openKb) {
    openKb.addEventListener('click', function() {
      openSidepanelWithView('kb', 'src/options/options.html#kb');
    });
  }
  var quickBadges = document.getElementById('quick-badges');
  if (quickBadges && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
    try {
      chrome.storage.local.get(['prefs', 'vaultProfilesMeta', 'vaultProfiles'], function(res) {
        if (!res) return;
        var p = {};
        var profiles = [];
        try { p = typeof res.prefs === 'string' ? (JSON.parse(res.prefs || '{}') || {}) : (res.prefs || {}); } catch (ignored) {}
        try {
          var rawProfiles = res.vaultProfilesMeta !== undefined ? res.vaultProfilesMeta : res.vaultProfiles;
          profiles = Array.isArray(rawProfiles) ? rawProfiles : (JSON.parse(rawProfiles || '[]') || []);
        } catch (ignored) {}
        if (window.ChatSavorI18n) {
          window.ChatSavorI18n.setLang(p.lang || 'auto');
          window.ChatSavorI18n.applyToDocument(document);
        }
        var chips = [];
        if (p.vaultWriteMode === 'append-daily') chips.push('Daily Note 追加');
        else if (p.vaultWriteMode === 'append-file') chips.push('固定文件追加');
        if (p.activeVaultProfile) {
          var found = profiles.find(function(x) { return x && x.id === p.activeVaultProfile; });
          if (found && found.name) chips.push('库：' + found.name);
        }
        if (p.redaction === true || p.redaction === '1' || p.redaction === 'true') chips.push('隐私脱敏已开');
        quickBadges.innerHTML = '';
        chips.forEach(function(text) {
          var span = document.createElement('span');
          span.className = 'status-chip';
          span.textContent = text;
          quickBadges.appendChild(span);
        });
      });
    } catch (ignored) {}
  }
  document.getElementById('convert-latest').addEventListener('click', function() { run(function() { return command('LATEST'); }); });
  document.getElementById('convert-selection').addEventListener('click', function() { run(function() { return command('SELECTION'); }); });
  document.getElementById('export-all').addEventListener('click', function() { run(function() { return command('EXPORT_ALL'); }); });
  document.getElementById('multi-select').addEventListener('click', function() {
    run(async function() {
      await command('TOGGLE_SELECT_MODE');
      window.close();
    });
  });
  document.getElementById('multi-qa-select').addEventListener('click', function() {
    run(async function() { await command('OPEN_MULTI_QA'); window.close(); });
  });
  var openSidepanel = document.getElementById('open-sidepanel');
  if (openSidepanel) {
    openSidepanel.addEventListener('click', function() {
      openSidepanelWithView('basket', 'src/sidepanel/sidepanel.html?expanded=1&view=basket');
    });
  }
  var basketCountBadge = document.getElementById('basket-count-badge');
  function updateBasketBadge(raw) {
    if (!basketCountBadge) return;
    var st = raw;
    if (typeof st === 'string') {
      try { st = JSON.parse(st); } catch (ignored) { st = null; }
    }
    if (!st || !Array.isArray(st.baskets)) { basketCountBadge.hidden = true; return; }
    var active = st.baskets.find(function(b) { return b.id === st.activeBasketId; }) || st.baskets[0];
    var cnt = active && Array.isArray(active.items) ? active.items.length : 0;
    if (cnt > 0) {
      basketCountBadge.textContent = String(cnt);
      basketCountBadge.hidden = false;
    } else {
      basketCountBadge.hidden = true;
    }
  }
  if (basketCountBadge && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
    try {
      chrome.storage.local.get('chatsavor_baskets_v1', function(res) {
        updateBasketBadge(res && res.chatsavor_baskets_v1);
      });
      if (chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
        chrome.storage.onChanged.addListener(function(changes, area) {
          if (area === 'local' && changes && changes.chatsavor_baskets_v1) {
            updateBasketBadge(changes.chatsavor_baskets_v1.newValue);
          }
        });
      }
    } catch (ignored) {}
  }
  var toggleMinimap = document.getElementById('toggle-minimap');
  if (toggleMinimap) {
    toggleMinimap.addEventListener('click', function() {
      run(async function() { await command('TOGGLE_MINIMAP'); window.close(); });
    });
  }
  var rulePickerBtn = document.getElementById('start-rule-picker');
  if (rulePickerBtn) {
    rulePickerBtn.addEventListener('click', function() {
      run(async function() {
        await command('START_RULE_PICKER');
        detailText.textContent = '已开启站点规则拾取：在网页上点选 AI 回复区域，再点选提问或跳过，即可保存通用规则。';
        window.close();
      });
    });
  }
  var inspectDomBtn = document.getElementById('inspect-dom');
  if (inspectDomBtn) {
    inspectDomBtn.addEventListener('click', function() {
      run(async function() {
        await command('INSPECT_DOM');
        detailText.textContent = '已开启结构采样：请在网页上点击任意 AI 回复文字，自动复制匿名 DOM 结构。';
        window.close();
      });
    });
  }
  document.getElementById('copy-diagnostics').addEventListener('click', function() {
    run(async function() {
      try { await command('STATUS'); } catch (error) { lastError = cleanError(error); }
      var isHttpTab = Boolean(tab && /^https?:\/\//.test(tab.url || ''));
      var host = null;
      if (isHttpTab) {
        try { host = new URL(tab.url).hostname; } catch (ignored) {}
      }
      var report = { extensionVersion: manifest.version, host: host, page: lastStatus || null, frames: lastFrames, connectionError: lastError || null };
      if (!isHttpTab) {
        report.health = {
          status: 'unsupported-page',
          host: null,
          recommendation: '当前标签页不是 AI 对话网页（可能是浏览器设置页或扩展页），请先切换到 ChatGPT / Claude / DeepSeek / 千问等网页后再复制诊断。'
        };
      } else if (window.ChatSavorPlatformHealth && typeof window.ChatSavorPlatformHealth.inspect === 'function') {
        var pageInfo = lastStatus || {};
        var replyNum = typeof pageInfo.replyCount === 'number' ? pageInfo.replyCount : (typeof pageInfo.count === 'number' ? pageInfo.count : 0);
        report.health = window.ChatSavorPlatformHealth.inspect({
          url: host ? ('https://' + host + '/') : '',
          adapterId: pageInfo.platformId || pageInfo.platform || 'generic',
          adapterName: pageInfo.platform || pageInfo.platformId || 'generic',
          replyCount: replyNum,
          userCount: typeof pageInfo.userCount === 'number' ? pageInfo.userCount : 0
        });
        if (report.health && replyNum === 0 && !report.health.recommendation) {
          report.health.recommendation = '未检测到 AI 回复容器：可点击「采样结构」诊断，或使用「站点规则拾取 / 划词兜底」。';
        }
      }
      if (chrome.runtime.sendMessage && tab) {
        try { report.recovery = await chrome.runtime.sendMessage({ type: 'CHATSAVOR_CONNECTION_REPORT', tabId: tab.id }); } catch (ignored) {}
      }
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      detailText.textContent = '检测结果已复制，可粘贴给开发者；不含聊天文字和对话网址。';
    });
  });
  // v6.2.0: Surface top-3 custom workflow quick buttons if saved in prefs.
  try {
    var wfContainer = document.getElementById('popup-quick-workflows');
    if (wfContainer && chrome.storage && chrome.storage.local && chrome.storage.local.get) {
      chrome.storage.local.get(['prefs'], function(res) {
        var parsedPrefs = {};
        try { parsedPrefs = typeof (res && res.prefs) === 'string' ? (JSON.parse(res.prefs || '{}') || {}) : ((res && res.prefs) || {}); } catch (ignored) {}
        var list = Array.isArray(parsedPrefs.customWorkflows) ? parsedPrefs.customWorkflows.slice(0, 3) : [];
        if (!list.length) return;
        wfContainer.textContent = '';
        wfContainer.hidden = false;
        list.forEach(function(wf) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'action-btn';
          b.textContent = '⚡ ' + (wf.name || '工作流');
          b.addEventListener('click', function() {
            command('LATEST').catch(function() {});
          });
          wfContainer.appendChild(b);
        });
      });
    }
  } catch (ignored) {}

  run(async function() {
    var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tab = tabs[0];
    await command('STATUS');
  });
})();
