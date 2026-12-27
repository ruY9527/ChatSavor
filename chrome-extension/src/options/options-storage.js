// ChatSavor Options — storage quota, backup summary, and safe history prune helpers.
// Zero-build standalone module loaded before options.js.
(function (root) {
  'use strict';

  var LAST_BACKUP_KEY = 'chatsavor_last_backup_at';
  var QUOTA_BYTES = 10 * 1024 * 1024;

  function formatBackupStatus(isoOrTs) {
    if (!isoOrTs) return '尚未导出过全量备份，建议定期备份历史记录、高亮批注与知识篮。';
    var ts = typeof isoOrTs === 'number' ? isoOrTs : Date.parse(String(isoOrTs));
    if (!ts || !isFinite(ts)) return '尚未导出过全量备份，建议定期备份历史记录、高亮批注与知识篮。';
    var days = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
    var dateStr = new Date(ts).toISOString().slice(0, 10);
    if (days >= 7) return '距上次备份（' + dateStr + '）已过去 ' + days + ' 天，建议立即导出一份最新备份。';
    if (days === 0) return '今日已备份（' + dateStr + '）。';
    return '上次备份：' + dateStr + '（' + days + ' 天前）。';
  }

  function summarizeBackupPayload(payload, mode) {
    var histCount = Array.isArray(payload && payload.history) ? payload.history.length : 0;
    var hlCount = Array.isArray(payload && payload.highlights) ? payload.highlights.length : 0;
    var basketCount = Array.isArray(payload && payload.baskets) ? payload.baskets.length : 0;
    var wfCount = 0;
    var rawPrefs = payload && payload.prefs;
    if (typeof rawPrefs === 'string') {
      try { rawPrefs = JSON.parse(rawPrefs); } catch (ignored) { rawPrefs = null; }
    }
    if (rawPrefs && Array.isArray(rawPrefs.customWorkflows)) wfCount = rawPrefs.customWorkflows.length;
    var modeLabel = mode === 'overwrite' ? '覆盖现有数据' : '合并去重';
    return '准备导入备份（' + modeLabel + '）：\n' +
      '• 历史记录：' + histCount + ' 条\n' +
      '• 高亮与批注：' + hlCount + ' 条\n' +
      (basketCount ? ('• 知识篮：' + basketCount + ' 个\n') : '') +
      (wfCount ? ('• 自定义工作流：' + wfCount + ' 个\n') : '') +
      '确定继续导入吗？';
  }

  function estimateBytes(value) {
    try {
      return JSON.stringify(value || []).length;
    } catch (ignored) {
      return 0;
    }
  }

  function applyQuotaUI(textEl, barEl, bytes) {
    var used = Math.max(0, Number(bytes) || 0);
    var pct = Math.min(100, Math.round((used / QUOTA_BYTES) * 1000) / 10);
    var kb = Math.round((used / 1024) * 10) / 10;
    textEl.textContent = kb + ' KB / 10 MB（' + pct + '%）' + (pct >= 80 ? ' · 建议备份清理' : '');
    barEl.style.width = Math.max(used > 0 ? 1 : 0, pct) + '%';
    barEl.style.background = pct >= 80 ? '#ef4444' : (pct >= 50 ? '#f59e0b' : '#3b82f6');
  }

  function renderStorageQuota(textEl, barEl) {
    if (!textEl || !barEl) return;
    try {
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && typeof chrome.storage.local.getBytesInUse === 'function') {
        chrome.storage.local.getBytesInUse(null, function (bytes) {
          applyQuotaUI(textEl, barEl, bytes);
        });
        return;
      }
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local && typeof chrome.storage.local.get === 'function') {
        chrome.storage.local.get(null, function (all) {
          applyQuotaUI(textEl, barEl, estimateBytes(all));
        });
        return;
      }
    } catch (ignored) {}
    applyQuotaUI(textEl, barEl, 0);
  }

  function selectPruneTargets(list, options) {
    var opts = options || {};
    var days = Number(opts.days || 90) || 90;
    var keepStarred = opts.keepStarred !== false;
    var now = typeof opts.now === 'number' ? opts.now : Date.now();
    var cutoff = now - days * 86400000;
    var items = Array.isArray(list) ? list : [];
    var toRemove = [];
    var kept = [];
    var preservedStarred = 0;
    items.forEach(function (item) {
      var ts = Number(item && (item.timestamp || item.createdAt || item.updatedAt) || 0);
      if (ts && ts < cutoff) {
        if (keepStarred && item.starred) {
          preservedStarred += 1;
          kept.push(item);
        } else {
          toRemove.push(item);
        }
      } else {
        kept.push(item);
      }
    });
    return {
      toRemove: toRemove,
      kept: kept,
      preservedStarred: preservedStarred,
      freedBytes: estimateBytes(toRemove),
      days: days,
      keepStarred: keepStarred
    };
  }

  function exportPrunedArchive(toRemove, days) {
    var items = Array.isArray(toRemove) ? toRemove : [];
    if (!items.length) return null;
    var dateStr = new Date().toISOString().slice(0, 10);
    var filename = 'chatsavor-pruned-history-' + dateStr + '.json';
    var payload = {
      type: 'chatsavor-pruned-archive',
      exportedAt: new Date().toISOString(),
      olderThanDays: Number(days || 90) || 90,
      count: items.length,
      history: items
    };
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (ignored) {} }, 800);
      return filename;
    } catch (ignored) {
      return null;
    }
  }

  root.ChatSavorOptionsStorage = {
    LAST_BACKUP_KEY: LAST_BACKUP_KEY,
    QUOTA_BYTES: QUOTA_BYTES,
    formatBackupStatus: formatBackupStatus,
    summarizeBackupPayload: summarizeBackupPayload,
    estimateBytes: estimateBytes,
    renderStorageQuota: renderStorageQuota,
    selectPruneTargets: selectPruneTargets,
    exportPrunedArchive: exportPrunedArchive
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
