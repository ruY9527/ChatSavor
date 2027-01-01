/**
 * ChatSavor Multi-Model Compare & Collection Report Builder
 * ------------------------------------------------------------------
 * Pure offline functions for:
 *  - Multi-model metrics matrix & Markdown table generation (pipe-safe)
 *  - Local consensus vs. unique key-term extraction (CJK + English, zero API)
 *  - Safe HTML term highlighting (never corrupts tags or <pre><code> blocks)
 *  - Full comparison report & thematic collection Markdown assembly with
 *    optional privacy redaction.
 *
 * Zero-build IIFE, exposed as globalThis.ChatSavorCompareReport.
 */
(function (root) {
  'use strict';

  var VERDICT_META = {
    best: { icon: '🏆', zh: '🏆 最佳', en: '🏆 Best' },
    accurate: { icon: '🎯', zh: '🎯 准确', en: '🎯 Accurate' },
    creative: { icon: '💡', zh: '💡 有创意', en: '💡 Creative' },
    concise: { icon: '✂️', zh: '✂️ 精炼', en: '✂️ Concise' },
    hallucination: { icon: '⚠️', zh: '⚠️ 有幻觉', en: '⚠️ Hallucination' },
  };

  var EN_STOPWORDS = Object.create(null);
  [
    'the', 'and', 'for', 'that', 'with', 'this', 'from', 'are', 'was', 'were',
    'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'all',
    'one', 'two', 'use', 'using', 'used', 'more', 'most', 'some', 'such',
    'into', 'than', 'then', 'when', 'where', 'which', 'while', 'also', 'each',
    'other', 'only', 'over', 'very', 'just', 'like', 'make', 'made', 'about',
    'there', 'their', 'they', 'them', 'these', 'those', 'what', 'how', 'why',
    'been', 'being', 'does', 'did', 'done', 'should', 'would', 'could', 'may',
    'might', 'must', 'need', 'here', 'well', 'both', 'between', 'through',
    'after', 'before', 'because', 'however', 'therefore', 'example', 'http',
    'https', 'www', 'com', 'org', 'net',
  ].forEach(function (w) { EN_STOPWORDS[w] = true; });

  var ZH_STOPWORDS = Object.create(null);
  [
    '我们', '你们', '他们', '这个', '那个', '这些', '那些', '一个', '一种',
    '可以', '能够', '需要', '应该', '必须', '进行', '使用', '通过', '以及',
    '或者', '但是', '因为', '所以', '如果', '虽然', '同时', '此外', '另外',
    '以下', '以上', '其中', '关于', '对于', '基于', '根据', '实现', '支持',
    '提供', '包括', '主要', '常见', '通常', '一般', '比较', '非常', '更加',
    '直接', '简单', '方式', '方法', '情况', '问题', '内容', '结果', '说明',
  ].forEach(function (w) { ZH_STOPWORDS[w] = true; });

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function formatDatetime(ts) {
    var d = ts ? new Date(ts) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function verdictLabel(tag, lang) {
    var meta = VERDICT_META[tag];
    if (!meta) return '';
    return lang === 'en' ? meta.en : meta.zh;
  }

  function formatStars(rating) {
    var r = parseInt(rating, 10) || 0;
    if (r <= 0) return '—';
    if (r > 5) r = 5;
    var out = '';
    for (var i = 0; i < 5; i++) out += i < r ? '★' : '☆';
    return out;
  }

  function escapeTableCell(text) {
    return String(text == null ? '' : text)
      .replace(/\r?\n+/g, ' ')
      .replace(/\|/g, '\\|')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function displayModelName(item) {
    if (!item) return 'AI';
    var base = item.platform || 'AI';
    if (item.modelHint && item.modelHint.toLowerCase() !== base.toLowerCase()) {
      return base + ' (' + item.modelHint + ')';
    }
    return base;
  }

  /**
   * Strip fenced code blocks, inline code, and URLs so term analysis focuses on prose concepts.
   */
  function stripCodeAndUrls(markdown) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var out = [];
    var inFence = false;
    var fenceChar = '';
    var fenceLen = 0;
    for (var i = 0; i < lines.length; i++) {
      var m = /^\s*(`{3,}|~{3,})(.*)$/.exec(lines[i]);
      if (m) {
        if (!inFence) {
          inFence = true;
          fenceChar = m[1][0];
          fenceLen = m[1].length;
          continue;
        } else if (m[1][0] === fenceChar && m[1].length >= fenceLen && !(m[2] || '').trim()) {
          inFence = false;
          continue;
        }
      }
      if (!inFence) out.push(lines[i]);
    }
    return out.join('\n')
      .replace(/`[^`\n]+`/g, ' ')
      .replace(/https?:\/\/[^\s)]+/g, ' ')
      .replace(/[#>*_~\[\]()]/g, ' ');
  }

  /**
   * Extract normalized English words and CJK 2-char concept tokens into a null-prototype frequency map.
   */
  function extractKeyTerms(markdown) {
    var clean = stripCodeAndUrls(markdown);
    var freq = Object.create(null);

    // English / technical tokens (length >= 3)
    var enMatches = clean.match(/[A-Za-z][A-Za-z0-9_-]{2,28}/g) || [];
    for (var i = 0; i < enMatches.length; i++) {
      var token = enMatches[i].toLowerCase();
      if (EN_STOPWORDS[token]) continue;
      if (/^\d+$/.test(token)) continue;
      freq[token] = (freq[token] || 0) + 1;
    }

    // CJK runs -> extract 2-char bigrams (skip common stopwords and 1-char particles)
    var cjkRuns = clean.match(/[\u4e00-\u9fff]{2,}/g) || [];
    for (var r = 0; r < cjkRuns.length; r++) {
      var run = cjkRuns[r];
      if (run.length <= 4) {
        if (!ZH_STOPWORDS[run]) freq[run] = (freq[run] || 0) + 1;
      }
      for (var j = 0; j < run.length - 1; j++) {
        var bg = run.slice(j, j + 2);
        if (ZH_STOPWORDS[bg]) continue;
        if (/[的了是在和与及对将把被给向从到中上下里]/g.test(bg)) continue;
        freq[bg] = (freq[bg] || 0) + 1;
      }
    }

    return freq;
  }

  /**
   * Analyze consensus terms (shared across models) and unique terms (distinctive to each model).
   */
  function analyzeConsensus(items, options) {
    var opts = options || {};
    var maxConsensus = opts.maxConsensus || 10;
    var maxUnique = opts.maxUnique || 8;
    var list = Array.isArray(items) ? items : [];
    var uniqueByItem = Object.create(null);

    if (list.length < 2) {
      list.forEach(function (it) { if (it && it.id) uniqueByItem[it.id] = []; });
      return { consensus: [], uniqueByItem: uniqueByItem };
    }

    var termMaps = list.map(function (it) { return extractKeyTerms(it && it.markdown || ''); });
    var docFreq = Object.create(null);
    var totalFreq = Object.create(null);

    for (var i = 0; i < termMaps.length; i++) {
      var keys = Object.keys(termMaps[i]);
      for (var k = 0; k < keys.length; k++) {
        var term = keys[k];
        docFreq[term] = (docFreq[term] || 0) + 1;
        totalFreq[term] = (totalFreq[term] || 0) + termMaps[i][term];
      }
    }

    var threshold = list.length === 2 ? 2 : Math.ceil(list.length * 0.67);
    var consensusCandidates = [];
    var allTerms = Object.keys(docFreq);
    for (var t = 0; t < allTerms.length; t++) {
      var termKey = allTerms[t];
      if (docFreq[termKey] >= threshold) {
        consensusCandidates.push({
          term: termKey,
          docs: docFreq[termKey],
          score: docFreq[termKey] * 10 + totalFreq[termKey] + (termKey.length >= 4 ? 1 : 0),
        });
      }
    }
    consensusCandidates.sort(function (a, b) {
      return b.score - a.score || b.term.length - a.term.length || a.term.localeCompare(b.term);
    });

    // Deduplicate substrings (e.g., if 'react' and 'reactjs', keep longer or distinct)
    var consensus = [];
    for (var c = 0; c < consensusCandidates.length && consensus.length < maxConsensus; c++) {
      var cand = consensusCandidates[c].term;
      var redundant = consensus.some(function (existing) {
        return existing.indexOf(cand) !== -1 || cand.indexOf(existing) !== -1;
      });
      if (!redundant) consensus.push(cand);
    }

    for (var idx = 0; idx < list.length; idx++) {
      var item = list[idx];
      var map = termMaps[idx];
      var ownKeys = Object.keys(map);
      var uniques = [];
      for (var u = 0; u < ownKeys.length; u++) {
        var uk = ownKeys[u];
        if (docFreq[uk] === 1) {
          uniques.push({ term: uk, score: map[uk] * 5 + (uk.length >= 4 ? 2 : 0) });
        }
      }
      uniques.sort(function (a, b) {
        return b.score - a.score || b.term.length - a.term.length || a.term.localeCompare(b.term);
      });
      var chosen = [];
      for (var x = 0; x < uniques.length && chosen.length < maxUnique; x++) {
        var uTerm = uniques[x].term;
        var dup = chosen.some(function (ex) {
          return ex.indexOf(uTerm) !== -1 || uTerm.indexOf(ex) !== -1;
        });
        if (!dup) chosen.push(uTerm);
      }
      if (item && item.id) uniqueByItem[item.id] = chosen;
    }

    return { consensus: consensus, uniqueByItem: uniqueByItem };
  }

  function escapeRegex(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Safely highlight consensus/unique terms inside rendered HTML without touching tags or <pre>/<code>.
   */
  function highlightTermsInHtml(html, consensusTerms, uniqueTerms) {
    var input = String(html || '');
    var cTerms = (Array.isArray(consensusTerms) ? consensusTerms : []).filter(Boolean);
    var uTerms = (Array.isArray(uniqueTerms) ? uniqueTerms : []).filter(Boolean);
    if (!cTerms.length && !uTerms.length) return input;

    var termClass = Object.create(null);
    var all = [];
    cTerms.forEach(function (t) {
      var key = t.toLowerCase();
      if (!termClass[key]) { termClass[key] = 'cs-diff-consensus'; all.push(t); }
    });
    uTerms.forEach(function (t) {
      var key = t.toLowerCase();
      if (!termClass[key]) { termClass[key] = 'cs-diff-unique'; all.push(t); }
    });
    all.sort(function (a, b) { return b.length - a.length; });
    if (!all.length) return input;

    var pattern = new RegExp(all.map(escapeRegex).join('|'), 'gi');
    var tokens = input.split(/(<[^>]+>)/g);
    var skipDepth = 0;

    for (var i = 0; i < tokens.length; i++) {
      var part = tokens[i];
      if (!part) continue;
      if (part[0] === '<') {
        if (/^<(pre|code|script|style|math|svg)\b/i.test(part) && !/\/>$/.test(part)) skipDepth++;
        else if (/^<\/(pre|code|script|style|math|svg)\s*>/i.test(part)) skipDepth = Math.max(0, skipDepth - 1);
        continue;
      }
      if (skipDepth > 0) continue;
      tokens[i] = part.replace(pattern, function (matched) {
        var cls = termClass[matched.toLowerCase()];
        if (!cls) return matched;
        return '<mark class="' + cls + '">' + matched + '</mark>';
      });
    }
    return tokens.join('');
  }

  function maybeRedact(text, redactFn) {
    if (!text) return '';
    return redactFn ? redactFn(text) : text;
  }

  function makeRedactor(options) {
    if (!options || !options.redact) return null;
    var r = options.redactor || root.ChatSavorRedactor;
    if (!r || typeof r.redact !== 'function') return null;
    var redactOpts = options.redactOptions || {};
    return function (text) {
      var res = r.redact(String(text || ''), redactOpts);
      return typeof res === 'string' ? res : (res && typeof res.text === 'string' ? res.text : String(text || ''));
    };
  }

  function collectAllCitations(items) {
    var seen = Object.create(null);
    var out = [];
    (items || []).forEach(function (item) {
      var list = Array.isArray(item && item.citations) ? item.citations : [];
      list.forEach(function (c) {
        var url = typeof c === 'string' ? c : (c && c.url);
        if (!url || seen[url]) return;
        seen[url] = true;
        out.push({
          url: url,
          title: (typeof c === 'object' && c && c.title) ? c.title : url,
          platform: item.platform || 'AI',
        });
      });
    });
    return out;
  }

  function buildCompareReport(basket, options) {
    var opts = options || {};
    var lang = opts.lang === 'en' ? 'en' : 'zh';
    var includeFullBody = opts.includeFullBody !== false;
    var includeThinking = opts.includeThinking === true;
    var includeConsensus = opts.includeConsensus !== false;
    var redactFn = makeRedactor(opts);

    var b = basket || { name: lang === 'en' ? 'Untitled Basket' : '默认知识篮', items: [] };
    var items = Array.isArray(b.items) ? b.items : [];
    var names = items.map(displayModelName);
    var lines = [];

    if (lang === 'en') {
      lines.push('# Multi-Model Comparison Report: ' + (b.name || 'Knowledge Basket'));
      lines.push('');
      lines.push('> Generated: ' + formatDatetime(opts.now) + ' · Models: ' + (names.length ? names.join(', ') : 'None') + ' (' + items.length + ')');
    } else {
      lines.push('# 多模型横向对比报告：' + (b.name || '默认知识篮'));
      lines.push('');
      lines.push('> 生成时间：' + formatDatetime(opts.now) + ' · 参评模型：' + (names.length ? names.join('、') : '无') + '（共 ' + items.length + ' 份）');
    }
    lines.push('');

    var promptText = maybeRedact((b.topicPrompt || '').trim(), redactFn);
    if (promptText) {
      lines.push(lang === 'en' ? '## Benchmark Prompt' : '## 评测基准问题');
      lines.push('');
      lines.push(promptText.split('\n').map(function (l) { return '> ' + l; }).join('\n'));
      lines.push('');
    }

    if (items.length) {
      lines.push(lang === 'en' ? '## Metrics & Evaluation Summary' : '## 综合指标与评分总览');
      lines.push('');
      if (lang === 'en') {
        lines.push('| Model / Platform | Rating | Tag | Chars | Code | Math | Tables | Refs | Note |');
        lines.push('|---|---:|---|---:|---:|---:|---:|---:|---|');
      } else {
        lines.push('| 模型/平台 | 评分 | 标签 | 字数 | 代码块 | 公式 | 表格 | 引用 | 核心点评 |');
        lines.push('|---|---:|---|---:|---:|---:|---:|---:|---|');
      }
      items.forEach(function (item) {
        var m = item.metrics || (root.ChatSavorBasketStore ? root.ChatSavorBasketStore.computeMetrics(item.markdown, item.citations) : {});
        var row = [
          escapeTableCell(displayModelName(item)),
          formatStars(item.rating),
          escapeTableCell(verdictLabel(item.verdictTag, lang) || '—'),
          String(m.chars || 0),
          String(m.codeBlocks || 0),
          String(m.formulas || 0),
          String(m.tables || 0),
          String(m.citations || 0),
          escapeTableCell(maybeRedact(item.note || '', redactFn) || '—'),
        ];
        lines.push('| ' + row.join(' | ') + ' |');
      });
      lines.push('');
    }

    if (includeConsensus && items.length >= 2) {
      var analysisItems = redactFn
        ? items.map(function (it) { return Object.assign({}, it, { markdown: maybeRedact(it.markdown || '', redactFn) }); })
        : items;
      var analysis = analyzeConsensus(analysisItems);
      if (analysis.consensus.length || items.some(function (it) { return (analysis.uniqueByItem[it.id] || []).length > 0; })) {
        lines.push(lang === 'en' ? '## Consensus & Distinctive Highlights' : '## 共识与差异要点');
        lines.push('');
        if (analysis.consensus.length) {
          lines.push((lang === 'en' ? '- **Shared concepts**: ' : '- **共同提及核心概念**：') + analysis.consensus.map(function (t) { return '`' + t + '`'; }).join('、'));
        }
        items.forEach(function (it) {
          var u = analysis.uniqueByItem[it.id] || [];
          if (u.length) {
            lines.push('- **' + displayModelName(it) + (lang === 'en' ? ' unique focus**: ' : ' 独有侧重**：') + u.map(function (t) { return '`' + t + '`'; }).join('、'));
          }
        });
        lines.push('');
      }
    }

    var conclusion = maybeRedact((b.overallConclusion || '').trim(), redactFn);
    if (conclusion) {
      lines.push(lang === 'en' ? '## Overall Conclusion' : '## 综合结论');
      lines.push('');
      lines.push(conclusion);
      lines.push('');
    }

    if (includeFullBody && items.length) {
      lines.push('---');
      lines.push('');
      lines.push(lang === 'en' ? '## Detailed Model Responses' : '## 各模型详细回答');
      lines.push('');
      items.forEach(function (item, index) {
        var metaTags = [];
        if (item.rating > 0) metaTags.push(formatStars(item.rating));
        var vLabel = verdictLabel(item.verdictTag, lang);
        if (vLabel) metaTags.push(vLabel);
        var suffix = metaTags.length ? '（' + metaTags.join(' · ') + '）' : '';
        lines.push('### ' + (index + 1) + '. ' + displayModelName(item) + suffix);
        lines.push('');
        if (item.sourceUrl) {
          lines.push((lang === 'en' ? '- **Source**: [' : '- **来源**：[') + (item.title || item.sourceUrl) + '](' + item.sourceUrl + ')');
        }
        var noteText = maybeRedact((item.note || '').trim(), redactFn);
        if (noteText) {
          lines.push((lang === 'en' ? '- **Review Note**: ' : '- **评审备注**：') + noteText);
        }
        if (item.sourceUrl || noteText) lines.push('');

        if (includeThinking && item.thinking) {
          lines.push('<details>');
          lines.push('<summary>' + (lang === 'en' ? 'Thinking Process' : '思考过程') + '</summary>');
          lines.push('');
          lines.push(maybeRedact(item.thinking.trim(), redactFn));
          lines.push('');
          lines.push('</details>');
          lines.push('');
        }

        lines.push(maybeRedact((item.markdown || '').trim(), redactFn));
        lines.push('');
        if (index < items.length - 1) {
          lines.push('---');
          lines.push('');
        }
      });
    }

    var allCitations = collectAllCitations(items);
    if (allCitations.length) {
      lines.push('---');
      lines.push('');
      lines.push(lang === 'en' ? '## Aggregated References' : '## 跨模型参考来源');
      lines.push('');
      allCitations.forEach(function (c, i) {
        lines.push((i + 1) + '. [' + escapeTableCell(c.title) + '](' + c.url + ') *(' + c.platform + ')*');
      });
      lines.push('');
    }

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  function buildCollectionReport(basket, options) {
    var opts = options || {};
    var lang = opts.lang === 'en' ? 'en' : 'zh';
    var includeThinking = opts.includeThinking === true;
    var redactFn = makeRedactor(opts);

    var b = basket || { name: lang === 'en' ? 'Untitled Collection' : '默认知识篮', items: [] };
    var items = Array.isArray(b.items) ? b.items : [];
    var lines = [];

    lines.push((lang === 'en' ? '# Research Collection: ' : '# 专题知识合集：') + (b.name || '默认知识篮'));
    lines.push('');
    lines.push((lang === 'en' ? '> Generated: ' : '> 生成时间：') + formatDatetime(opts.now) + (lang === 'en' ? ' · Items: ' : ' · 共收录 ') + items.length + (lang === 'en' ? '' : ' 条'));
    lines.push('');

    var conclusion = maybeRedact((b.overallConclusion || '').trim(), redactFn);
    if (conclusion) {
      lines.push(lang === 'en' ? '## Summary' : '## 专题导语');
      lines.push('');
      lines.push(conclusion);
      lines.push('');
    }

    items.forEach(function (item, idx) {
      var heading = (item.sectionTitle || '').trim() || item.title || displayModelName(item);
      lines.push('## ' + (idx + 1) + '. ' + heading);
      lines.push('');
      var metaLine = (lang === 'en' ? '> Source: **' : '> 来源：**') + displayModelName(item) + '**';
      if (item.sourceUrl) metaLine += ' · [' + (lang === 'en' ? 'Open Original' : '查看原对话') + '](' + item.sourceUrl + ')';
      lines.push(metaLine);
      lines.push('');

      var q = maybeRedact((item.question || '').trim(), redactFn);
      if (q) {
        lines.push((lang === 'en' ? '**Question**: ' : '**对应提问**：') + q.replace(/\n+/g, ' '));
        lines.push('');
      }

      if (includeThinking && item.thinking) {
        lines.push('<details><summary>' + (lang === 'en' ? 'Thinking Process' : '思考过程') + '</summary>\n\n' + maybeRedact(item.thinking.trim(), redactFn) + '\n\n</details>');
        lines.push('');
      }

      lines.push(maybeRedact((item.markdown || '').trim(), redactFn));
      lines.push('');

      var noteText = maybeRedact((item.note || '').trim(), redactFn);
      if (noteText) {
        lines.push((lang === 'en' ? '> **Note**: ' : '> **个人批注**：') + noteText);
        lines.push('');
      }
      if (idx < items.length - 1) {
        lines.push('---');
        lines.push('');
      }
    });

    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  function buildReport(basket, options) {
    var opts = options || {};
    var mode = opts.mode || (basket && basket.mode) || 'compare';
    return mode === 'collection' ? buildCollectionReport(basket, opts) : buildCompareReport(basket, opts);
  }

  function buildSavedNotePayload(basket, options) {
    var b = basket || { name: '多模型对比', items: [] };
    var md = buildReport(b, options);
    var links = (Array.isArray(b.items) ? b.items : [])
      .map(function (it) { return String((it && it.title) || '').trim(); })
      .filter(Boolean);
    if (links.length) {
      md = md.trim() + '\n\n## 来源双链\n\n' + links.map(function (t) { return '- [[' + t + ']]'; }).join('\n') + '\n';
    }
    return {
      title: '对比报告：' + String(b.name || '默认知识篮').slice(0, 48),
      platform: 'MultiModelCompare',
      tags: ['compare', 'synthesis'],
      markdown: md
    };
  }

  root.ChatSavorCompareReport = {
    VERDICT_META: VERDICT_META,
    verdictLabel: verdictLabel,
    formatStars: formatStars,
    escapeTableCell: escapeTableCell,
    displayModelName: displayModelName,
    extractKeyTerms: extractKeyTerms,
    analyzeConsensus: analyzeConsensus,
    highlightTermsInHtml: highlightTermsInHtml,
    buildCompareReport: buildCompareReport,
    buildCollectionReport: buildCollectionReport,
    buildReport: buildReport,
    buildSavedNotePayload: buildSavedNotePayload,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
