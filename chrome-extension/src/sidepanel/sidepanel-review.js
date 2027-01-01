// ChatSavor v6.1.0 — Side Panel Daily Review with local SRS 2.0 scheduling.
// Exposed as globalThis.ChatSavorSidepanelReview. Zero-build, safe DOM only.
(function (root) {
  'use strict';

  var SRS_STORAGE_KEY = 'chatsavor_srs_state_v1';

  function reviewExcerpt(record) {
    var markdown = String((record && record.markdown) || '');
    var quoted = markdown.match(/^>\s*(?! \[!)(.+)$/m);
    var line = quoted ? quoted[1] : (markdown.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(function (s) {
      return s && !/^(#|```|\||---|\- \[)/.test(s);
    })[0] || (record && record.title) || '星标记录');
    return line.replace(/[*_`>\[\]]/g, '').slice(0, 280);
  }

  function loadSrsMap() {
    return new Promise(function (resolve) {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          chrome.storage.local.get([SRS_STORAGE_KEY], function (res) {
            var map = res && res[SRS_STORAGE_KEY];
            resolve(map && typeof map === 'object' ? map : {});
          });
          return;
        }
      } catch (ignored) {}
      resolve({});
    });
  }

  function saveSrsMap(map) {
    return new Promise(function (resolve) {
      try {
        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
          var payload = {};
          payload[SRS_STORAGE_KEY] = map || {};
          chrome.storage.local.set(payload, function () { resolve(); });
          return;
        }
      } catch (ignored) {}
      resolve();
    });
  }

  function loadReviewCandidates() {
    var highlights = root.ChatSavorHighlightStore;
    var history = root.ChatSavorHistoryDB;
    var hp = highlights && typeof highlights.listAll === 'function'
      ? Promise.resolve(highlights.listAll()).catch(function () { return []; }) : Promise.resolve([]);
    var rp = history && (typeof history.listAll === 'function' || typeof history.listRecords === 'function')
      ? Promise.resolve(typeof history.listAll === 'function' ? history.listAll() : history.listRecords({})).catch(function () { return []; }) : Promise.resolve([]);
    return Promise.all([hp, rp, loadSrsMap()]).then(function (results) {
      var srsMap = results[2] || {};
      var fromHighlights = (results[0] || []).filter(function (h) { return h && h.quote; }).map(function (h) {
        var id = 'highlight_' + h.id;
        return {
          id: id,
          text: h.quote,
          note: h.note || '',
          title: h.title || '划词高亮',
          platform: h.platform || 'Highlight',
          sourceUrl: h.sourceUrl || '',
          srs: srsMap[id] || null
        };
      });
      var fromHistory = (results[1] || []).filter(function (r) { return r && r.starred && (r.markdown || r.title); }).map(function (r) {
        var id = 'history_' + r.id;
        return {
          id: id,
          text: reviewExcerpt(r),
          note: '',
          title: r.title || '星标记录',
          platform: r.platform || 'AI',
          sourceUrl: r.sourceUrl || '',
          srs: srsMap[id] || null
        };
      });
      return { candidates: fromHighlights.concat(fromHistory), srsMap: srsMap };
    });
  }

  function createController(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var getPrefs = ctx.getPrefs || function () { return {}; };
    var isRedactOn = ctx.isRedactOn || function () { return false; };
    var copyLocalText = ctx.copyLocalText;
    var addToBasket = ctx.addToBasket;
    var showToast = ctx.showToast || function () {};
    var downloadBlob = ctx.downloadBlob || null;

    var currentItems = [];
    var allCandidates = [];
    var srsMapCache = {};

    function effectiveReviewText(item) {
      var text = String((item && item.text) || '');
      var redactor = root.ChatSavorRedactor;
      var prefs = getPrefs() || {};
      if (isRedactOn() && redactor && typeof redactor.redact === 'function') {
        return redactor.redact(text, {
          mode: prefs.redactMode || 'placeholder',
          customWords: prefs.redactWords || '',
          policyRules: Array.isArray(prefs.redactionPolicyRules) ? prefs.redactionPolicyRules : []
        }).text;
      }
      return text;
    }

    function updateStatsBadge(candidates) {
      var srsApi = root.ChatSavorSrsReview;
      var statsEl = $('sp-review-srs-stats');
      if (!statsEl || !srsApi || typeof srsApi.getStats !== 'function') return;
      var stats = srsApi.getStats(candidates || []);
      statsEl.textContent = '待复习 ' + stats.due + ' · 学习中 ' + stats.learning + ' · 已掌握 ' + stats.mastered;
    }

    function rateAndRefresh(item, rating) {
      var srsApi = root.ChatSavorSrsReview;
      if (!srsApi || typeof srsApi.rateCard !== 'function' || !item) return Promise.resolve();
      var nextState = srsApi.rateCard(item.srs, rating, Date.now());
      srsMapCache[item.id] = nextState;
      item.srs = nextState;
      var syncHistory = Promise.resolve();
      if (item.id && item.id.indexOf('history_') === 0) {
        var recId = item.id.slice('history_'.length);
        var db = root.ChatSavorHistoryDB;
        if (db && typeof db.updateRecord === 'function') {
          var nextReadStatus = rating === 'easy' ? 'mastered' : 'learning';
          syncHistory = Promise.resolve(db.updateRecord(recId, {
            readStatus: nextReadStatus,
            lastReviewedAt: new Date().toISOString()
          })).catch(function () {});
        }
      }
      return Promise.all([saveSrsMap(srsMapCache), syncHistory]).then(function () {
        var label = (srsApi.RATING_LABELS && srsApi.RATING_LABELS[rating] && srsApi.RATING_LABELS[rating].zh) || rating;
        showToast('已标记「' + label + '」，下次复习：' + nextState.intervalDays + ' 天后', 'info');
        return refreshDailyReview();
      });
    }

    function renderReviewItems(items) {
      currentItems = items || [];
      var list = $('sp-review-list');
      if (!list) return;
      list.textContent = '';
      if ($('sp-review-count')) $('sp-review-count').textContent = currentItems.length + ' 条';
      if (!currentItems.length) {
        var empty = document.createElement('div');
        empty.className = 'sp-review-empty';
        empty.textContent = '暂无高亮或星标历史，先在对话页收藏一些内容吧。';
        list.appendChild(empty);
        return;
      }
      var srsApi = root.ChatSavorSrsReview;
      currentItems.forEach(function (item) {
        var card = document.createElement('article');
        card.className = 'sp-review-item';
        card.dataset.reviewId = item.id;

        var quote = document.createElement('div');
        quote.className = 'sp-review-quote';
        quote.textContent = effectiveReviewText(item);
        card.appendChild(quote);

        var noteText = String((item && item.note) || '').trim();
        var noteEl = null;
        if (noteText) {
          noteEl = document.createElement('div');
          noteEl.className = 'sp-review-note';
          noteEl.textContent = '✎ 批注：' + noteText;
          card.appendChild(noteEl);
        }

        var dueTag = (srsApi && typeof srsApi.isDue === 'function' && srsApi.isDue(item)) ? ' · 今日待复习' : '';
        var source = document.createElement('div');
        source.className = 'sp-review-source';
        source.textContent = item.platform + ' · ' + item.title + dueTag;
        card.appendChild(source);

        if (srsApi && typeof srsApi.rateCard === 'function') {
          var srsRow = document.createElement('div');
          srsRow.className = 'sp-review-srs-actions';
          srsRow.style.cssText = 'display:flex;gap:5px;flex-wrap:wrap;margin:6px 0 4px;';
          [
            { key: 'hard', label: '生疏 (1天)' },
            { key: 'good', label: '熟悉' },
            { key: 'easy', label: '掌握' }
          ].forEach(function (btnDef) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'sp-mini-btn sp-review-rate-' + btnDef.key;
            btn.textContent = btnDef.label;
            btn.addEventListener('click', function () { rateAndRefresh(item, btnDef.key); });
            srsRow.appendChild(btn);
          });
          card.appendChild(srsRow);
        }

        var actions = document.createElement('div');
        actions.className = 'sp-review-actions';

        var copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'sp-mini-btn sp-review-copy';
        copy.textContent = '复制金句';
        copy.addEventListener('click', function () {
          var combined = effectiveReviewText(item) + (noteText ? ('\n\n批注：' + noteText) : '');
          copyLocalText(combined).then(function () {
            copy.textContent = '✓ 已复制';
            setTimeout(function () { copy.textContent = '复制金句'; }, 1500);
          }).catch(function (error) {
            showToast('复制失败：' + String((error && error.message) || error), 'error');
          });
        });

        var add = document.createElement('button');
        add.type = 'button';
        add.className = 'sp-mini-btn sp-review-add';
        add.textContent = '加入当前知识篮';
        add.addEventListener('click', function () {
          var md = effectiveReviewText(item) + (noteText ? ('\n\n**批注**：' + noteText) : '');
          addToBasket({
            platform: item.platform,
            title: '每日回顾：' + item.title,
            sourceUrl: item.sourceUrl || '',
            markdown: md,
            question: '每日回顾',
            captureType: 'daily-review'
          });
        });

        actions.appendChild(copy);
        actions.appendChild(add);
        if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl)) {
          var link = document.createElement('a');
          link.className = 'sp-mini-btn sp-review-link';
          link.href = item.sourceUrl;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = '原对话';
          actions.appendChild(link);
        }
        card.appendChild(actions);
        list.appendChild(card);
      });
    }

    function exportHardToAnki() {
      var anki = root.ChatSavorAnki;
      if (!anki || typeof anki.buildAnkiTsv !== 'function') {
        showToast('Anki 导出模块未就绪', 'error');
        return;
      }
      var srsApi = root.ChatSavorSrsReview;
      var targets = allCandidates.filter(function (c) {
        return (c.srs && c.srs.lastRating === 'hard') || (srsApi && typeof srsApi.isDue === 'function' && srsApi.isDue(c));
      });
      if (!targets.length) {
        showToast('暂无待复习或生疏卡片可导出', 'info');
        return;
      }
      var turns = targets.map(function (c) {
        return {
          question: c.title + '（' + c.platform + '）',
          answer: effectiveReviewText(c) + (c.note ? ('\n\n批注：' + c.note) : '')
        };
      });
      var built = anki.buildAnkiTsv(turns, { mode: 'basic', platform: 'SRS-Review', tags: ['srs-review'] });
      var tsv = built && built.tsv ? built.tsv : '';
      if (!tsv) { showToast('未能生成 Anki 卡片', 'error'); return; }
      var blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
      var fn = 'chatsavor-srs-review-' + new Date().toISOString().slice(0, 10) + '.tsv';
      if (typeof downloadBlob === 'function') {
        downloadBlob(blob, fn);
      } else {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = fn;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }
      showToast('✅ 已导出 ' + targets.length + ' 张待复习 Anki 闪卡', 'info');
    }

    function refreshDailyReview(options) {
      var refreshBtn = $('sp-review-refresh');
      if (refreshBtn) refreshBtn.disabled = true;
      var shuffle = options && options.shuffle === true;
      return loadReviewCandidates().then(function (res) {
        allCandidates = res.candidates || [];
        srsMapCache = res.srsMap || {};
        updateStatsBadge(allCandidates);
        var srsApi = root.ChatSavorSrsReview;
        var ordered = allCandidates.slice();
        if (shuffle) {
          for (var i = ordered.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = ordered[i]; ordered[i] = ordered[j]; ordered[j] = tmp;
          }
        } else if (srsApi && typeof srsApi.sortDueQueue === 'function') {
          ordered = srsApi.sortDueQueue(ordered, Date.now());
        }
        renderReviewItems(ordered.slice(0, 3));
        return currentItems;
      }).finally(function () {
        if (refreshBtn) refreshBtn.disabled = false;
      });
    }

    if ($('sp-review-export-anki')) {
      $('sp-review-export-anki').addEventListener('click', exportHardToAnki);
    }

    return {
      refreshDailyReview: refreshDailyReview,
      renderReviewItems: renderReviewItems,
      getItems: function () { return currentItems.slice(); },
      exportHardToAnki: exportHardToAnki
    };
  }

  root.ChatSavorSidepanelReview = {
    SRS_STORAGE_KEY: SRS_STORAGE_KEY,
    reviewExcerpt: reviewExcerpt,
    loadReviewCandidates: loadReviewCandidates,
    createController: createController
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
