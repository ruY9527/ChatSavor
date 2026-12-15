// ChatSavor — zero-dependency offline syntax highlighter (zero-build, XSS-safe).
// Exposed as window.ChatSavorHighlight.
(function() {
  'use strict';

  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeLang(lang) {
    var l = String(lang || '').trim().toLowerCase().replace(/^language-/, '');
    var map = {
      js: 'js', javascript: 'js', mjs: 'js', cjs: 'js', jsx: 'js',
      ts: 'js', typescript: 'js', tsx: 'js',
      py: 'py', python: 'py',
      java: 'clike', kt: 'clike', kotlin: 'clike', cs: 'clike', csharp: 'clike',
      c: 'clike', h: 'clike', cpp: 'clike', cxx: 'clike', cc: 'clike', hpp: 'clike',
      go: 'clike', golang: 'clike', rs: 'clike', rust: 'clike', swift: 'clike', php: 'clike',
      sql: 'sql', mysql: 'sql', postgres: 'sql', postgresql: 'sql', sqlite: 'sql',
      sh: 'sh', bash: 'sh', zsh: 'sh', shell: 'sh', ps1: 'sh', powershell: 'sh',
      json: 'json', jsonc: 'json',
      yml: 'yaml', yaml: 'yaml',
      html: 'xml', xml: 'xml', svg: 'xml', vue: 'xml',
      css: 'css', scss: 'css', less: 'css',
      diff: 'diff', patch: 'diff',
    };
    return map[l] || '';
  }

  var KEYWORDS = {
    js: /\b(?:async|await|break|case|catch|class|const|continue|debugger|default|delete|do|else|enum|export|extends|false|finally|for|from|function|if|implements|import|in|instanceof|interface|let|new|null|of|package|private|protected|public|return|static|super|switch|this|throw|true|try|type|typeof|undefined|var|void|while|with|yield)\b/,
    py: /\b(?:False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)\b/,
    clike: /\b(?:abstract|as|async|await|bool|boolean|break|byte|case|catch|char|class|const|continue|crate|default|defer|do|double|else|enum|extern|false|final|finally|float|fn|for|func|go|goto|if|impl|implements|import|in|int|interface|let|long|match|mod|mut|namespace|new|nil|null|override|package|private|protected|pub|public|range|ref|return|select|self|short|signed|sizeof|static|struct|super|switch|template|this|throw|throws|trait|true|try|type|typedef|typename|uint|unsigned|unsafe|use|using|var|virtual|void|volatile|where|while)\b/,
    sql: /\b(?:SELECT|FROM|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|DROP|INDEX|JOIN|LEFT|RIGHT|INNER|OUTER|FULL|ON|AS|AND|OR|NOT|NULL|IS|IN|EXISTS|BETWEEN|LIKE|ORDER|BY|GROUP|HAVING|LIMIT|OFFSET|UNION|ALL|DISTINCT|CASE|WHEN|THEN|ELSE|END|COUNT|SUM|AVG|MIN|MAX|PRIMARY|KEY|FOREIGN|REFERENCES|DEFAULT|CONSTRAINT|ASC|DESC|WITH)\b/i,
    sh: /\b(?:if|then|else|elif|fi|for|while|do|done|case|esac|in|function|return|exit|local|export|readonly|unset|shift|true|false|echo|cd|pwd|ls|grep|sed|awk|curl|git|npm|node|python|docker|kubectl|sudo)\b/,
    css: /\b(?:important|inherit|initial|unset|none|auto|block|inline|flex|grid|absolute|relative|fixed|sticky|solid|dashed|transparent|currentColor)\b/,
  };

  function span(cls, raw) {
    return '<span class="cs-hl-' + cls + '">' + escapeHtml(raw) + '</span>';
  }

  function highlightDiff(code) {
    return String(code).split('\n').map(function(line) {
      if (/^\+(?!\+\+)/.test(line)) return span('add', line);
      if (/^-(?!--)/.test(line)) return span('del', line);
      if (/^@@/.test(line)) return span('meta', line);
      return escapeHtml(line);
    }).join('\n');
  }

  function highlightXml(code) {
    var out = '';
    var re = /(<!--[\s\S]*?-->)|(<\/?[A-Za-z][\w:-]*)(\s[^>]*?)?(\/?>)/g;
    var last = 0;
    var m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += escapeHtml(code.slice(last, m.index));
      if (m[1]) {
        out += span('comment', m[1]);
      } else {
        out += span('tag', m[2]);
        if (m[3]) {
          var attrRe = /([A-Za-z_:@][\w:.-]*)(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/g;
          var attrLast = 0;
          var am;
          while ((am = attrRe.exec(m[3]))) {
            if (am.index > attrLast) out += escapeHtml(m[3].slice(attrLast, am.index));
            out += span('attr', am[1]) + escapeHtml(am[2]) + span('string', am[3]);
            attrLast = attrRe.lastIndex;
          }
          if (attrLast < m[3].length) out += escapeHtml(m[3].slice(attrLast));
        }
        out += span('tag', m[4]);
      }
      last = re.lastIndex;
    }
    if (last < code.length) out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightYaml(code) {
    return String(code).split('\n').map(function(line) {
      var commentIdx = line.search(/(?:^|\s)#/);
      var body = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      var comment = commentIdx >= 0 ? line.slice(commentIdx) : '';
      var kv = /^(\s*-?\s*)([\w.-]+)(\s*:\s*)(.*)$/.exec(body);
      var rendered;
      if (kv) {
        var val = kv[4];
        var valHtml = /^["']/.test(val) ? span('string', val)
          : /^(?:true|false|null|~)$/i.test(val.trim()) ? span('keyword', val)
          : /^-?\d+(?:\.\d+)?$/.test(val.trim()) ? span('number', val)
          : escapeHtml(val);
        rendered = escapeHtml(kv[1]) + span('attr', kv[2]) + escapeHtml(kv[3]) + valHtml;
      } else {
        rendered = escapeHtml(body);
      }
      return rendered + (comment ? span('comment', comment) : '');
    }).join('\n');
  }

  function highlightJson(code) {
    var out = '';
    var re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
    var last = 0;
    var m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += escapeHtml(code.slice(last, m.index));
      if (m[1]) {
        out += m[2] ? span('attr', m[1]) + escapeHtml(m[2]) : span('string', m[1]);
      } else if (m[3]) {
        out += span('keyword', m[3]);
      } else if (m[4]) {
        out += span('number', m[4]);
      }
      last = re.lastIndex;
    }
    if (last < code.length) out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightGeneric(code, family) {
    var kw = KEYWORDS[family];
    var commentPart = family === 'py' || family === 'sh' ? '#[^\\n]*'
      : family === 'sql' ? '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'
      : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/';
    var stringPart = family === 'py'
      ? '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''
      : '`(?:\\\\.|[^`\\\\])*`|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'';
    var re = new RegExp('(' + commentPart + ')|(' + stringPart + ')|\\b(0x[0-9a-fA-F]+|\\d+(?:\\.\\d+)?)\\b|([A-Za-z_$][\\w$]*)', 'g');
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += escapeHtml(code.slice(last, m.index));
      if (m[1]) out += span('comment', m[1]);
      else if (m[2]) out += span('string', m[2]);
      else if (m[3]) out += span('number', m[3]);
      else if (m[4]) {
        var word = m[4];
        if (kw && kw.test(word)) {
          out += span('keyword', word);
        } else if (code[re.lastIndex] === '(' && family !== 'css') {
          out += span('fn', word);
        } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && family !== 'sql') {
          out += span('type', word);
        } else {
          out += escapeHtml(word);
        }
      }
      last = re.lastIndex;
    }
    if (last < code.length) out += escapeHtml(code.slice(last));
    return out;
  }

  function highlightCode(code, lang) {
    var raw = String(code == null ? '' : code);
    if (!raw || raw.length > 120000) return escapeHtml(raw);
    var family = normalizeLang(lang);
    if (!family) return escapeHtml(raw);
    if (family === 'diff') return highlightDiff(raw);
    if (family === 'xml') return highlightXml(raw);
    if (family === 'yaml') return highlightYaml(raw);
    if (family === 'json') return highlightJson(raw);
    return highlightGeneric(raw, family);
  }

  function highlightContainer(root) {
    if (!root || !root.querySelectorAll) return;
    Array.from(root.querySelectorAll('pre > code')).forEach(function(codeEl) {
      if (codeEl.getAttribute('data-cs-hl') === '1') return;
      var cls = codeEl.getAttribute('class') || '';
      var match = /\blanguage-([a-z0-9_+-]+)/i.exec(cls);
      var lang = match ? match[1] : '';
      if (!normalizeLang(lang)) return;
      var raw = codeEl.textContent || '';
      if (!raw.trim()) return;
      codeEl.innerHTML = highlightCode(raw, lang);
      codeEl.setAttribute('data-cs-hl', '1');
    });
  }

  function getCss(mode) {
    if (mode === 'dark') {
      return [
        '.cs-hl-keyword{color:#c084fc;font-weight:600}',
        '.cs-hl-string{color:#86efac}',
        '.cs-hl-comment{color:#94a3b8;font-style:italic}',
        '.cs-hl-number{color:#fbbf24}',
        '.cs-hl-fn{color:#60a5fa}',
        '.cs-hl-type{color:#38bdf8}',
        '.cs-hl-tag{color:#f472b6}',
        '.cs-hl-attr{color:#93c5fd}',
        '.cs-hl-add{color:#4ade80;background:rgba(34,197,94,0.12);display:inline-block;width:100%}',
        '.cs-hl-del{color:#f87171;background:rgba(239,68,68,0.12);display:inline-block;width:100%}',
        '.cs-hl-meta{color:#818cf8;font-weight:600}',
      ].join('');
    }
    if (mode === 'paper') {
      return [
        '.cs-hl-keyword{color:#9a3412;font-weight:600}',
        '.cs-hl-string{color:#166534}',
        '.cs-hl-comment{color:#78716c;font-style:italic}',
        '.cs-hl-number{color:#b45309}',
        '.cs-hl-fn{color:#1d4ed8}',
        '.cs-hl-type{color:#0f766e}',
        '.cs-hl-tag{color:#9f1239}',
        '.cs-hl-attr{color:#1e40af}',
        '.cs-hl-add{color:#166534;background:rgba(22,101,52,0.08);display:inline-block;width:100%}',
        '.cs-hl-del{color:#991b1b;background:rgba(153,27,27,0.08);display:inline-block;width:100%}',
        '.cs-hl-meta{color:#6d28d9;font-weight:600}',
      ].join('');
    }
    return [
      '.cs-hl-keyword{color:#7c3aed;font-weight:600}',
      '.cs-hl-string{color:#047857}',
      '.cs-hl-comment{color:#64748b;font-style:italic}',
      '.cs-hl-number{color:#b45309}',
      '.cs-hl-fn{color:#2563eb}',
      '.cs-hl-type{color:#0f766e}',
      '.cs-hl-tag{color:#be185d}',
      '.cs-hl-attr{color:#1d4ed8}',
      '.cs-hl-add{color:#15803d;background:rgba(34,197,94,0.1);display:inline-block;width:100%}',
      '.cs-hl-del{color:#b91c1c;background:rgba(239,68,68,0.1);display:inline-block;width:100%}',
      '.cs-hl-meta{color:#4f46e5;font-weight:600}',
      '@media (prefers-color-scheme:dark){',
      '.cs-hl-keyword{color:#c084fc}',
      '.cs-hl-string{color:#86efac}',
      '.cs-hl-comment{color:#94a3b8}',
      '.cs-hl-number{color:#fbbf24}',
      '.cs-hl-fn{color:#60a5fa}',
      '.cs-hl-type{color:#38bdf8}',
      '.cs-hl-tag{color:#f472b6}',
      '.cs-hl-attr{color:#93c5fd}',
      '}',
    ].join('');
  }

  var api = {
    normalizeLang: normalizeLang,
    highlightCode: highlightCode,
    highlightContainer: highlightContainer,
    getCss: getCss,
  };

  if (typeof window !== 'undefined') window.ChatSavorHighlight = api;
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorHighlight = api;
})();
