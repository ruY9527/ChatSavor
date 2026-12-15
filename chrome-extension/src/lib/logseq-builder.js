// ChatSavor — Logseq Native Block-Indented Outliner Exporter (v2.2.0)
// Converts Markdown into Logseq page properties + hierarchical `- ` outliner blocks,
// keeping fenced code blocks, tables, and display math intact inside their parent block.
// Exposed as window.ChatSavorLogseq.
(function() {
  'use strict';

  function stripYamlFrontmatter(md) {
    return String(md || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n+/, '');
  }

  function buildProperties(meta, options) {
    var m = meta || {};
    var opts = options || {};
    var tags = ['ai-chat'];
    if (m.platformId) tags.push(String(m.platformId).toLowerCase());
    if (Array.isArray(opts.customTags)) {
      opts.customTags.forEach(function(t) {
        var clean = String(t || '').trim();
        if (clean && tags.indexOf(clean) === -1) tags.push(clean);
      });
    }
    var lines = [];
    if (m.title) lines.push('title:: ' + String(m.title).replace(/\r?\n/g, ' ').trim());
    if (m.platform) lines.push('platform:: ' + String(m.platform).trim());
    if (m.url) lines.push('source:: ' + String(m.url).trim());
    if (m.datetime || m.date) lines.push('exported:: ' + String(m.datetime || m.date).trim());
    lines.push('tags:: ' + tags.join(', '));
    return lines.join('\n');
  }

  function indentStr(depth) {
    return depth > 0 ? '\t'.repeat(depth) : '';
  }

  function toLogseqOutline(markdown, meta, options) {
    options = options || {};
    var body = stripYamlFrontmatter(markdown).replace(/\r\n?/g, '\n').trim();
    var out = [];
    if (options.includeProperties !== false) {
      out.push(buildProperties(meta, options));
      out.push('');
    }
    if (!body) return out.join('\n');

    var lines = body.split('\n');
    var headingStack = []; // stack of heading levels (1..6)
    var i = 0;

    function contentDepth() {
      return headingStack.length;
    }

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      // Horizontal rule: skip standalone dividers in outliner
      if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { i++; continue; }

      // Empty heading line (e.g. "# "): skip safely instead of crashing paragraph loop
      if (/^ {0,3}#{1,6}\s*$/.test(line)) { i++; continue; }

      // Heading: adjusts hierarchy stack
      var hm = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
      if (hm) {
        var lvl = hm[1].length;
        while (headingStack.length && headingStack[headingStack.length - 1] >= lvl) {
          headingStack.pop();
        }
        var d = headingStack.length;
        out.push(indentStr(d) + '- ' + hm[1] + ' ' + hm[2].trim());
        headingStack.push(lvl);
        i++;
        continue;
      }

      // Fenced code block: keep entire block inside one Logseq bullet
      var fm = /^ {0,3}(`{3,})([^`]*)$/.exec(line) || /^ {0,3}(~{3,})(.*)$/.exec(line);
      if (fm) {
        var fence = fm[1];
        var dCode = contentDepth();
        var blockLines = [line];
        i++;
        while (i < lines.length) {
          blockLines.push(lines[i]);
          if (new RegExp('^ {0,3}' + fence[0] + '{' + fence.length + ',}\\s*$').test(lines[i])) { i++; break; }
          i++;
        }
        var pad = indentStr(dCode) + '  ';
        out.push(indentStr(dCode) + '- ' + blockLines[0]);
        for (var k = 1; k < blockLines.length; k++) {
          out.push(pad + blockLines[k]);
        }
        continue;
      }

      // Display math block $$ ... $$
      if (/^ {0,3}\$\$\s*$/.test(line)) {
        var dMath = contentDepth();
        var mathLines = [line];
        i++;
        while (i < lines.length) {
          mathLines.push(lines[i]);
          if (/^ {0,3}\$\$\s*$/.test(lines[i])) { i++; break; }
          i++;
        }
        var padMath = indentStr(dMath) + '  ';
        out.push(indentStr(dMath) + '- ' + mathLines[0]);
        for (var km = 1; km < mathLines.length; km++) {
          out.push(padMath + mathLines[km]);
        }
        continue;
      }

      // Markdown list item: preserve relative list nesting under current heading
      var lm = /^(\s*)(?:[-+*]|\d+\.)\s+(.*)$/.exec(line);
      if (lm) {
        var extra = Math.floor(lm[1].replace(/\t/g, '  ').length / 2);
        out.push(indentStr(contentDepth() + extra) + '- ' + lm[2].trim());
        i++;
        continue;
      }

      // Markdown table: keep consecutive table lines in one block
      if (/^\s*\|.*\|\s*$/.test(line)) {
        var dTbl = contentDepth();
        var tblLines = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          tblLines.push(lines[i].trim());
          i++;
        }
        var padTbl = indentStr(dTbl) + '  ';
        out.push(indentStr(dTbl) + '- ' + tblLines[0]);
        for (var kt = 1; kt < tblLines.length; kt++) out.push(padTbl + tblLines[kt]);
        continue;
      }

      // Regular paragraph or blockquote
      var dPara = contentDepth();
      var paraLines = [];
      while (i < lines.length && lines[i].trim() &&
        !/^ {0,3}(?:#{1,6}\s|`{3,}|~{3,}|\$\$\s*$|(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(lines[i]) &&
        !/^(\s*)(?:[-+*]|\d+\.)\s+/.test(lines[i]) &&
        !/^\s*\|.*\|\s*$/.test(lines[i])) {
        paraLines.push(lines[i]);
        i++;
      }
      if (!paraLines.length) { i++; continue; }
      var padP = indentStr(dPara) + '  ';
      out.push(indentStr(dPara) + '- ' + paraLines[0].trim());
      for (var kp = 1; kp < paraLines.length; kp++) out.push(padP + paraLines[kp]);
    }

    return out.join('\n').trimEnd() + '\n';
  }

  var api = {
    buildProperties: buildProperties,
    toLogseqOutline: toLogseqOutline,
  };

  if (typeof window !== 'undefined') window.ChatSavorLogseq = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorLogseq = api;
})();
