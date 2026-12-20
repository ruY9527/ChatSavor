// Developer Engineering Hub:
// - Multi-turn code evolution merger (latest version per file + revision history)
// - Project tree renderer
// - Pure JS unified diff (.patch) generator
// - Engineering document templates (ADR / ISSUE / PR_SUMMARY / CONTEXT)
// - Token composition estimator (prose / code / math / cot / question)
// Zero-dependency, 100% local offline.
(function (root) {
  'use strict';

  var EXT_MAP = {
    js: 'js', javascript: 'js', jsx: 'jsx', mjs: 'mjs', cjs: 'cjs',
    ts: 'ts', typescript: 'ts', tsx: 'tsx',
    py: 'py', python: 'py',
    sh: 'sh', bash: 'sh', shell: 'sh', zsh: 'sh',
    json: 'json', yaml: 'yml', yml: 'yml', toml: 'toml',
    html: 'html', css: 'css', scss: 'scss', sql: 'sql',
    md: 'md', markdown: 'md', go: 'go', rs: 'rs', rust: 'rs',
    java: 'java', kt: 'kt', cpp: 'cpp', c: 'c', cs: 'cs'
  };

  function sanitizeRelPath(raw) {
    var s = String(raw || '').replace(/\\/g, '/').replace(/^["']|["']$/g, '').trim();
    var parts = s.split('/').map(function (seg) {
      var clean = seg.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim();
      if (!clean || clean === '.' || clean === '..') return '';
      return clean;
    }).filter(Boolean);
    return parts.join('/');
  }

  function inferFilename(info, code, index) {
    var infoStr = String(info || '').trim();
    var langMatch = /^([a-zA-Z0-9_+#-]+)/.exec(infoStr);
    var lang = langMatch ? langMatch[1].toLowerCase() : 'txt';
    var ext = EXT_MAP[lang] || 'txt';

    var colonMatch = /^[a-zA-Z0-9_+#-]+:([^\s`]+)/.exec(infoStr);
    if (colonMatch) {
      var cPath = sanitizeRelPath(colonMatch[1]);
      if (cPath) return cPath;
    }

    var titleMatch = /(?:title|file|path|filename)\s*=\s*["']?([^"'\s`]+)["']?/i.exec(infoStr);
    if (titleMatch) {
      var tPath = sanitizeRelPath(titleMatch[1]);
      if (tPath) return tPath;
    }

    var firstLine = String(code || '').split('\n')[0] || '';
    var commentMatch = /^\s*(?:\/\/|#|\/\*|<!--)\s*(?:file:\s*)?([a-zA-Z0-9_./\-]+\.[a-zA-Z0-9]+)\s*(?:\*\/|-->)?\s*$/i.exec(firstLine);
    if (commentMatch) {
      var cmPath = sanitizeRelPath(commentMatch[1]);
      if (cmPath) return cmPath;
    }

    return 'snippet_' + String(index + 1).padStart(2, '0') + '.' + ext;
  }

  function extractCodeBlocks(markdown) {
    var text = String(markdown || '');
    var lines = text.split('\n');
    var blocks = [];
    var i = 0;
    while (i < lines.length) {
      var open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (!open) { i += 1; continue; }
      var fence = open[1];
      var fenceChar = fence.charAt(0);
      var fenceLen = fence.length;
      var info = open[2] || '';
      var body = [];
      i += 1;
      while (i < lines.length) {
        var close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[i]);
        if (close && close[1].charAt(0) === fenceChar && close[1].length >= fenceLen) {
          i += 1;
          break;
        }
        body.push(lines[i]);
        i += 1;
      }
      var code = body.join('\n');
      var langMatch = /^([a-zA-Z0-9_+#-]+)/.exec(info.trim());
      blocks.push({
        lang: langMatch ? langMatch[1].toLowerCase() : 'text',
        info: info.trim(),
        filename: inferFilename(info, code, blocks.length),
        code: code
      });
    }
    return blocks;
  }

  function mergeCodeEvolution(markdownOrTurns) {
    var turns = Array.isArray(markdownOrTurns)
      ? markdownOrTurns
      : [{ role: 'assistant', markdown: String(markdownOrTurns || '') }];
    var fileMap = {};
    var order = [];

    turns.forEach(function (turn, turnIndex) {
      var md = typeof turn === 'string' ? turn : String(turn && (turn.markdown || turn.content) || '');
      var blocks = extractCodeBlocks(md);
      blocks.forEach(function (b) {
        var key = b.filename;
        if (!fileMap[key]) {
          fileMap[key] = {
            filename: key,
            lang: b.lang,
            revisions: []
          };
          order.push(key);
        }
        fileMap[key].revisions.push({
          turnIndex: turnIndex,
          code: b.code,
          lang: b.lang
        });
        fileMap[key].lang = b.lang;
      });
    });

    var files = order.map(function (key) {
      var entry = fileMap[key];
      var revs = entry.revisions;
      var latest = revs[revs.length - 1];
      var previous = revs.length >= 2 ? revs[revs.length - 2] : null;
      return {
        filename: entry.filename,
        lang: entry.lang,
        revisionCount: revs.length,
        latestCode: latest.code,
        previousCode: previous ? previous.code : null,
        changed: previous ? previous.code !== latest.code : false,
        revisions: revs
      };
    });

    return {
      files: files,
      tree: buildProjectTree(files.map(function (f) { return f.filename; }))
    };
  }

  function buildProjectTree(paths) {
    var tree = {};
    (paths || []).forEach(function (p) {
      var parts = sanitizeRelPath(p).split('/').filter(Boolean);
      var node = tree;
      parts.forEach(function (part, idx) {
        if (!node[part]) node[part] = idx === parts.length - 1 ? null : {};
        node = node[part] || {};
      });
    });

    var lines = [];
    function render(obj, prefix) {
      var keys = Object.keys(obj).sort(function (a, b) {
        var aDir = obj[a] !== null;
        var bDir = obj[b] !== null;
        if (aDir !== bDir) return aDir ? -1 : 1;
        return a.localeCompare(b);
      });
      keys.forEach(function (k, idx) {
        var last = idx === keys.length - 1;
        var branch = last ? '└── ' : '├── ';
        var childPrefix = prefix + (last ? '    ' : '│   ');
        if (obj[k] === null) {
          lines.push(prefix + branch + k);
        } else {
          lines.push(prefix + branch + k + '/');
          render(obj[k], childPrefix);
        }
      });
    }
    render(tree, '');
    return lines.join('\n');
  }

  function unifiedDiff(oldText, newText, filename) {
    var name = sanitizeRelPath(filename || 'file.txt') || 'file.txt';
    var a = String(oldText || '').split('\n');
    var b = String(newText || '').split('\n');
    if (a.join('\n') === b.join('\n')) return '';

    var n = a.length;
    var m = b.length;
    // Simple LCS matrix (capped to prevent pathological memory usage on huge files).
    if (n * m > 250000) {
      var fallback = [
        '--- a/' + name,
        '+++ b/' + name,
        '@@ -1,' + n + ' +1,' + m + ' @@'
      ];
      a.forEach(function (line) { fallback.push('-' + line); });
      b.forEach(function (line) { fallback.push('+' + line); });
      return fallback.join('\n');
    }

    var dp = new Array(n + 1);
    for (var i = 0; i <= n; i++) dp[i] = new Int32Array(m + 1);
    for (var i2 = n - 1; i2 >= 0; i2--) {
      for (var j2 = m - 1; j2 >= 0; j2--) {
        dp[i2][j2] = a[i2] === b[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
      }
    }

    var ops = [];
    var x = 0;
    var y = 0;
    while (x < n && y < m) {
      if (a[x] === b[y]) {
        ops.push(' ' + a[x]);
        x += 1;
        y += 1;
      } else if (dp[x + 1][y] >= dp[x][y + 1]) {
        ops.push('-' + a[x]);
        x += 1;
      } else {
        ops.push('+' + b[y]);
        y += 1;
      }
    }
    while (x < n) { ops.push('-' + a[x]); x += 1; }
    while (y < m) { ops.push('+' + b[y]); y += 1; }

    return [
      '--- a/' + name,
      '+++ b/' + name,
      '@@ -1,' + n + ' +1,' + m + ' @@'
    ].concat(ops).join('\n');
  }

  function estimateStringTokens(text) {
    var s = String(text || '');
    if (!s) return 0;
    var cjkCount = (s.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    var otherCount = s.length - cjkCount;
    return Math.ceil(cjkCount / 1.5 + otherCount / 4);
  }

  function estimateTokenBreakdown(input) {
    var opts = typeof input === 'string' ? { markdown: input } : (input || {});
    var md = String(opts.markdown || '');
    var codeBlocks = extractCodeBlocks(md);
    var codeChars = codeBlocks.reduce(function (sum, b) { return sum + b.code.length; }, 0);
    var codeTokens = codeBlocks.reduce(function (sum, b) { return sum + estimateStringTokens(b.code); }, 0);

    var mdWithoutCode = md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, '');
    var mathMatches = mdWithoutCode.match(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^$\n]+\$/g) || [];
    var mathText = mathMatches.join('\n');
    var mathTokens = estimateStringTokens(mathText);

    var proseOnly = mdWithoutCode.replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^$\n]+\$/g, '');
    var proseTokens = estimateStringTokens(proseOnly);
    var cotTokens = estimateStringTokens(opts.thinking || '');
    var questionTokens = estimateStringTokens(opts.question || '');
    var total = proseTokens + codeTokens + mathTokens + cotTokens + questionTokens;

    return {
      total: total,
      prose: proseTokens,
      code: codeTokens,
      math: mathTokens,
      cot: cotTokens,
      question: questionTokens,
      codeFileCount: codeBlocks.length,
      codeChars: codeChars,
      ratios: {
        prose: total ? Number((proseTokens / total).toFixed(2)) : 0,
        code: total ? Number((codeTokens / total).toFixed(2)) : 0,
        math: total ? Number((mathTokens / total).toFixed(2)) : 0,
        cot: total ? Number((cotTokens / total).toFixed(2)) : 0,
        question: total ? Number((questionTokens / total).toFixed(2)) : 0
      }
    };
  }

  function buildEngineeringDoc(type, payload) {
    var p = payload || {};
    var title = String(p.title || 'AI 协作工程记录').trim();
    var platform = String(p.platform || 'AI').trim();
    var date = String(p.date || new Date().toISOString().slice(0, 10));
    var question = String(p.question || '').trim();
    var markdown = String(p.markdown || '').trim();
    var evo = mergeCodeEvolution(markdown);
    var filesSection = evo.files.length
      ? '```text\n' + evo.tree + '\n```'
      : '_未检测到带文件名的代码块_';

    if (type === 'adr') {
      return [
        '# ADR: ' + title,
        '',
        '- **日期**：' + date,
        '- **状态**：Proposed',
        '- **来源**：' + platform,
        '',
        '## 背景与问题',
        question || '_待补充_',
        '',
        '## 决策与方案',
        markdown,
        '',
        '## 涉及文件',
        filesSection
      ].join('\n');
    }

    if (type === 'issue') {
      return [
        '# Issue: ' + title,
        '',
        '> 记录日期：' + date + ' · 排查来源：' + platform,
        '',
        '## 问题描述 / 复现上下文',
        question || '_待补充复现步骤_',
        '',
        '## 分析与修复建议',
        markdown,
        '',
        '## 相关文件',
        filesSection,
        '',
        '## 验收清单',
        '- [ ] 复现问题已定位',
        '- [ ] 修复方案已通过回归测试'
      ].join('\n');
    }

    if (type === 'pr') {
      return [
        '## Summary',
        title + '（基于 ' + date + ' ' + platform + ' 对话整理）',
        '',
        '## Changes',
        filesSection,
        '',
        '## Details',
        markdown,
        '',
        '## Test Plan',
        '- [ ] 单元测试通过',
        '- [ ] 关键路径人工验证'
      ].join('\n');
    }

    // Default: CONTEXT.md for Coding Agents (Cursor / Claude Code / Codex)
    var tokens = estimateTokenBreakdown({ markdown: markdown, question: question });
    return [
      '# CONTEXT: ' + title,
      '',
      '> 估算 Token：~' + tokens.total + '（正文 ' + tokens.prose + ' / 代码 ' + tokens.code + ' / 公式 ' + tokens.math + '）',
      '',
      question ? '## 目标\n' + question + '\n' : '',
      evo.files.length ? '## 相关文件树\n' + filesSection + '\n' : '',
      '## 核心内容\n' + markdown
    ].filter(Boolean).join('\n');
  }

  root.ChatSavorDevHub = {
    extractCodeBlocks: extractCodeBlocks,
    mergeCodeEvolution: mergeCodeEvolution,
    buildProjectTree: buildProjectTree,
    unifiedDiff: unifiedDiff,
    estimateStringTokens: estimateStringTokens,
    estimateTokenBreakdown: estimateTokenBreakdown,
    buildEngineeringDoc: buildEngineeringDoc
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
