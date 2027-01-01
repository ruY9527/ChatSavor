// ChatSavor v6.2.0 — Side Panel compact Local RAG QA drawer.
// Exposed as globalThis.ChatSavorSidepanelRag. Safe DOM only.
(function (root) {
  'use strict';

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var getPrefs = ctx.getPrefs || function () { return {}; };
    var addToBasket = ctx.addToBasket || null;
    var showToast = ctx.showToast || function () {};

    var btn = $('sp-kb-rag-btn');
    var input = $('sp-kb-rag-input');
    var out = $('sp-kb-rag-list');
    if (!btn || !input || !out) return { ask: function () { return Promise.resolve(); } };

    function ask() {
      var q = input.value.trim();
      if (!q) { showToast('请输入检索问题', 'info'); return Promise.resolve(); }
      var rag = root.ChatSavorLocalRag;
      var db = root.ChatSavorHistoryDB;
      var hl = root.ChatSavorHighlightStore;
      if (!rag || typeof rag.searchBm25 !== 'function') {
        out.textContent = 'BM25 模块未加载';
        return Promise.resolve();
      }
      var rp = db && (typeof db.listAll === 'function' ? db.listAll() : (typeof db.listRecords === 'function' ? db.listRecords({}) : Promise.resolve([])));
      var hp = hl && typeof hl.listAll === 'function' ? hl.listAll() : Promise.resolve([]);
      btn.disabled = true;
      return Promise.all([
        Promise.resolve(rp).catch(function () { return []; }),
        Promise.resolve(hp).catch(function () { return []; })
      ]).then(function (results) {
        var recs = (results[0] || []).slice();
        (results[1] || []).forEach(function (h) {
          if (h && h.quote) recs.push({ id: 'hl_' + h.id, title: (h.title || '高亮') + '（高亮）', platform: h.platform || 'Highlight', markdown: h.quote });
        });
        var hits = rag.searchBm25(q, recs, { limit: 4 });
        out.textContent = '';
        if (!hits.length) {
          var empty = document.createElement('div');
          empty.className = 'sp-review-empty';
          empty.textContent = '未找到匹配本地笔记，请尝试换个关键词。';
          out.appendChild(empty);
          return hits;
        }
        hits.forEach(function (h, idx) {
          var card = document.createElement('div');
          card.className = 'sp-review-item sp-rag-hit';
          var head = document.createElement('div');
          head.style.cssText = 'font-weight:600;font-size:12px;';
          head.textContent = '[' + (idx + 1) + '] ' + h.title + ' · ' + h.platform;
          var snip = document.createElement('div');
          snip.style.cssText = 'font-size:11.5px;color:var(--sp-muted,#64748b);margin:3px 0;';
          snip.textContent = h.snippet || '';
          card.appendChild(head);
          card.appendChild(snip);
          if (typeof addToBasket === 'function') {
            var addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'sp-mini-btn sp-rag-add';
            addBtn.textContent = '🧺 入篮';
            addBtn.addEventListener('click', function () {
              addToBasket({
                platform: h.platform || 'LocalRAG',
                title: h.title,
                markdown: h.snippet || h.title,
                question: q,
                captureType: 'local-rag'
              });
            });
            card.appendChild(addBtn);
          }
          out.appendChild(card);
        });
        return hits;
      }).finally(function () {
        btn.disabled = false;
      });
    }

    btn.addEventListener('click', ask);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') ask(); });
    return { ask: ask, getPrefs: getPrefs };
  }

  root.ChatSavorSidepanelRag = {
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
