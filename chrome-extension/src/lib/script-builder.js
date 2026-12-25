// ChatSavor v3.7.0 — Offline podcast/voiceover script & SRT subtitle exporter.
// Zero-dependency, zero network calls.
(function (root) {
  'use strict';

  function stripMarkdownForSpeech(md) {
    return String(md || '')
      .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, '（此处省略代码示例）')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^>\s*/gm, '')
      .replace(/^#+\s*/gm, '')
      .replace(/[*_~]+/g, '')
      .replace(/\s*\n+\s*/g, '。')
      .replace(/。{2,}/g, '。')
      .trim();
  }

  function formatSrtTime(totalSeconds) {
    var sec = Math.max(0, Number(totalSeconds) || 0);
    var ms = Math.round((sec - Math.floor(sec)) * 1000);
    var whole = Math.floor(sec);
    var h = Math.floor(whole / 3600);
    var m = Math.floor((whole % 3600) / 60);
    var s = whole % 60;
    return String(h).padStart(2, '0') + ':' +
      String(m).padStart(2, '0') + ':' +
      String(s).padStart(2, '0') + ',' +
      String(ms % 1000).padStart(3, '0');
  }

  function splitSentences(text, maxChars) {
    var limit = Math.max(12, Number(maxChars) || 26);
    var rawParts = String(text || '').split(/(?<=[。！？；!?;\n])/);
    var out = [];
    rawParts.forEach(function (part) {
      var s = part.trim();
      if (!s) return;
      while (s.length > limit) {
        out.push(s.slice(0, limit).trim());
        s = s.slice(limit).trim();
      }
      if (s) out.push(s);
    });
    return out;
  }

  function toPodcastScript(turns, options) {
    var opts = options || {};
    var hostLabel = String(opts.hostLabel || '主持');
    var guestLabel = String(opts.guestLabel || '嘉宾');
    var list = Array.isArray(turns) ? turns : [{ role: 'assistant', markdown: String(turns || '') }];
    var lines = ['# AI 对话口播稿', ''];
    list.forEach(function (t) {
      if (!t) return;
      var speech = stripMarkdownForSpeech(t.markdown || t.text || t.content || '');
      if (!speech) return;
      var speaker = t.role === 'user' ? hostLabel : guestLabel;
      lines.push('**' + speaker + '：** ' + speech);
      lines.push('');
    });
    return lines.join('\n').trim();
  }

  function toSrtSubtitles(text, options) {
    var opts = options || {};
    var charsPerSec = Math.max(1, Number(opts.charsPerSec) || 4.2);
    var maxChars = Math.max(12, Number(opts.maxChars) || 26);
    var clean = stripMarkdownForSpeech(text);
    var chunks = splitSentences(clean, maxChars);
    var cursor = 0;
    var blocks = [];

    chunks.forEach(function (line, idx) {
      var dur = Math.max(1.2, line.length / charsPerSec);
      var start = cursor;
      var end = cursor + dur;
      cursor = end + 0.15;
      blocks.push([
        String(idx + 1),
        formatSrtTime(start) + ' --> ' + formatSrtTime(end),
        line
      ].join('\n'));
    });

    return blocks.join('\n\n');
  }

  function formatVttTime(totalSeconds) {
    return formatSrtTime(totalSeconds).replace(',', '.');
  }

  function toVttSubtitles(text, options) {
    var srt = toSrtSubtitles(text, options);
    if (!srt) return 'WEBVTT';
    var cues = srt.split('\n\n').map(function (block) {
      var lines = block.split('\n');
      if (lines.length < 2) return block;
      var timeLine = lines[1].replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      return [timeLine].concat(lines.slice(2)).join('\n');
    });
    return 'WEBVTT\n\n' + cues.join('\n\n');
  }

  root.ChatSavorScriptBuilder = {
    stripMarkdownForSpeech: stripMarkdownForSpeech,
    formatSrtTime: formatSrtTime,
    formatVttTime: formatVttTime,
    toPodcastScript: toPodcastScript,
    toSrtSubtitles: toSrtSubtitles,
    toVttSubtitles: toVttSubtitles
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
