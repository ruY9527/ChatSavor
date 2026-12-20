// Offline Anki flashcard builder (TSV Basic & Cloze formats).
// Converts inline/block LaTeX delimiters to Anki-compatible \(...\) / \[...\].
(function (root) {
  'use strict';

  function convertMathForAnki(text) {
    var input = String(text || '');
    var lines = input.split('\n');
    var inFence = false;
    return lines.map(function (line) {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      // Preserve inline code spans while converting math outside code.
      var parts = line.split(/(`[^`\n]+`)/g);
      return parts.map(function (part) {
        if (part.startsWith('`') && part.endsWith('`')) return part;
        var out = part.replace(/\$\$([^$]+)\$\$/g, function (_, expr) {
          return '\\[' + expr.trim() + '\\]';
        });
        out = out.replace(/\$([^$\n]+)\$/g, function (_, expr) {
          return '\\(' + expr.trim() + '\\)';
        });
        return out;
      }).join('');
    }).join('\n');
  }

  function escapeTsvField(value) {
    return String(value == null ? '' : value)
      .replace(/\r?\n/g, '<br>')
      .replace(/\t/g, '    ')
      .trim();
  }

  function normalizeTag(raw) {
    return String(raw || '')
      .trim()
      .replace(/\s+/g, '_')
      .replace(/[^\w\u4e00-\u9fa5_\-:]/g, '');
  }

  function buildTagString(tags) {
    var list = Array.isArray(tags) ? tags : String(tags || '').split(/[,\s]+/);
    var seen = {};
    var out = [];
    list.forEach(function (t) {
      var clean = normalizeTag(t);
      if (!clean || seen[clean]) return;
      seen[clean] = true;
      out.push(clean);
    });
    return out.join(' ');
  }

  function buildFromQaPairs(pairs, options) {
    var opts = options || {};
    var mode = opts.mode === 'cloze' ? 'cloze' : 'basic';
    var baseTags = Array.isArray(opts.tags) ? opts.tags : ['chatsavor'];
    var rows = [];

    (pairs || []).forEach(function (pair) {
      if (!pair) return;
      var q = convertMathForAnki(pair.question || '').trim();
      var a = convertMathForAnki(pair.answer || pair.markdown || '').trim();
      if (!q && !a) return;
      var tags = buildTagString(baseTags.concat(pair.platform ? [pair.platform] : [], pair.tags || []));
      if (mode === 'cloze') {
        var text = (q ? '**Q:** ' + q + '\n' : '') + '**A:** {{c1::' + (a || q) + '}}';
        rows.push([escapeTsvField(text), escapeTsvField(pair.note || ''), tags].join('\t'));
      } else {
        rows.push([escapeTsvField(q || '回顾要点'), escapeTsvField(a), tags].join('\t'));
      }
    });

    var header = [
      '#separator:tab',
      '#html:true',
      '#tags column:3'
    ];
    return {
      mode: mode,
      count: rows.length,
      tsv: header.concat(rows).join('\n'),
      filename: (opts.basename || 'chatsavor-anki') + '_' + mode + '.tsv'
    };
  }

  function buildFromHighlights(highlights, options) {
    var opts = options || {};
    var mode = opts.mode === 'basic' ? 'basic' : 'cloze';
    var pairs = (highlights || []).map(function (h) {
      var text = h && (h.text || h.quote || '');
      var note = h && (h.note || h.comment || '');
      var prompt = note ? ('批注提示：' + note) : '请回忆该高亮金句的核心内容';
      return {
        question: prompt,
        answer: text,
        note: h && h.sourceTitle ? ('来源：' + h.sourceTitle) : '',
        platform: h && h.platform || '',
        tags: ['highlight']
      };
    });
    return buildFromQaPairs(pairs, Object.assign({}, opts, { mode: mode, basename: opts.basename || 'chatsavor-highlights' }));
  }

  root.ChatSavorAnki = {
    convertMathForAnki: convertMathForAnki,
    escapeTsvField: escapeTsvField,
    buildFromQaPairs: buildFromQaPairs,
    buildFromHighlights: buildFromHighlights
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
