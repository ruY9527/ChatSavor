// ChatSavor v6.2.0 — Options Local RAG QA panel (BM25 + optional loopback local AI).
// Zero external requests by default. Safe DOM only. Exposed as globalThis.ChatSavorOptionsRag.
(function (root) {
  'use strict';

  function buildEvidenceMarkdown(query, hits, answerText) {
    var lines = ['# 本地知识库问答：' + String(query || '').trim(), ''];
    if (answerText) {
      lines.push('## 综合回答（本地 AI）', '', String(answerText).trim(), '');
    }
    lines.push('## 引用来源', '');
    (hits || []).forEach(function (h, idx) {
      lines.push((idx + 1) + '. [[' + String(h.title || '未命名对话') + ']]（' + (h.platform || 'AI') + ' · 相关度 ' + h.score + '）');
      if (h.snippet) lines.push('   > ' + String(h.snippet).replace(/\r?\n/g, ' '));
    });
    return lines.join('\n').trim() + '\n';
  }

  function runRagQuery(query, records, highlights, localAiCfg) {
    var rag = root.ChatSavorLocalRag;
    if (!rag || typeof rag.searchBm25 !== 'function') {
      return Promise.resolve({ ok: false, error: 'BM25 检索模块未加载', hits: [], answer: '', usedAi: false });
    }
    var combined = (Array.isArray(records) ? records : []).slice();
    (Array.isArray(highlights) ? highlights : []).forEach(function (h) {
      if (!h || !h.quote) return;
      combined.push({
        id: 'hl_' + (h.id || Math.random().toString(36).slice(2)),
        title: (h.title || '划词高亮') + '（高亮）',
        platform: h.platform || 'Highlight',
        markdown: h.quote + (h.note ? ('\n批注：' + h.note) : '')
      });
    });
    var hits = rag.searchBm25(query, combined, { limit: 5 });
    var ai = root.ChatSavorLocalAI;
    if (!hits.length || !ai || !localAiCfg || !localAiCfg.enabled || typeof ai.chatCompletion !== 'function') {
      return Promise.resolve({ ok: true, hits: hits, answer: '', usedAi: false });
    }
    var contextText = hits.map(function (h, idx) {
      return '[' + (idx + 1) + '] 标题：' + h.title + '\n内容：' + h.snippet;
    }).join('\n\n');
    var prompt = '请仅基于以下本地知识库片段回答用户问题，并在关键结论后用 [1][2] 标注来源：\n\n' +
      contextText + '\n\n用户问题：' + query;
    return Promise.resolve(ai.chatCompletion(prompt, localAiCfg)).then(function (res) {
      if (res && res.ok && res.text) {
        return { ok: true, hits: hits, answer: res.text, usedAi: true, provider: res.provider || localAiCfg.provider };
      }
      return { ok: true, hits: hits, answer: '', usedAi: false, aiNote: (res && res.error) || '本地 AI 未响应，已展示离线证据卡' };
    }).catch(function () {
      return { ok: true, hits: hits, answer: '', usedAi: false, aiNote: '本地 AI 未连通，已降级为纯离线证据卡' };
    });
  }

  function mount(ctx) {
    ctx = ctx || {};
    var $ = ctx.$ || function (id) { return document.getElementById(id); };
    var fetchRecords = ctx.fetchRecords;
    var loadHighlights = ctx.loadHighlights || function () { return Promise.resolve([]); };
    var getLocalAiConfig = ctx.getLocalAiConfig || function () { return { enabled: false }; };
    var onSaveNote = ctx.onSaveNote || null;
    var onAddToBasket = ctx.onAddToBasket || null;
    var message = ctx.message || function () {};

    var btn = $('ragAskBtn');
    var input = $('ragAskInput');
    var outBox = $('ragAskOutput');
    if (!btn || !input || !outBox) return { ask: function () { return Promise.resolve(); } };

    function renderResult(query, result) {
      outBox.textContent = '';
      outBox.hidden = false;
      if (!result || !result.ok) {
        outBox.textContent = (result && result.error) || '检索失败';
        return;
      }
      if (!result.hits.length) {
        outBox.textContent = '未在本地知识库中找到与「' + query + '」相关的证据片段。';
        return;
      }
      if (result.answer) {
        var ansCard = document.createElement('div');
        ansCard.className = 'rag-answer-card';
        ansCard.style.cssText = 'border:1px solid var(--cs-border);border-left:3px solid #4f46e5;border-radius:8px;padding:10px 12px;margin-bottom:8px;background:var(--cs-bg);';
        var ansTitle = document.createElement('strong');
        ansTitle.textContent = '本地 AI 综合回答（含来源引用）';
        var ansBody = document.createElement('div');
        ansBody.style.cssText = 'white-space:pre-wrap;margin-top:6px;font-size:12.5px;color:var(--cs-text);';
        ansBody.textContent = result.answer;
        ansCard.appendChild(ansTitle);
        ansCard.appendChild(ansBody);
        outBox.appendChild(ansCard);
      } else {
        var modeNote = document.createElement('div');
        modeNote.style.cssText = 'font-size:11.5px;color:var(--cs-muted);margin-bottom:6px;';
        modeNote.textContent = result.aiNote
          ? ('离线证据模式（' + result.aiNote + '）')
          : '纯离线证据模式：以下为 BM25 召回的 Top-' + result.hits.length + ' 相关片段（可在「自动化与本地 AI」按需启用本机模型综合问答）。';
        outBox.appendChild(modeNote);
      }

      result.hits.forEach(function (h, idx) {
        var row = document.createElement('div');
        row.className = 'rag-hit-item';
        row.style.cssText = 'padding:6px 8px;border:1px solid var(--cs-border);border-radius:6px;margin-bottom:4px;font-size:12px;';
        var head = document.createElement('div');
        head.style.cssText = 'font-weight:600;color:var(--cs-text);';
        head.textContent = '[' + (idx + 1) + '] ' + h.title + ' · ' + h.platform + '（BM25 ' + h.score + '）';
        var snip = document.createElement('div');
        snip.style.cssText = 'color:var(--cs-muted);margin-top:3px;';
        snip.textContent = h.snippet || '';
        row.appendChild(head);
        row.appendChild(snip);
        outBox.appendChild(row);
      });

      var actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;';
      var mdPayload = buildEvidenceMarkdown(query, result.hits, result.answer);
      if (typeof onSaveNote === 'function') {
        var saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn secondary rag-save-note-btn';
        saveBtn.textContent = '存为新笔记（含 [[双链]]）';
        saveBtn.addEventListener('click', function () {
          Promise.resolve(onSaveNote({
            title: 'RAG 问答：' + query.slice(0, 32),
            platform: 'LocalRAG',
            markdown: mdPayload,
            tags: ['rag', 'synthesis']
          })).then(function () {
            message('已保存为新笔记并自动挂接 [[来源标题]] 双向链接。');
          });
        });
        actions.appendChild(saveBtn);
      }
      if (typeof onAddToBasket === 'function') {
        var basketBtn = document.createElement('button');
        basketBtn.type = 'button';
        basketBtn.className = 'btn secondary rag-to-basket-btn';
        basketBtn.textContent = '🧺 收入知识篮';
        basketBtn.addEventListener('click', function () {
          Promise.resolve(onAddToBasket({
            title: 'RAG：' + query.slice(0, 30),
            platform: 'LocalRAG',
            markdown: mdPayload
          })).then(function () {
            message('已将问答与引用来源收入默认知识篮。');
          });
        });
        actions.appendChild(basketBtn);
      }
      outBox.appendChild(actions);
    }

    function ask() {
      var q = input.value.trim();
      if (!q) {
        message('请输入想向本地知识库提问的问题。');
        return Promise.resolve();
      }
      btn.disabled = true;
      return new Promise(function (resolve) {
        fetchRecords({}, function (records) {
          Promise.resolve(loadHighlights()).then(function (highlights) {
            return runRagQuery(q, records || [], highlights || [], getLocalAiConfig());
          }).then(function (res) {
            renderResult(q, res);
            resolve(res);
          }).finally(function () {
            btn.disabled = false;
          });
        });
      });
    }

    btn.addEventListener('click', ask);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') ask();
    });

    return { ask: ask };
  }

  root.ChatSavorOptionsRag = {
    buildEvidenceMarkdown: buildEvidenceMarkdown,
    runRagQuery: runRagQuery,
    mount: mount
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
