// ChatSavor v3.6.0 — Offline heuristic chapter splitter for long multi-turn conversations.
// Zero-dependency, zero network calls.
(function (root) {
  'use strict';

  var TOPIC_SHIFT_RE = /^(?:换个话题|下一个问题|另外|顺便问|顺便再问|第二部分|第三部分|接下来(?:聊聊|看看|讨论)|切换一下|by the way|another question|next topic|moving on)/i;

  function tokenizeQuick(text) {
    var s = String(text || '').toLowerCase();
    var set = new Set();
    (s.match(/[a-z][a-z0-9_+-]{1,}/g) || []).forEach(function (t) { set.add(t); });
    var cjk = s.match(/[\u4e00-\u9fff]+/g) || [];
    cjk.forEach(function (run) {
      if (run.length <= 2) { set.add(run); return; }
      for (var i = 0; i < run.length - 1; i++) set.add(run.slice(i, i + 2));
    });
    return set;
  }

  function jaccard(a, b) {
    if (!a.size || !b.size) return 0;
    var overlap = 0;
    a.forEach(function (tok) { if (b.has(tok)) overlap += 1; });
    return overlap / (a.size + b.size - overlap);
  }

  function deriveChapterTitle(firstTurnText, index) {
    var clean = String(firstTurnText || '')
      .replace(/^#+\s*/gm, '')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return '阶段讨论 ' + index;
    var stripped = clean.replace(TOPIC_SHIFT_RE, '').replace(/^[,，、：:\s]+/, '').trim() || clean;
    var firstSentence = stripped.split(/[。！？?!\n]/)[0].trim();
    return (firstSentence || stripped).slice(0, 28);
  }

  function splitIntoChapters(turns, options) {
    var opts = options || {};
    var list = Array.isArray(turns) ? turns.filter(Boolean) : [];
    if (!list.length) return [];
    var simThreshold = typeof opts.similarityThreshold === 'number' ? opts.similarityThreshold : 0.12;
    var minTurnsPerChapter = Math.max(1, Number(opts.minTurnsPerChapter) || 2);

    var chapters = [];
    var current = { index: 1, turns: [], tokenSet: new Set() };

    list.forEach(function (turn, idx) {
      var role = turn.role || 'assistant';
      var text = String(turn.markdown || turn.text || turn.content || '').trim();
      var tok = tokenizeQuick(text);

      var shouldSplit = false;
      if (current.turns.length >= minTurnsPerChapter && role === 'user') {
        if (TOPIC_SHIFT_RE.test(text)) {
          shouldSplit = true;
        } else if (current.tokenSet.size > 0 && tok.size > 0 && jaccard(current.tokenSet, tok) < simThreshold) {
          shouldSplit = true;
        }
      }

      if (shouldSplit) {
        var firstQ = current.turns.find(function (t) { return t.role === 'user'; }) || current.turns[0];
        current.title = deriveChapterTitle(firstQ && (firstQ.markdown || firstQ.text || firstQ.content), current.index);
        chapters.push({ index: current.index, title: current.title, turns: current.turns });
        current = { index: chapters.length + 1, turns: [], tokenSet: new Set() };
      }

      current.turns.push(turn);
      tok.forEach(function (t) { current.tokenSet.add(t); });

      if (idx === list.length - 1) {
        var lastFirstQ = current.turns.find(function (t) { return t.role === 'user'; }) || current.turns[0];
        current.title = deriveChapterTitle(lastFirstQ && (lastFirstQ.markdown || lastFirstQ.text || lastFirstQ.content), current.index);
        chapters.push({ index: current.index, title: current.title, turns: current.turns });
      }
    });

    return chapters;
  }

  function renderChapteredMarkdown(chapters) {
    var list = Array.isArray(chapters) ? chapters : [];
    if (!list.length) return '';
    var lines = ['## 目录', ''];
    list.forEach(function (ch) {
      lines.push('- 第 ' + ch.index + ' 章：' + ch.title);
    });
    lines.push('');
    list.forEach(function (ch) {
      lines.push('---');
      lines.push('');
      lines.push('## 第 ' + ch.index + ' 章：' + ch.title);
      lines.push('');
      (ch.turns || []).forEach(function (t) {
        var label = t.role === 'user' ? '### 👤 User' : '### 🤖 Assistant';
        lines.push(label);
        lines.push('');
        lines.push(String(t.markdown || t.text || t.content || '').trim());
        lines.push('');
      });
    });
    return lines.join('\n').trim();
  }

  root.ChatSavorChapters = {
    splitIntoChapters: splitIntoChapters,
    renderChapteredMarkdown: renderChapteredMarkdown
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
