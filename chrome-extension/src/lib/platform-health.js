// Anonymized platform adapter health diagnostic helper.
// Never collects chat prose, user prompts, cookies, or full URLs/query strings.
(function (root) {
  'use strict';

  function safeHost(urlInput) {
    if (!urlInput) return 'unknown';
    try {
      var u = new URL(String(urlInput));
      return u.hostname || 'unknown';
    } catch (ignored) {
      return String(urlInput).split('/')[0].split('?')[0].slice(0, 64) || 'unknown';
    }
  }

  function countSafe(doc, selector) {
    if (!doc || typeof doc.querySelectorAll !== 'function' || !selector) return 0;
    try {
      return doc.querySelectorAll(selector).length;
    } catch (ignored) {
      return -1;
    }
  }

  function inspect(options) {
    var opts = options || {};
    var doc = opts.document || (root && root.document) || null;
    var host = safeHost(opts.url || (root && root.location && root.location.href));
    var adapterId = String(opts.adapterId || 'generic').slice(0, 48);
    var adapterName = String(opts.adapterName || adapterId).slice(0, 64);

    var replyCount = typeof opts.replyCount === 'number'
      ? Math.max(0, Math.floor(opts.replyCount))
      : countSafe(doc, opts.responseSelector);
    var userCount = typeof opts.userCount === 'number'
      ? Math.max(0, Math.floor(opts.userCount))
      : countSafe(doc, opts.userSelector);

    var codeBlocks = countSafe(doc, 'pre code');
    var mathNodes = countSafe(doc, '.katex, math, [data-math]');
    var tables = countSafe(doc, 'table');
    var warnings = [];

    if (replyCount === -1) warnings.push('responseSelector 无效');
    if (userCount === -1) warnings.push('userSelector 无效');
    if (replyCount === 0) warnings.push('未检测到 AI 回复容器，可能尚未开始对话或站点 DOM 已改版');
    if (replyCount > 0 && userCount === 0 && opts.expectUserTurns !== false) {
      warnings.push('已检测到 AI 回复，但未匹配到用户提问轮次（包含提问功能将受限）');
    }

    var status = 'healthy';
    if (replyCount <= 0) status = 'empty';
    else if (warnings.length > 0) status = 'degraded';

    var recommendation = status === 'healthy'
      ? '适配器工作正常'
      : (status === 'empty'
        ? '请确认页面已加载完至少一条 AI 回复，或尝试「站点规则拾取」重选容器。'
        : '建议检查 userSelector 配置或导出匿名结构报告以供排查。');

    return {
      timestamp: opts.timestamp || new Date().toISOString(),
      host: host,
      adapterId: adapterId,
      adapterName: adapterName,
      status: status,
      metrics: {
        replyCount: Math.max(0, replyCount),
        userCount: Math.max(0, userCount),
        codeBlocks: Math.max(0, codeBlocks),
        mathNodes: Math.max(0, mathNodes),
        tables: Math.max(0, tables)
      },
      warnings: warnings,
      recommendation: recommendation
    };
  }

  function formatReport(snapshot) {
    var s = snapshot || inspect();
    var m = s.metrics || {};
    var lines = [
      '### ChatSavor 平台适配匿名健康报告',
      '',
      '- **域名**：`' + s.host + '`',
      '- **适配器**：' + s.adapterName + ' (`' + s.adapterId + '`)',
      '- **状态**：`' + s.status + '`',
      '- **统计**：回复 ' + (m.replyCount || 0) + ' / 提问 ' + (m.userCount || 0) +
        ' / 代码块 ' + (m.codeBlocks || 0) + ' / 公式 ' + (m.mathNodes || 0) + ' / 表格 ' + (m.tables || 0),
      '- **建议**：' + (s.recommendation || '')
    ];
    if (Array.isArray(s.warnings) && s.warnings.length) {
      lines.push('- **告警**：' + s.warnings.join('；'));
    }
    return lines.join('\n');
  }

  root.ChatSavorPlatformHealth = {
    safeHost: safeHost,
    inspect: inspect,
    formatReport: formatReport
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
