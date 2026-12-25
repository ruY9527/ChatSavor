// ChatSavor v3.2.0 — Smart Clean Copy & Note-App presets (Notion / Feishu / Yuque).
// Pure local rules, zero LLM/network calls, preserves fenced code blocks untouched.
(function (root) {
  'use strict';

  var LEADING_FLUFF_RES = [
    /^(?:好的[！!，,。.\s]*|当然(?:可以)?[！!，,。.\s]*|没问题[！!，,。.\s]*|好问题[！!，,。.\s]*|非常好的问题[！!，,。.\s]*)/i,
    /^(?:以下是|下面(?:是|为你|为您)|我来为你|让我为你|针对你的问题)[^\n]{0,30}[:：。！!]?\s*$/i,
    /^(?:sure[!,.\s]+|great question[!,.\s]+|certainly[!,.\s]+|of course[!,.\s]+|here(?:'s| is)\s+(?:a|the|an|what)[^\n]{0,40}[:.]?\s*$)/i
  ];

  var TRAILING_FLUFF_RES = [
    /^(?:如果你(?:还|有)[^\n]{0,40}(?:告诉我|随时问|继续问|提问)|希望(?:这|以上|上述)(?:对你有帮助|能帮到你|对你有所帮助)|如需进一步[^\n]{0,40}|有任何问题[^\n]{0,30}(?:欢迎|随时))[^\n]*$/i,
    /^(?:let me know if you|hope this helps|if you have any (?:further )?questions|feel free to ask)[^\n]*$/i
  ];

  function splitByFences(markdown) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var segments = [];
    var buf = [];
    var inFence = false;
    lines.forEach(function (line) {
      if (/^ {0,3}(`{3,}|~{3,})/.test(line)) {
        if (!inFence) {
          if (buf.length) { segments.push({ isCode: false, text: buf.join('\n') }); buf = []; }
          inFence = true;
          buf.push(line);
        } else {
          buf.push(line);
          segments.push({ isCode: true, text: buf.join('\n') });
          buf = [];
          inFence = false;
        }
        return;
      }
      buf.push(line);
    });
    if (buf.length) segments.push({ isCode: inFence, text: buf.join('\n') });
    return segments;
  }

  function stripFluff(markdown) {
    var segments = splitByFences(markdown);
    if (!segments.length) return { text: '', removedLines: 0 };
    var removedLines = 0;

    // Trim leading fluff only from the first non-code segment if it starts the document.
    if (!segments[0].isCode) {
      var headLines = segments[0].text.split('\n');
      while (headLines.length) {
        var first = headLines[0].trim();
        if (!first) { headLines.shift(); continue; }
        var matchedHead = LEADING_FLUFF_RES.some(function (re) { return re.test(first); });
        if (!matchedHead) break;
        headLines.shift();
        removedLines += 1;
      }
      segments[0].text = headLines.join('\n');
    }

    // Trim trailing fluff only from the last non-code segment if it ends the document.
    var lastIdx = segments.length - 1;
    if (!segments[lastIdx].isCode) {
      var tailLines = segments[lastIdx].text.split('\n');
      while (tailLines.length) {
        var last = tailLines[tailLines.length - 1].trim();
        if (!last) { tailLines.pop(); continue; }
        var matchedTail = TRAILING_FLUFF_RES.some(function (re) { return re.test(last); });
        if (!matchedTail) break;
        tailLines.pop();
        removedLines += 1;
      }
      segments[lastIdx].text = tailLines.join('\n');
    }

    // Collapse 3+ consecutive blank lines outside code blocks.
    var joined = segments.map(function (seg) {
      if (seg.isCode) return seg.text;
      return seg.text.replace(/\n{3,}/g, '\n\n');
    }).join('\n').trim();

    return { text: joined, removedLines: removedLines };
  }

  function normalizeObsidianCallouts(md, style) {
    return splitByFences(md).map(function (seg) {
      if (seg.isCode) return seg.text;
      if (style === 'feishu') {
        return seg.text.replace(/^>\s*\[!(question|note|tip|warning|abstract|info)\][+-]?\s*(.*)$/gim, function (_, type, title) {
          var label = title ? title.trim() : type.toUpperCase();
          return '> **' + label + '**';
        });
      }
      if (style === 'yuque') {
        return seg.text.replace(/^>\s*\[!(question|note|tip|warning|abstract|info)\][+-]?\s*(.*)$/gim, function (_, type, title) {
          var label = title ? title.trim() : type.toUpperCase();
          return '**' + label + '：**';
        });
      }
      return seg.text;
    }).join('\n');
  }

  function formatForNoteApp(markdown, target) {
    var mode = String(target || 'plain').toLowerCase();
    var text = String(markdown || '');
    if (mode === 'notion') {
      // Notion prefers clean \[...\] or $$...$$ block math and standard callout quotes.
      return normalizeObsidianCallouts(text, 'feishu')
        .replace(/\\\[([\s\S]*?)\\\]/g, function (_, expr) { return '$$\n' + expr.trim() + '\n$$'; })
        .replace(/\\\((.+?)\\\)/g, function (_, expr) { return '$' + expr.trim() + '$'; });
    }
    if (mode === 'feishu') {
      // Feishu handles bold blockquotes cleanly and dislikes raw Obsidian callout syntax.
      return normalizeObsidianCallouts(text, 'feishu');
    }
    if (mode === 'yuque') {
      // Yuque handles flat bold headers better than nested callout markers.
      return normalizeObsidianCallouts(text, 'yuque');
    }
    return text;
  }

  function cleanAndFormat(markdown, options) {
    var opts = options || {};
    var cleaned = opts.stripFluff === false
      ? { text: String(markdown || '').trim(), removedLines: 0 }
      : stripFluff(markdown);
    var formatted = formatForNoteApp(cleaned.text, opts.target || 'plain');
    return {
      text: formatted.trim(),
      removedLines: cleaned.removedLines,
      target: String(opts.target || 'plain').toLowerCase()
    };
  }

  root.ChatSavorCleanCopy = {
    stripFluff: stripFluff,
    formatForNoteApp: formatForNoteApp,
    cleanAndFormat: cleanAndFormat
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
