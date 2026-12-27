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
      url: 'https://www.qianwen.com/',
      hosts: ['qianwen.com', 'www.qianwen.com', 'tongyi.aliyun.com'],
      selectors: ['textarea', '[contenteditable="true"]'],
    },
    {
      id: 'chatglm',
      label: '智谱清言',
      url: 'https://chatglm.cn/',
      hosts: ['chatglm.cn'],
      selectors: ['textarea', '[contenteditable="true"]'],
    },
    {
      id: 'yuanbao',
      label: '腾讯元宝',
      url: 'https://yuanbao.tencent.com/',
      hosts: ['yuanbao.tencent.com'],
      selectors: ['[contenteditable="true"]', 'textarea'],
    },
    {
      id: 'metaso',
      label: '秘塔 AI',
      url: 'https://metaso.cn/',
      hosts: ['metaso.cn'],
      selectors: ['textarea', '[contenteditable="true"]'],
    },
    {
      id: 'yiyan',
      label: '文心一言',
      url: 'https://yiyan.baidu.com/',
      hosts: ['yiyan.baidu.com'],
      selectors: ['[contenteditable="true"]', 'textarea'],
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

  function cleanHandoffText(text) {
    var out = String(text || '');
    // Protect fenced code blocks while stripping decorative logo/icon markdown images and extra blank lines.
    var blocks = [];
    out = out.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, function(match) {
      var idx = blocks.length;
      blocks.push(match);
      return '\u0000CS_CODE_' + idx + '\u0000';
    });
    out = out.replace(/!\[(logo|icon|avatar|badge|favicon|emoji)\]\((?:https?:\/\/[^\s)]+)\)/gi, '');
    out = out.replace(/^[ \t]+$/gm, '');
    out = out.replace(/\n{3,}/g, '\n\n');
    out = out.replace(/^\s+|\s+$/g, '');
    out = out.replace(/\u0000CS_CODE_(\d+)\u0000/g, function(_, idx) {
      return blocks[Number(idx)] || '';
    });
    var cleanApi = globalThis.ChatSavorCleanCopy;
    if (cleanApi && typeof cleanApi.cleanAndFormat === 'function') {
      try {
        var cleaned = cleanApi.cleanAndFormat(out, { target: 'plain', stripFluff: true });
        if (cleaned && typeof cleaned.text === 'string' && cleaned.text.trim()) {
          out = cleaned.text.trim();
        }
      } catch (ignored) {}
    }
    return out;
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
      if (turns.length > 1) {
        lines.push(lang === 'en' ? ('#### Turn ' + (idx + 1)) : ('#### 第 ' + (idx + 1) + ' 轮'));
      }
      var cleanQ = cleanHandoffText(t.question);
      var cleanA = cleanHandoffText(t.answer);
      if (cleanQ) {
        lines.push((lang === 'en' ? '**User**: ' : '**问题**：') + cleanQ);
      }
      if (cleanA) {
        lines.push((lang === 'en' ? '**Previous Assistant**:\n' : '**已有回答**：\n') + cleanA);
      }
      return lines.join('\n\n');
    }).filter(Boolean);

    var header;
    var tail;
    if (lang === 'en') {
      header = [
        '### Context Handoff',
        '> **Source**: ' + sourcePlatform + ' | **Topic**: ' + title + ' | **Turns**: ' + turns.length,
        '',
        'Please read the context below carefully without repeating conclusions already covered, then address my next request at the end.',
        '',
        '---',
      ].join('\n');
      tail = [
        '---',
        '### Next Request',
        instruction || '(Type your follow-up question or instruction here)',
      ].join('\n');
    } else {
      header = [
        '### 跨平台接力上下文',
        '> **来源**：' + sourcePlatform + ' ｜ **主题**：' + title + ' ｜ **轮数**：' + turns.length + ' 轮',
        '',
        '请先阅读下方已有上下文，**不要重复已有结论**，直接基于这些信息回答我末尾的新需求。',
        '',
        '---',
      ].join('\n');
      tail = [
        '---',
        '### 我的新需求',
        instruction || '（在这里输入你要继续追问的问题或指令）',
      ].join('\n');
    }

    var text = header + '\n\n' + (blocks.length ? blocks.join('\n\n---\n\n') : '') + '\n\n' + tail;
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

  function buildFilename(title, sourcePlatform) {
    var raw = (String(title || '').trim() || (String(sourcePlatform || 'AI').trim() + '-handoff')).replace(/\.md$/i, '');
    var safe = raw
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
      .replace(/\s+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[._\s]+|[._\s]+$/g, '')
      .slice(0, 64);
    if (!safe) safe = 'chatsavor_handoff';
    return safe + '.md';
  }

  function startHandoff(targetId, promptText, meta) {
    var target = findTarget(targetId);
    if (!target) {
      return Promise.resolve({ ok: false, error: 'Unsupported target platform: ' + targetId });
    }
    var m = meta || {};
    var mode = m.mode === 'file' ? 'file' : 'text';
    var filename = m.filename ? String(m.filename) : buildFilename(m.title, m.sourcePlatform);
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
            targetHosts: Array.isArray(target.hosts) ? target.hosts.slice() : [],
            promptText: String(promptText || ''),
            sourcePlatform: String(m.sourcePlatform || 'AI'),
            turnCount: Number(m.turnCount || 0),
            title: String(m.title || ''),
            mode: mode,
            filename: filename,
            fileInstruction: String(m.fileInstruction || ''),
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

  var FILE_UPLOAD_SUPPORT = {
    gemini: 'verified',
    doubao: 'verified',
    tongyi: 'verified',
    qwen: 'verified',
    chatgpt: 'experimental',
    claude: 'experimental',
    deepseek: 'experimental',
    kimi: 'experimental',
    grok: 'experimental',
    yuanbao: 'experimental',
    chatglm: 'experimental',
    perplexity: 'fallback',
    metaso: 'fallback',
  };

  function getFileUploadSupport(targetId) {
    var key = String(targetId || '').toLowerCase();
    var level = FILE_UPLOAD_SUPPORT[key] || 'fallback';
    if (level === 'verified') {
      return { level: 'verified', label: '已验证自动上传 .md', autoUpload: true };
    }
    if (level === 'experimental') {
      return { level: 'experimental', label: '实验性自动上传（失败自动降级为下载）', autoUpload: true };
    }
    return { level: 'fallback', label: '自动降级为下载 .md + 粘贴提示', autoUpload: false };
  }

  function buildAttachmentMarkdown(payload, options) {
    var opts = options || {};
    var includeQuestion = opts.includeQuestion === true;
    var turns = selectTurns(payload, opts.strategy || 'recent-n', opts.recentN);
    var parts = turns.map(function(t, idx) {
      var seg = [];
      if (turns.length > 1) {
        seg.push('## 第 ' + (idx + 1) + ' 轮');
      }
      if (includeQuestion && t.question) {
        seg.push('**问题**：' + String(t.question).trim());
      }
      if (t.answer) {
        seg.push(String(t.answer).trim());
      }
      return seg.join('\n\n');
    }).filter(Boolean);
    return parts.join('\n\n---\n\n');
  }

  globalThis.ChatSavorHandoff = {
    listTargets: listTargets,
    findTarget: findTarget,
    estimateTokens: estimateTokens,
    selectTurns: selectTurns,
    buildPrompt: buildPrompt,
    buildFilename: buildFilename,
    buildAttachmentMarkdown: buildAttachmentMarkdown,
    getFileUploadSupport: getFileUploadSupport,
    FILE_UPLOAD_SUPPORT: FILE_UPLOAD_SUPPORT,
    startHandoff: startHandoff,
    MAX_RECOMMENDED_CHARS: MAX_RECOMMENDED_CHARS,
  };
})();
