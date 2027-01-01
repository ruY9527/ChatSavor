// Offline personal AI learning digest report generator (weekly / monthly).
// Aggregates local history records with zero external calls.
(function (root) {
  'use strict';

  var STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
    'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'into',
    'about', 'more', 'when', 'what', 'which', 'how', 'use', 'using', 'used',
    '我们', '可以', '进行', '使用', '这个', '一个', '需要', '如果', '因为', '所以',
    '通过', '以及', '或者', '不是', '没有', '已经', '支持', '如何', '什么', '可能'
  ]);

  function parseTime(record) {
    if (!record) return 0;
    var raw = record.timestamp || record.createdAt || record.exportedAt || record.date;
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    var parsed = Date.parse(String(raw || ''));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function extractKeywords(text, counts) {
    var s = String(text || '').toLowerCase();
    var ascii = s.match(/[a-z][a-z0-9_+-]{2,24}/g) || [];
    ascii.forEach(function (w) {
      if (STOP_WORDS.has(w)) return;
      counts[w] = (counts[w] || 0) + 1;
    });
    var cjk = s.match(/[\u4e00-\u9fff]{2,4}/g) || [];
    cjk.forEach(function (w) {
      if (STOP_WORDS.has(w)) return;
      counts[w] = (counts[w] || 0) + 1;
    });
  }

  function extractCodeLangs(markdown, counts) {
    var re = /^ {0,3}(?:```|~~~)\s*([a-zA-Z0-9_+#-]+)/gm;
    var m;
    while ((m = re.exec(String(markdown || ''))) !== null) {
      var lang = m[1].toLowerCase();
      counts[lang] = (counts[lang] || 0) + 1;
    }
  }

  function topEntries(map, limit) {
    return Object.keys(map || {})
      .map(function (k) { return { key: k, count: map[k] }; })
      .sort(function (a, b) { return b.count - a.count || a.key.localeCompare(b.key); })
      .slice(0, limit || 10);
  }

  function buildDigest(records, options) {
    var opts = options || {};
    var days = Math.max(1, Number(opts.days) || 7);
    var nowMs = typeof opts.now === 'number' ? opts.now : Date.now();
    var sinceMs = nowMs - days * 86400 * 1000;

    var filtered = (records || []).filter(function (r) {
      var ts = parseTime(r);
      return ts === 0 ? Boolean(opts.includeUndated) : (ts >= sinceMs && ts <= nowMs + 60000);
    });

    var totalChars = 0;
    var starredCount = 0;
    var platforms = {};
    var languages = {};
    var keywords = {};
    var starredItems = [];

    filtered.forEach(function (r) {
      var md = String(r.markdown || r.content || '');
      var title = String(r.title || '未命名对话');
      var platform = String(r.platform || r.platformId || 'Unknown');
      totalChars += md.length;
      platforms[platform] = (platforms[platform] || 0) + 1;
      extractCodeLangs(md, languages);
      extractKeywords(title + ' ' + md.slice(0, 1200), keywords);
      if (r.starred) {
        starredCount += 1;
        if (starredItems.length < 10) {
          starredItems.push({
            title: title,
            platform: platform,
            chars: md.length
          });
        }
      }
    });

    return {
      days: days,
      periodLabel: days <= 7 ? '周报' : (days <= 31 ? '月报' : (days + ' 日复盘')),
      generatedAt: new Date(nowMs).toISOString(),
      recordCount: filtered.length,
      totalChars: totalChars,
      starredCount: starredCount,
      platforms: topEntries(platforms, 10),
      topKeywords: topEntries(keywords, 12),
      topLanguages: topEntries(languages, 8),
      starredItems: starredItems,
      srsStats: opts.srsStats || null
    };
  }

  function formatDigestMarkdown(stats) {
    var s = stats || buildDigest([]);
    var lines = [
      '# ChatSavor 个人 AI 学习' + (s.periodLabel || '复盘'),
      '',
      '> 统计周期：最近 ' + s.days + ' 天 · 生成时间：' + s.generatedAt.slice(0, 10),
      '',
      '## 核心指标',
      '',
      '- 归档对话数：**' + s.recordCount + '** 篇',
      '- 累计字符数：**' + s.totalChars + '** 字符',
      '- 星标精选数：**' + s.starredCount + '** 篇',
      ''
    ];

    lines.push('## 平台分布');
    lines.push('');
    if (s.platforms.length) {
      lines.push('| 平台 | 对话数 |');
      lines.push('|---|---:|');
      s.platforms.forEach(function (p) { lines.push('| ' + p.key + ' | ' + p.count + ' |'); });
    } else {
      lines.push('_本周期暂无归档记录_');
    }

    lines.push('');
    lines.push('## 高频主题词');
    lines.push('');
    lines.push(s.topKeywords.length
      ? s.topKeywords.map(function (k) { return '`' + k.key + '` (' + k.count + ')'; }).join(' · ')
      : '_暂无高频词_');

    if (s.topLanguages.length) {
      lines.push('');
      lines.push('## 常用代码语言');
      lines.push('');
      lines.push(s.topLanguages.map(function (l) { return '`' + l.key + '` (' + l.count + ')'; }).join(' · '));
    }

    if (s.srsStats && typeof s.srsStats === 'object') {
      lines.push('');
      lines.push('## SRS 间隔复习');
      lines.push('');
      lines.push('- 待复习：**' + (Number(s.srsStats.due) || 0) + '** · 学习中：**' + (Number(s.srsStats.learning) || 0) + '** · 已掌握：**' + (Number(s.srsStats.mastered) || 0) + '**');
      if (s.srsStats.streak) lines.push('- 连续复习：**' + s.srsStats.streak + '** 天');
    }

    if (s.starredItems.length) {
      lines.push('');
      lines.push('## 星标精选');
      lines.push('');
      s.starredItems.forEach(function (item) {
        lines.push('- **' + item.title + '**（' + item.platform + ' · ' + item.chars + ' 字符）');
      });
    }

    return lines.join('\n');
  }

  root.ChatSavorDigest = {
    buildDigest: buildDigest,
    formatDigestMarkdown: formatDigestMarkdown
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
