// ChatSavor — Cross-Platform Context Handoff builder (v2.3-C).
// Exposed as globalThis.ChatSavorHandoff.
// Packs conversation turns or highlights into a structured handoff prompt,
// optionally redacts sensitive data, and hands off via one-shot session token.
(function() {
  'use strict';

  var TARGET_PLATFORMS = [
    {
      id: 'chatgpt',
      label: 'ChatGPT',
      url: 'https://chatgpt.com/',
      hosts: ['chatgpt.com', 'chat.openai.com'],
      selectors: ['#prompt-textarea', 'div[contenteditable="true"][id="prompt-textarea"]', 'textarea[data-id]'],
    },
    {
      id: 'claude',
      label: 'Claude',
      url: 'https://claude.ai/new',
      hosts: ['claude.ai'],
      selectors: ['div.ProseMirror[contenteditable="true"]', '[contenteditable="true"][data-placeholder]', '[contenteditable="true"]'],
    },
    {
      id: 'deepseek',
      label: 'DeepSeek',
      url: 'https://chat.deepseek.com/',
      hosts: ['deepseek.com'],
      selectors: ['textarea#chat-input', 'textarea[placeholder]', 'textarea'],
    },
    {
      id: 'gemini',
      label: 'Gemini',
      url: 'https://gemini.google.com/app',
      hosts: ['gemini.google.com'],
      selectors: ['rich-textarea [contenteditable="true"]', '.ql-editor[contenteditable="true"]', '[contenteditable="true"]'],
    },
    {
      id: 'kimi',
      label: 'Kimi',
      url: 'https://kimi.com/',
      hosts: ['kimi.com', 'kimi.moonshot.cn'],
      selectors: ['[contenteditable="true"][data-lexical-editor]', 'div[contenteditable="true"]', 'textarea'],
    },
    {
      id: 'doubao',
      label: '豆包',
      url: 'https://www.doubao.com/chat/',
      hosts: ['doubao.com'],
      selectors: ['textarea[data-testid="chat_input_input"]', '[contenteditable="true"]', 'textarea'],
    },
    {
      id: 'perplexity',
      label: 'Perplexity',
      url: 'https://www.perplexity.ai/',
      hosts: ['perplexity.ai'],
      selectors: ['textarea[placeholder]', '[contenteditable="true"]', 'textarea'],
    },
    {
      id: 'grok',
      label: 'Grok',
      url: 'https://grok.com/',
      hosts: ['grok.com', 'x.com'],
      selectors: ['textarea', '[contenteditable="true"]'],
    },
    {
      id: 'qwen',
      label: 'Qwen',
      url: 'https://chat.qwen.ai/',
      hosts: ['qwen.ai'],
      selectors: ['textarea#chat-input', 'textarea', '[contenteditable="true"]'],
    },
    {
      id: 'tongyi',
      label: '通义千问',
      url: 'https://tongyi.aliyun.com/qianwen/',
      hosts: ['tongyi.aliyun.com'],
      selectors: ['textarea', '[contenteditable="true"]'],
    },
  ];

  var MAX_RECOMMENDED_CHARS = 30000;

  function listTargets() {
    return TARGET_PLATFORMS.map(function(p) {
      return { id: p.id, label: p.label, url: p.url, hosts: p.hosts.slice(), selectors: p.selectors.slice() };
    });
  }

  function findTarget(idOrHost) {
    var needle = String(idOrHost || '').trim().toLowerCase();
    for (var i = 0; i < TARGET_PLATFORMS.length; i++) {
      var p = TARGET_PLATFORMS[i];
      if (p.id === needle) return p;
      for (var j = 0; j < p.hosts.length; j++) {
        if (needle === p.hosts[j] || needle.endsWith('.' + p.hosts[j])) return p;
      }
    }
    return null;
  }

  function estimateTokens(text) {
    var s = String(text || '');
    if (!s) return 0;
    var cjkCount = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code >= 0x4E00 && code <= 0x9FFF) cjkCount++;
    }
    var nonCjk = Math.max(0, s.length - cjkCount);
    return Math.ceil(cjkCount / 1.5 + nonCjk / 4);
  }

  function normalizeTurn(turn) {
    if (!turn) return null;
    var q = String(turn.question || turn.user || '').trim();
    var a = String(turn.answer || turn.markdown || turn.text || '').trim();
    if (!q && !a) return null;
    return { question: q, answer: a, selected: !!turn.selected };
  }

  function selectTurns(payload, strategy, recentN) {
    var data = payload || {};
    var allTurns = Array.isArray(data.turns)
      ? data.turns.map(normalizeTurn).filter(Boolean)
      : [];
    if (!allTurns.length && (data.markdown || data.answer || data.question)) {
      var single = normalizeTurn({ question: data.question, answer: data.answer || data.markdown });
      if (single) allTurns = [single];
    }

    if (strategy === 'highlights') {
      var hs = Array.isArray(data.highlights) ? data.highlights : [];
      return hs.map(function(h) {
        if (typeof h === 'string') return { question: '', answer: h.trim() };
        var parts = [];
        if (h.quote || h.text) parts.push('> ' + String(h.quote || h.text).trim());
        if (h.note) parts.push('批注：' + String(h.note).trim());
        return {
          question: String(h.question || '').trim(),
          answer: parts.join('\n').trim(),
        };
      }).filter(function(t) { return t.answer || t.question; });
    }

    if (strategy === 'selected') {
      var picked = allTurns.filter(function(t) { return t.selected; });
      return picked.length ? picked : allTurns;
    }

    if (strategy === 'all') {
      return allTurns;
    }

    // Default: recent-n
    var n = Math.max(1, Math.min(20, Number(recentN) || 4));
    return allTurns.slice(-n);
  }

  function buildPrompt(payload, options) {
    var data = payload || {};
    var opts = options || {};
    var strategy = opts.strategy || 'recent-n';
    var lang = opts.lang === 'en' ? 'en' : 'zh';
    var sourcePlatform = String(data.sourcePlatform || data.platform || 'AI').trim();
    var title = String(data.title || (lang === 'en' ? 'Untitled Conversation' : '未命名对话')).trim();
    var instruction = String(opts.instruction || '').trim();
    var turns = selectTurns(data, strategy, opts.recentN);

    var blocks = turns.map(function(t, idx) {
      var lines = [];
      lines.push(lang === 'en' ? ('#### Turn ' + (idx + 1)) : ('#### 第 ' + (idx + 1) + ' 轮'));
      if (t.question) {
        lines.push((lang === 'en' ? '**User**: ' : '**用户**：') + t.question);
      }
      if (t.answer) {
        lines.push((lang === 'en' ? '**Previous Assistant**: ' : '**原助手回复**：') + t.answer);
      }
      return lines.join('\n');
    });

    var header;
    var tail;
    if (lang === 'en') {
      header = [
        'You are continuing a conversation from [' + sourcePlatform + ']. Read the history below without repeating prior conclusions, then address my new prompt at the end.',
        '',
        '### Topic',
        title,
        '',
        '### History (' + turns.length + ' turn' + (turns.length === 1 ? '' : 's') + ')',
      ].join('\n');
      tail = [
        '---',
        '### Next step:',
        instruction || '(Please enter your next question or instruction here)',
      ].join('\n');
    } else {
      header = [
        '你正在接手一场来自【' + sourcePlatform + '】的延续对话，请先阅读以下历史上下文，不要重复已有结论，准备好后等待或直接回答我末尾的新问题。',
        '',
        '### 对话主题',
        title,
        '',
        '### 历史上下文（共 ' + turns.length + ' 轮）',
      ].join('\n');
      tail = [
        '---',
        '### 接下来我希望你：',
        instruction || '（请在此补充你的下一个问题或指令）',
      ].join('\n');
    }

    var text = header + '\n' + (blocks.length ? blocks.join('\n\n') : '') + '\n\n' + tail;
    var redactedCount = 0;

    if (opts.redact) {
      var redactor = globalThis.ChatSavorRedactor;
      if (redactor && typeof redactor.redact === 'function') {
        var r = redactor.redact(text, opts.redactConfig || {});
        if (r && typeof r.text === 'string') {
          text = r.text;
          redactedCount = Number(r.count || (r.stats && r.stats.total) || 0);
        }
      }
    }

    var charCount = text.length;
    return {
      text: text,
      turnCount: turns.length,
      strategy: strategy,
      charCount: charCount,
      estimatedTokens: estimateTokens(text),
      redactedCount: redactedCount,
      truncatedWarning: charCount > MAX_RECOMMENDED_CHARS,
    };
  }

  function startHandoff(targetId, promptText, meta) {
    var target = findTarget(targetId);
    if (!target) {
      return Promise.resolve({ ok: false, error: 'Unsupported target platform: ' + targetId });
    }
    var m = meta || {};
    if (typeof chrome === 'undefined' || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') {
      return Promise.resolve({ ok: false, error: 'chrome.runtime.sendMessage unavailable' });
    }
    return new Promise(function(resolve) {
      try {
        chrome.runtime.sendMessage({
          type: 'CHATSAVOR_START_HANDOFF',
          payload: {
            targetPlatform: target.id,
            targetLabel: target.label,
            targetUrl: target.url,
            promptText: String(promptText || ''),
            sourcePlatform: String(m.sourcePlatform || 'AI'),
            turnCount: Number(m.turnCount || 0),
            title: String(m.title || ''),
          },
        }, function(res) {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(res || { ok: false, error: 'No response' });
          }
        });
      } catch (err) {
        resolve({ ok: false, error: String(err && err.message || err) });
      }
    });
  }

  globalThis.ChatSavorHandoff = {
    listTargets: listTargets,
    findTarget: findTarget,
    estimateTokens: estimateTokens,
    selectTurns: selectTurns,
    buildPrompt: buildPrompt,
    startHandoff: startHandoff,
    MAX_RECOMMENDED_CHARS: MAX_RECOMMENDED_CHARS,
  };
})();
