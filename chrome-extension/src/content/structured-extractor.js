// ChatSavor — structured extraction (code blocks / GFM tables / JSON corpus).
// Pure string processing: no eval, no new Function, no network access.
;(function () {
  'use strict';

  var LANG_EXT = {
    js: 'js', javascript: 'js', mjs: 'mjs', cjs: 'cjs', jsx: 'jsx',
    ts: 'ts', typescript: 'ts', tsx: 'tsx',
    json: 'json', jsonc: 'json', json5: 'json', jsonl: 'jsonl', ndjson: 'jsonl',
    html: 'html', htm: 'html', xml: 'xml', svg: 'svg', vue: 'vue', svelte: 'svelte',
    css: 'css', scss: 'scss', less: 'less', styl: 'styl',
    py: 'py', python: 'py', py3: 'py', ipynb: 'ipynb',
    rb: 'rb', ruby: 'rb', go: 'go', golang: 'go', rs: 'rs', rust: 'rs',
    java: 'java', kt: 'kt', kotlin: 'kt', scala: 'scala', groovy: 'groovy',
    c: 'c', h: 'h', cpp: 'cpp', 'c++': 'cpp', cc: 'cpp', hpp: 'hpp', cs: 'cs', csharp: 'cs',
    php: 'php', swift: 'swift', dart: 'dart', m: 'm', mm: 'mm', lua: 'lua', r: 'r',
    pl: 'pl', perl: 'pl', sh: 'sh', bash: 'sh', zsh: 'sh', fish: 'sh', shell: 'sh', console: 'sh',
    ps1: 'ps1', powershell: 'ps1', pwsh: 'ps1', bat: 'bat', cmd: 'bat',
    sql: 'sql', mysql: 'sql', psql: 'sql', sqlite: 'sql',
    yaml: 'yml', yml: 'yml', toml: 'toml', ini: 'ini', conf: 'conf', env: 'env',
    md: 'md', markdown: 'md', mdx: 'mdx', rst: 'rst', txt: 'txt', text: 'txt',
    diff: 'diff', patch: 'patch', makefile: 'Makefile', dockerfile: 'Dockerfile', docker: 'Dockerfile',
    graphql: 'graphql', gql: 'graphql', proto: 'proto', tf: 'tf', hcl: 'hcl',
  };

  var EXT_LANG = {
    js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JSX',
    ts: 'TypeScript', tsx: 'TSX', json: 'JSON', jsonl: 'JSONL',
    html: 'HTML', xml: 'XML', svg: 'SVG', css: 'CSS', scss: 'SCSS', less: 'LESS',
    py: 'Python', rb: 'Ruby', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin',
    c: 'C', h: 'C', cpp: 'C++', hpp: 'C++', cs: 'C#', php: 'PHP', swift: 'Swift',
    sh: 'Shell', ps1: 'PowerShell', bat: 'Batch', sql: 'SQL', yml: 'YAML', toml: 'TOML',
    md: 'Markdown', txt: 'Text', vue: 'Vue', svelte: 'Svelte', dart: 'Dart', lua: 'Lua',
    r: 'R', diff: 'Diff', Dockerfile: 'Dockerfile', Makefile: 'Makefile',
  };

  var BAD_PATH_CHARS = /[<>:"\\|?*\x00-\x1F]/g;

  function extForLang(lang) {
    var key = String(lang || '').toLowerCase().trim();
    if (!key) return 'txt';
    return LANG_EXT[key] || 'txt';
  }

  function langLabel(lang, filename) {
    var key = String(lang || '').toLowerCase().trim();
    if (key) return key;
    var m = /\.([A-Za-z0-9]+)$/.exec(String(filename || ''));
    if (m) return m[1].toLowerCase();
    return 'text';
  }

  // Normalises a candidate path into safe relative segments (no `..`, no absolute path).
  function safePath(input, fallbackExt) {
    var raw = String(input == null ? '' : input).replace(/\\/g, '/').replace(BAD_PATH_CHARS, '_');
    var parts = raw.split('/');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i].trim();
      if (!seg || seg === '.' || seg === '..') continue;
      seg = seg.replace(/^[.\s]+/, '').replace(/\s+$/, '');
      if (!seg) continue;
      out.push(seg);
    }
    if (!out.length) out.push('snippet');
    var last = out[out.length - 1];
    if (fallbackExt && last.indexOf('.') === -1) out[out.length - 1] = last + '.' + fallbackExt;
    return out.join('/');
  }

  function looksLikePath(value) {
    var text = String(value || '').trim();
    if (!text || /\s/.test(text)) return false;
    if (text.length > 200) return false;
    if (!/^[\w.@+/%$~-]+$/.test(text)) return false;
    return /\.[A-Za-z0-9]{1,10}$/.test(text) || text.indexOf('/') !== -1;
  }

  function firstLineCommentFilename(code) {
    var lines = String(code || '').split('\n');
    for (var i = 0; i < Math.min(lines.length, 3); i++) {
      var line = lines[i].trim();
      if (!line) continue;
      var m =
        /^\/\/\s*(\S+)\s*$/.exec(line) ||
        /^#\s*(\S+)\s*$/.exec(line) ||
        /^\/\*\s*([^\s*]+)\s*\*\/$/.exec(line) ||
        /^<!--\s*([^\s<>]+)\s*-->$/.exec(line) ||
        /^--\s*(\S+)\s*$/.exec(line);
      if (m && looksLikePath(m[1])) return m[1];
      // Only the leading comment block is inspected.
      if (!/^(\/\/|#|\/\*|<!--|--)/.test(line)) break;
    }
    return '';
  }

  function parseInfoString(info) {
    var text = String(info || '').trim();
    var result = { lang: '', filename: '' };
    if (!text) return result;
    var titleMatch = /(?:title|file|filename|name)\s*=\s*["']([^"']+)["']/i.exec(text);
    if (titleMatch) result.filename = titleMatch[1];
    var stripped = text.replace(/(?:title|file|filename|name)\s*=\s*["'][^"']*["']/gi, ' ').trim();
    var colon = /^([A-Za-z0-9+#._-]+)\s*:\s*(\S+)$/.exec(stripped);
    if (colon) {
      result.lang = colon[1];
      if (!result.filename) result.filename = colon[2];
      return result;
    }
    var token = stripped.split(/\s+/)[0] || '';
    if (token && !/[=]/.test(token)) result.lang = token.replace(/^\{?\.?/, '').replace(/\}$/, '');
    if (!result.filename) {
      var bare = stripped.split(/\s+/).slice(1).join(' ').trim();
      var pathMatch = /^(\S+\.\w{1,10})$/.exec(bare);
      if (pathMatch) result.filename = pathMatch[1];
    }
    return result;
  }

  function isFenceOpen(line) {
    var m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return null;
    if (m[1].charAt(0) === '`' && m[2].indexOf('`') !== -1) return null;
    return { marker: m[1], char: m[1].charAt(0), length: m[1].length, info: m[2] };
  }

  function isFenceClose(line, fence) {
    var m = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
    if (!m) return false;
    if (m[1].charAt(0) !== fence.char) return false;
    return m[1].length >= fence.length;
  }

  function extractCodeBlocks(markdown) {
    var text = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var blocks = [];
    var unnamed = 0;
    var i = 0;
    while (i < lines.length) {
      var open = isFenceOpen(lines[i]);
      if (!open) { i++; continue; }
      var body = [];
      var j = i + 1;
      while (j < lines.length && !isFenceClose(lines[j], open)) {
        body.push(lines[j]);
        j++;
      }
      var info = parseInfoString(open.info);
      var code = body.join('\n');
      var ext = extForLang(info.lang);
      var filename = '';
      if (info.filename) filename = safePath(info.filename, ext);
      if (!filename) {
        var fromComment = firstLineCommentFilename(code);
        if (fromComment) filename = safePath(fromComment, ext);
      }
      if (!filename) {
        unnamed++;
        filename = 'snippet_' + String(unnamed).padStart(2, '0') + '.' + ext;
      }
      blocks.push({
        index: blocks.length + 1,
        lang: langLabel(info.lang, filename),
        info: String(open.info || '').trim(),
        filename: filename,
        code: code,
        lineCount: code.length ? code.split('\n').length : 0,
      });
      i = j + 1;
    }
    return blocks;
  }

  function uniquePath(path, used) {
    if (!used[path]) { used[path] = 1; return path; }
    used[path] += 1;
    var dot = path.lastIndexOf('.');
    var slash = path.lastIndexOf('/');
    var base = dot > slash ? path.slice(0, dot) : path;
    var ext = dot > slash ? path.slice(dot) : '';
    return base + '_' + used[path] + ext;
  }

  function baseNameFrom(baseName) {
    var clean = String(baseName || 'ai-response').trim() || 'ai-response';
    clean = clean.replace(/\.(md|txt|zip)$/i, '').replace(/[<>:"\\|?*\x00-\x1F]/g, '_');
    return clean || 'ai-response';
  }

  function buildCodeZip(blocks, baseName) {
    var list = Array.isArray(blocks) ? blocks : [];
    var zipApi = typeof window !== 'undefined' ? window.ChatSavorZip : globalThis.ChatSavorZip;
    if (!zipApi) throw new Error('ChatSavorZip is not available');
    var used = {};
    var entries = list.map(function (block, i) {
      var ext = extForLang(block && block.lang);
      var name = safePath(block && block.filename ? block.filename : 'snippet_' + String(i + 1).padStart(2, '0') + '.' + ext, ext);
      return { name: uniquePath(name, used), data: String((block && block.code) || '') };
    });
    if (!entries.length) entries.push({ name: 'README.txt', data: '本回复中未检测到围栏代码块。' });
    return {
      blob: zipApi.pack(entries, 'application/zip'),
      filename: baseNameFrom(baseName) + '_code.zip',
      count: list.length,
      entries: entries.map(function (entry) { return entry.name; }),
    };
  }

  // ── GFM tables ────────────────────────────────────────────────────────────
  function splitRow(line) {
    var text = String(line == null ? '' : line).trim();
    if (!text) return [];
    if (text.charAt(0) === '|') text = text.slice(1);
    if (text.charAt(text.length - 1) === '|' && text.charAt(text.length - 2) !== '\\') text = text.slice(0, -1);
    var cells = [];
    var current = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === '\\' && text.charAt(i + 1) === '|') { current += '|'; i++; continue; }
      if (ch === '\\' && text.charAt(i + 1) === '\\') { current += '\\'; i++; continue; }
      if (ch === '|') { cells.push(current.trim()); current = ''; continue; }
      current += ch;
    }
    cells.push(current.trim());
    return cells;
  }

  function isSeparatorRow(line) {
    var text = String(line == null ? '' : line).trim();
    if (!text || text.indexOf('-') === -1) return false;
    if (!/^\|?[\s:|-]+\|?$/.test(text)) return false;
    var cells = splitRow(text);
    if (!cells.length) return false;
    for (var i = 0; i < cells.length; i++) {
      if (!/^:?-+:?$/.test(cells[i].replace(/\s+/g, ''))) return false;
    }
    return true;
  }

  function extractTables(markdown) {
    var text = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var tables = [];
    var fence = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (fence) {
        if (isFenceClose(line, fence)) fence = null;
        continue;
      }
      var open = isFenceOpen(line);
      if (open) { fence = open; continue; }
      if (line.indexOf('|') === -1) continue;
      if (i + 1 >= lines.length || !isSeparatorRow(lines[i + 1])) continue;
      var headers = splitRow(line);
      if (!headers.length) continue;
      var rows = [];
      var j = i + 2;
      while (j < lines.length) {
        var rowLine = lines[j];
        if (!rowLine.trim() || rowLine.indexOf('|') === -1) break;
        if (isSeparatorRow(rowLine)) break;
        var row = splitRow(rowLine);
        while (row.length < headers.length) row.push('');
        if (row.length > headers.length) row = row.slice(0, headers.length);
        rows.push(row);
        j++;
      }
      tables.push({
        index: tables.length + 1,
        headers: headers,
        rows: rows,
        rowCount: rows.length,
        colCount: headers.length,
      });
      i = j - 1;
    }
    return tables;
  }

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  function tableToCsv(table) {
    var headers = (table && table.headers) || [];
    var rows = (table && table.rows) || [];
    var lines = [headers.map(csvCell).join(',')];
    rows.forEach(function (row) { lines.push((row || []).map(csvCell).join(',')); });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function tsvCell(value) {
    return String(value == null ? '' : value).replace(/[\t\r\n]+/g, ' ').trim();
  }

  function tableToTsv(table) {
    var headers = (table && table.headers) || [];
    var rows = (table && table.rows) || [];
    var lines = [headers.map(tsvCell).join('\t')];
    rows.forEach(function (row) { lines.push((row || []).map(tsvCell).join('\t')); });
    return lines.join('\n');
  }

  function mdTableCell(value) {
    return String(value == null ? '' : value).replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|').trim();
  }

  function tableToMarkdown(table) {
    var headers = (table && table.headers) || [];
    var rows = (table && table.rows) || [];
    if (!headers.length) return '';
    var lines = [
      '| ' + headers.map(mdTableCell).join(' | ') + ' |',
      '| ' + headers.map(function () { return '---'; }).join(' | ') + ' |',
    ];
    rows.forEach(function (row) {
      var cells = headers.map(function (_, idx) { return mdTableCell(row && row[idx]); });
      lines.push('| ' + cells.join(' | ') + ' |');
    });
    return lines.join('\n');
  }

  // ── Diagrams (SVG flowcharts & Mermaid blocks) ────────────────────────────
  function decodeSvgDataUri(uri) {
    var m = /^data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)$/i.exec(String(uri || '').trim());
    if (!m) return '';
    try {
      if (/;base64/i.test(m[1])) {
        var bin = atob(m[2].replace(/\s+/g, ''));
        return decodeURIComponent(escape(bin));
      }
      return decodeURIComponent(m[2]);
    } catch (ignored) { return ''; }
  }

  function parseSvgDims(svgText) {
    var tag = /<svg\b[^>]*>/i.exec(String(svgText || ''));
    if (!tag) return { width: 0, height: 0 };
    var vb = /viewBox\s*=\s*["']([^"']+)["']/i.exec(tag[0]);
    if (vb) {
      var nums = vb[1].trim().split(/[\s,]+/).map(Number);
      if (nums.length >= 4 && nums[2] > 0 && nums[3] > 0) {
        return { width: Math.round(nums[2]), height: Math.round(nums[3]) };
      }
    }
    var wm = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)["']/i.exec(tag[0]);
    var hm = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)["']/i.exec(tag[0]);
    return {
      width: wm ? Math.round(parseFloat(wm[1])) : 0,
      height: hm ? Math.round(parseFloat(hm[1])) : 0,
    };
  }

  function extractDiagrams(markdown) {
    var text = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var diagrams = [];
    var fence = null;
    var mermaidBuf = null;
    var svgImgRe = /!\[([^\]]*)\]\((data:image\/svg\+xml[^)\s]+)\)/gi;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (fence) {
        if (isFenceClose(line, fence)) {
          if (mermaidBuf !== null) {
            var src = mermaidBuf.join('\n').trim();
            if (src) {
              var mIdx = diagrams.length + 1;
              diagrams.push({
                index: mIdx,
                kind: 'mermaid',
                alt: 'Mermaid 图表',
                source: src,
                markdown: '```mermaid\n' + src + '\n```',
                filename: 'diagram_' + mIdx + '.mmd',
              });
            }
          }
          fence = null;
          mermaidBuf = null;
        } else if (mermaidBuf !== null) {
          mermaidBuf.push(line);
        }
        continue;
      }
      var open = isFenceOpen(line);
      if (open) {
        fence = open;
        var info = parseInfoString(open.info);
        mermaidBuf = String(info.lang || '').toLowerCase() === 'mermaid' ? [] : null;
        continue;
      }
      svgImgRe.lastIndex = 0;
      var match;
      while ((match = svgImgRe.exec(line)) !== null) {
        var alt = (match[1] || '').trim();
        var dataUri = match[2];
        var svgText = decodeSvgDataUri(dataUri);
        if (!svgText || svgText.indexOf('<svg') === -1) continue;
        var dims = parseSvgDims(svgText);
        var sIdx = diagrams.length + 1;
        diagrams.push({
          index: sIdx,
          kind: 'svg',
          alt: alt || '流程图 / SVG 图表',
          dataUri: dataUri,
          svgText: svgText,
          width: dims.width,
          height: dims.height,
          markdown: match[0],
          filename: 'diagram_' + sIdx + '.svg',
        });
      }
    }
    return diagrams;
  }

  function buildDiagramZip(diagrams, baseName) {
    var list = Array.isArray(diagrams) ? diagrams : [];
    var zipApi = (typeof window !== 'undefined' && window.ChatSavorZip) || (typeof globalThis !== 'undefined' && globalThis.ChatSavorZip);
    if (!zipApi) throw new Error('ZIP_UNAVAILABLE');
    var entries = list.map(function (d, idx) {
      var name = d.filename || ('diagram_' + (idx + 1) + (d.kind === 'mermaid' ? '.mmd' : '.svg'));
      var content = d.kind === 'mermaid' ? (d.source || '') : (d.svgText || '');
      return { name: safePath(name), content: content };
    });
    var blob = typeof zipApi.pack === 'function' ? zipApi.pack(entries) : new Blob([zipApi.packBytes(entries)], { type: 'application/zip' });
    return {
      blob: blob,
      filename: safePath((baseName || 'chatsavor') + '_diagrams', 'zip'),
      count: entries.length,
    };
  }

  // ── Structured JSON / JSONL corpus ────────────────────────────────────────
  function normalizeCitations(list) {
    return (Array.isArray(list) ? list : []).map(function (item, i) {
      return {
        index: item && typeof item.index === 'number' ? item.index : i + 1,
        title: String((item && item.title) || ''),
        url: String((item && item.url) || ''),
      };
    }).filter(function (item) { return item.title || item.url; });
  }

  function normalizeTurns(turns) {
    return (Array.isArray(turns) ? turns : []).map(function (turn, i) {
      var t = turn || {};
      return {
        index: typeof t.index === 'number' ? t.index : i + 1,
        question: String(t.question != null ? t.question : (t.questionMd != null ? t.questionMd : '')),
        answer: String(t.answer != null ? t.answer : (t.answerMd != null ? t.answerMd : '')),
        thinking: String(t.thinking != null ? t.thinking : ''),
        citations: normalizeCitations(t.citations),
      };
    });
  }

  function buildStructuredExport(payload, format) {
    var data = payload || {};
    var meta = {
      schemaVersion: '1.0',
      exportedAt: data.exportedAt || new Date().toISOString(),
      platform: String(data.platform || ''),
      title: String(data.title || ''),
      sourceUrl: String(data.sourceUrl || ''),
      mode: String(data.mode || 'single'),
    };
    var turns = normalizeTurns(data.turns);
    if (format === 'jsonl') {
      return turns.map(function (turn) {
        return JSON.stringify({
          schemaVersion: meta.schemaVersion,
          exportedAt: meta.exportedAt,
          platform: meta.platform,
          title: meta.title,
          sourceUrl: meta.sourceUrl,
          mode: meta.mode,
          index: turn.index,
          question: turn.question,
          answer: turn.answer,
          thinking: turn.thinking,
          citations: turn.citations,
        });
      }).join('\n') + (turns.length ? '\n' : '');
    }
    return JSON.stringify(Object.assign({}, meta, { turns: turns }), null, 2) + '\n';
  }

  var api = {
    extractCodeBlocks: extractCodeBlocks,
    buildCodeZip: buildCodeZip,
    extractTables: extractTables,
    tableToCsv: tableToCsv,
    tableToTsv: tableToTsv,
    tableToMarkdown: tableToMarkdown,
    extractDiagrams: extractDiagrams,
    buildDiagramZip: buildDiagramZip,
    buildStructuredExport: buildStructuredExport,
    parseInfoString: parseInfoString,
    safePath: safePath,
    extForLang: extForLang,
    splitRow: splitRow,
    isSeparatorRow: isSeparatorRow,
    LANG_EXT: LANG_EXT,
    EXT_LANG: EXT_LANG,
  };

  if (typeof window !== 'undefined') window.ChatSavorStructured = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorStructured = api;
})();
