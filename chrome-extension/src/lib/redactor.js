/**
 * ChatSavor 本地隐私脱敏引擎（Phase 6）
 * ------------------------------------------------------------------
 * 纯本地正则扫描，零网络依赖。默认把所有命中替换为 [REDACTED_*]，可选 mask 模式保留少量字符。
 * 不破坏 Markdown 结构：链接的 URL 与文字、围栏代码块标记本身保持完整，只替换敏感内容。
 *
 * 零构建、纯浏览器原生 JS（IIFE + 'use strict'）。
 */
(function () {
  'use strict';

  var DEFAULT_RULES = {
    secrets: true,
    email: true,
    phone: true,
    ip: true,
    idCard: true,
    customWords: true,
  };

  var SEP = '\u0000';

  // Ordered so more specific patterns win before generic assignments.
  var SECRET_PATTERNS = [
    /\bsk-ant-[A-Za-z0-9_-]{16,}/g,
    /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}/g,
    /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bASIA[0-9A-Z]{16}\b/g,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}/g,
    /\bAIza[0-9A-Za-z_-]{30,}/g,
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,
    /\bBearer\s+[A-Za-z0-9._-]{12,}/g,
    /\b(?:api[_-]?key|apikey|access[_-]?token|secret[_-]?key|client[_-]?secret)\s*[:=]\s*["']?[A-Za-z0-9._-]{8,}["']?/gi,
    /\b(?:password|passwd|pwd)\s*[:=]\s*["']?[^\s"'`]{4,}["']?/gi,
  ];

  var EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  var PHONE_PATTERN = /(?<![\d.])(?:\+?86[-\s]?)?1[3-9]\d{9}(?![\d.])/g;
  var IP_PATTERN = /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\w.])/g;
  var ID_CARD_PATTERN = /(?<![\w])\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![\w])/g;

  var VERSION_CONTEXT = /(?:^|[^\w.-])(?:v|ver|version|版本|version:)\s*$/i;

  function normalizeRules(rules) {
    var out = {};
    Object.keys(DEFAULT_RULES).forEach(function (key) {
      out[key] = rules && rules[key] === false ? false : DEFAULT_RULES[key];
    });
    return out;
  }

  function normalizeWords(customWords) {
    if (!customWords) return [];
    var list = Array.isArray(customWords) ? customWords : String(customWords).split(/[\n,，]+/);
    var seen = {};
    var out = [];
    list.forEach(function (word) {
      var value = String(word == null ? '' : word).trim();
      if (!value) return;
      var key = value.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      out.push(value);
    });
    return out;
  }

  function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function maskKeep(value, keepStart, keepEnd, maskChar) {
    var text = String(value == null ? '' : value);
    var mask = maskChar || '*';
    if (text.length <= keepStart + keepEnd) return text;
    var head = text.slice(0, keepStart);
    var tail = text.slice(text.length - keepEnd);
    var stars = '';
    for (var i = 0; i < Math.min(6, Math.max(1, text.length - keepStart - keepEnd)); i++) stars += mask;
    return head + stars + tail;
  }

  function maskEmail(value) {
    var at = value.indexOf('@');
    if (at === -1) return '[REDACTED_EMAIL]';
    var local = value.slice(0, at);
    var domain = value.slice(at);
    var head = local.slice(0, Math.min(2, local.length));
    return head + '***' + domain;
  }

  function maskIp(value) {
    var parts = value.split('.');
    if (parts.length !== 4) return '[REDACTED_IP]';
    return parts[0] + '.' + parts[1] + '.*.*';
  }

  function maskIdCard(value) {
    return value.slice(0, 4) + '**********' + value.slice(value.length - 2);
  }

  function maskSecret(value) {
    return maskKeep(value, 4, 0, '*');
  }

  // Replacement builders per rule + mode.
  function replacementFor(rule, value, mode) {
    if (mode === 'mask') {
      if (rule === 'email') return maskEmail(value);
      if (rule === 'phone') return maskKeep(value, 3, 4);
      if (rule === 'ip') return maskIp(value);
      if (rule === 'idCard') return maskIdCard(value);
      if (rule === 'secret') return maskSecret(value);
      if (rule === 'custom') {
        var s = String(value == null ? '' : value);
        if (s.length <= 1) return s ? '*' : '';
        if (s.length === 2) return s[0] + '*';
        return maskKeep(s, 1, 1);
      }
      return value;
    }
    if (rule === 'secret') return '[REDACTED_KEY]';
    if (rule === 'email') return '[REDACTED_EMAIL]';
    if (rule === 'phone') return '[REDACTED_PHONE]';
    if (rule === 'ip') return '[REDACTED_IP]';
    if (rule === 'idCard') return '[REDACTED_ID]';
    if (rule === 'custom') return '[REDACTED_CUSTOM]';
    return value;
  }

  // Collect protected ranges (fenced blocks + inline code) so we never touch code content.
  function protectedRanges(markdown) {
    var text = String(markdown == null ? '' : markdown);
    var ranges = [];
    var lines = text.split('\n');
    var index = 0;
    var fenceStart = -1;
    var fenceChar = '';
    var fenceLength = 0;
    lines.forEach(function (line, i) {
      var open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fenceStart === -1) {
        if (open && !(open[1].charAt(0) === '`' && open[2].indexOf('`') !== -1)) {
          fenceStart = index;
          fenceChar = open[1].charAt(0);
          fenceLength = open[1].length;
        }
      } else if (open && open[1].charAt(0) === fenceChar && open[1].length >= fenceLength && !open[2].trim()) {
        ranges.push([fenceStart, index + line.length]);
        fenceStart = -1;
      }
      index += line.length + (i < lines.length - 1 ? 1 : 0);
    });
    if (fenceStart !== -1) ranges.push([fenceStart, text.length]);
    // Inline code spans outside protected fences.
    var covered = function (position) {
      for (var i = 0; i < ranges.length; i++) {
        if (position >= ranges[i][0] && position < ranges[i][1]) return true;
      }
      return false;
    };
    var pattern = /(`{1,2})([^`\n]+)\1/g;
    var match;
    while ((match = pattern.exec(text)) !== null) {
      if (covered(match.index)) continue;
      ranges.push([match.index, match.index + match[0].length]);
    }
    ranges.sort(function (a, b) { return a[0] - b[0]; });
    return ranges;
  }

  // Segments alternate prose/code; joining all `text` values reproduces the input byte for byte.
  function splitSegments(markdown) {
    var text = String(markdown == null ? '' : markdown);
    var ranges = protectedRanges(text);
    var segments = [];
    var cursor = 0;
    ranges.forEach(function (range) {
      var start = Math.max(range[0], cursor);
      var end = Math.max(range[1], cursor);
      if (start > cursor) segments.push({ code: false, text: text.slice(cursor, start) });
      if (end > start) segments.push({ code: true, text: text.slice(start, end) });
      cursor = Math.max(cursor, end);
    });
    if (cursor < text.length) segments.push({ code: false, text: text.slice(cursor) });
    if (!segments.length) segments.push({ code: false, text: '' });
    return segments;
  }

  function isVersionNumber(text, match, offset) {
    var before = text.slice(Math.max(0, offset - 12), offset);
    if (VERSION_CONTEXT.test(before)) return true;
    var after = text.slice(offset + match.length, offset + match.length + 8);
    // 1.2.3.4 style release numbers rarely have a trailing letter/digit boundary context like ports.
    if (/^\.[0-9]/.test(after)) return true;
    return false;
  }

  function redactPass(text, options) {
    var mode = options.mode === 'mask' ? 'mask' : 'placeholder';
    var rules = normalizeRules(options.rules);
    var summary = { secrets: 0, email: 0, phone: 0, ip: 0, idCard: 0, custom: 0 };
    var output = text;

    if (rules.secrets) {
      SECRET_PATTERNS.forEach(function (pattern) {
        output = output.replace(pattern, function (match) {
          summary.secrets += 1;
          return replacementFor('secret', match, mode);
        });
      });
    }
    if (rules.idCard) {
      output = output.replace(ID_CARD_PATTERN, function (match) {
        summary.idCard += 1;
        return replacementFor('idCard', match, mode);
      });
    }
    if (rules.phone) {
      output = output.replace(PHONE_PATTERN, function (match) {
        summary.phone += 1;
        return replacementFor('phone', match, mode);
      });
    }
    if (rules.email) {
      output = output.replace(EMAIL_PATTERN, function (match) {
        summary.email += 1;
        return replacementFor('email', match, mode);
      });
    }
    if (rules.ip) {
      output = output.replace(IP_PATTERN, function (match, offset, whole) {
        if (isVersionNumber(whole, match, offset)) return match;
        var octets = match.split('.').map(Number);
        if (octets.some(function (n) { return n > 255; })) return match;
        summary.ip += 1;
        return replacementFor('ip', match, mode);
      });
    }
    if (rules.customWords) {
      var protectedTokens = [];
      output = output.replace(/\[REDACTED_[A-Z_]+\]/g, function (m) {
        var idx = protectedTokens.push(m) - 1;
        return '\u0000CS_REDACT_' + idx + '\u0000';
      });
      normalizeWords(options.customWords).forEach(function (word) {
        if (!word) return;
        var pattern = new RegExp(escapeRegExp(word), 'g');
        output = output.replace(pattern, function (match) {
          summary.custom += 1;
          return replacementFor('custom', match, mode);
        });
      });
      if (protectedTokens.length) {
        output = output.replace(/\u0000CS_REDACT_(\d+)\u0000/g, function (_, idx) {
          return protectedTokens[Number(idx)] || '';
        });
      }
    }
    var policyHits = {};
    var policyCount = 0;
    if (Array.isArray(options.policyRules) && options.policyRules.length) {
      var policyTokens = [];
      output = output.replace(/\[REDACTED_[A-Z0-9_]+\]/g, function (m) {
        var idx = policyTokens.push(m) - 1;
        return '\u0000CS_POL_' + idx + '\u0000';
      });
      options.policyRules.forEach(function (rule) {
        if (!rule || !rule.name || !rule.pattern) return;
        var patStr = String(rule.pattern);
        if (patStr.length > 160 || /\([^)]*[+*][^)]*\)[+*]/.test(patStr)) return;
        var flags = String(rule.flags || 'g').replace(/[^gimsu]/g, '');
        if (flags.indexOf('g') === -1) flags += 'g';
        var regex;
        try {
          regex = new RegExp(patStr, flags);
        } catch (ignored) {
          return;
        }
        var placeholder = String(rule.placeholder || '[REDACTED_POLICY]').slice(0, 48);
        output = output.replace(regex, function () {
          policyCount += 1;
          policyHits[rule.name] = (policyHits[rule.name] || 0) + 1;
          return placeholder;
        });
      });
      if (policyTokens.length) {
        output = output.replace(/\u0000CS_POL_(\d+)\u0000/g, function (_, idx) {
          return policyTokens[Number(idx)] || '';
        });
      }
    }
    return { text: output, summary: summary, policyCount: policyCount, policyHits: policyHits };
  }

  function redact(markdown, options) {
    var opts = options || {};
    var segments = splitSegments(markdown);
    var summary = { secrets: 0, email: 0, phone: 0, ip: 0, idCard: 0, custom: 0 };
    var policyHits = {};
    var policyCount = 0;
    var pieces = segments.map(function (segment) {
      if (segment.code) return segment.text;
      var result = redactPass(segment.text, opts);
      Object.keys(summary).forEach(function (key) {
        summary[key] += result.summary[key];
      });
      policyCount += result.policyCount || 0;
      if (result.policyHits) {
        Object.keys(result.policyHits).forEach(function (name) {
          policyHits[name] = (policyHits[name] || 0) + result.policyHits[name];
        });
      }
      return result.text;
    });
    var count = Object.keys(summary).reduce(function (sum, key) { return sum + summary[key]; }, 0) + policyCount;
    var out = { text: pieces.join(''), count: count, summary: summary };
    if (policyCount > 0 || (Array.isArray(opts.policyRules) && opts.policyRules.length)) {
      out.policyCount = policyCount;
      out.policyHits = policyHits;
    }
    return out;
  }

  // Generate a privacy-safe audit summary containing only rule names and hit counts (never raw text).
  function buildAuditSummary(report, meta) {
    var r = report || {};
    var s = r.summary || {};
    var m = meta || {};
    var lines = [
      '## 脱敏审计摘要',
      '',
      '- 生成时间：' + (m.timestamp || new Date().toISOString()),
      '- 来源：' + (m.platform || 'local'),
      '- 总命中数：' + (r.count || 0),
      '',
      '| 规则类别 | 命中次数 |',
      '|---|---:|',
      '| 密钥 (secrets) | ' + (s.secrets || 0) + ' |',
      '| 邮箱 (email) | ' + (s.email || 0) + ' |',
      '| 手机号 (phone) | ' + (s.phone || 0) + ' |',
      '| IP 地址 (ip) | ' + (s.ip || 0) + ' |',
      '| 身份证 (idCard) | ' + (s.idCard || 0) + ' |',
      '| 自定义词 (custom) | ' + (s.custom || 0) + ' |'
    ];
    if (r.policyHits && typeof r.policyHits === 'object') {
      Object.keys(r.policyHits).forEach(function (name) {
        var safeName = String(name).replace(/[|\r\n]/g, ' ');
        lines.push('| 策略规则: ' + safeName + ' | ' + r.policyHits[name] + ' |');
      });
    }
    return lines.join('\n');
  }

  function badgeText(count) {
    if (!count) return '未命中敏感信息';
    return '已脱敏 ' + count + ' 处';
  }

  function describe(summary) {
    var labels = { secrets: '密钥', email: '邮箱', phone: '手机号', ip: 'IP', idCard: '身份证', custom: '自定义词' };
    var parts = [];
    Object.keys(labels).forEach(function (key) {
      if (summary && summary[key]) parts.push(labels[key] + ' ' + summary[key]);
    });
    return parts.join(' · ');
  }

  var api = {
    DEFAULT_RULES: DEFAULT_RULES,
    normalizeRules: normalizeRules,
    normalizeWords: normalizeWords,
    escapeRegExp: escapeRegExp,
    splitSegments: splitSegments,
    maskKeep: maskKeep,
    redact: redact,
    buildAuditSummary: buildAuditSummary,
    badgeText: badgeText,
    describe: describe,
  };

  if (typeof window !== 'undefined' && window) window.ChatSavorRedactor = api;
  try {
    globalThis.ChatSavorRedactor = api;
  } catch (ignored) {}
})();
