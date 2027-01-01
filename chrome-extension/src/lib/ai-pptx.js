// ChatSavor v6.4.0 — AI Smart PPT Outline Generator (supports Scheme A Local AI + Scheme B BYOK + Offline Fallback).
// Feeds structured Markdown slide outlines straight into ChatSavorPptx / ChatSavorSlides.
// Exposed as globalThis.ChatSavorAiPptx.
(function (root) {
  'use strict';

  var STYLE_LABELS = {
    business: { zh: '商务汇报', hint: '结论先行、量化指标、可执行行动项' },
    academic: { zh: '学术答辩', hint: '研究背景、方法原理、公式与实验对比' },
    pitch: { zh: '路演 Pitch', hint: '痛点故事、核心壁垒、价值亮点与收尾号召' }
  };

  function sanitizeOutlineMarkdown(rawText) {
    var s = String(rawText || '').trim();
    s = s.replace(/^```(?:markdown|md)?\s*\r?\n/i, '').replace(/\r?\n```\s*$/, '').trim();
    s = s.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n');
    return s;
  }

  function countSlides(outlineMarkdown) {
    var lines = sanitizeOutlineMarkdown(outlineMarkdown).split('\n');
    var h2Count = 0;
    var hasH1 = false;
    lines.forEach(function (line) {
      if (/^#\s+/.test(line)) hasH1 = true;
      else if (/^##\s+/.test(line)) h2Count += 1;
    });
    return (hasH1 ? 1 : 0) + h2Count;
  }

  function buildOutlinePrompt(sourceText, options) {
    var opts = options || {};
    var slideCount = Math.max(3, Math.min(24, Number(opts.slideCount) || 8));
    var styleKey = STYLE_LABELS[opts.style] ? opts.style : 'business';
    var styleInfo = STYLE_LABELS[styleKey];
    var titleHint = String(opts.title || '').trim();
    var body = String(sourceText || '').trim().slice(0, 12000);
    var isTopicOnly = body.length < 160 && body.indexOf('\n') === -1;

    return [
      '你是一名资深演示文稿设计师。' + (isTopicOnly
        ? '请围绕用户给出的主题，独立构思并扩写一份结构完整、可直接转为可编辑 PPT 的 Markdown 幻灯片大纲。'
        : '请将以下素材提炼为一份结构清晰、可直接转为可编辑 PPT 的 Markdown 幻灯片大纲。'),
      '',
      '要求：',
      '1. 总页数控制在约 ' + slideCount + ' 页（1 个 `# 封面标题` + 若干个 `## 页面标题`）；',
      '2. 演示风格：' + styleInfo.zh + '（' + styleInfo.hint + '）；',
      '3. 每页内容保持精炼：3–5 条要点（`- `），必要时使用 Markdown 表格呈现对比；',
      '4. 不要在最外层包裹 ```markdown 代码围栏，不要输出多余寒暄；',
      titleHint ? ('5. 封面主标题建议围绕「' + titleHint + '」提炼。') : '5. 请自动提炼有吸引力的封面主标题。',
      '',
      isTopicOnly ? ('--- 演示主题 ---\n' + body) : ('--- 原始素材 ---\n' + body)
    ].join('\n');
  }

  function cleanOutlineLine(line) {
    return String(line || '')
      .replace(/^>\s*\[![a-zA-Z0-9_-]+\]\s*/i, '')
      .replace(/^>\s*/, '')
      .trim();
  }

  function buildHeuristicOutline(sourceText, options) {
    var opts = options || {};
    var maxSlides = Math.max(3, Math.min(20, Number(opts.slideCount) || 8));
    var raw = String(sourceText || '')
      .replace(/\r\n?/g, '\n')
      .replace(/^>\s*\[!question\]\s*提问[^\n]*\n?/gim, '')
      .trim();
    var fallbackTitle = String(opts.title || '').trim() || '智能生成演示文稿';
    if (!raw) {
      return '# ' + fallbackTitle + '\n\n## 核心内容\n\n- 暂无可提炼内容，请先选中文字或输入大纲。\n';
    }

    var chunks = raw.split(/\n#{1,3}\s+/).map(function (c) { return c.trim(); }).filter(Boolean);
    var slides = [];
    if (chunks.length > 1) {
      chunks.forEach(function (chunk, idx) {
        var lines = chunk.split('\n').map(cleanOutlineLine).filter(Boolean);
        if (!lines.length) return;
        var heading = (lines[0] || ('第 ' + (idx + 1) + ' 节')).replace(/^#+\s*/, '').slice(0, 42);
        var bullets = lines.slice(1).filter(function (l) { return l && l !== '---'; }).slice(0, 5).map(function (l) {
          return l.startsWith('- ') || l.startsWith('* ') || /^\d+\.\s/.test(l) ? l : ('- ' + l.slice(0, 90));
        });
        slides.push('## ' + heading + '\n\n' + (bullets.length ? bullets.join('\n') : ('- ' + heading)));
      });
    } else {
      var paras = raw.split(/\n{2,}/).map(function (p) { return cleanOutlineLine(p.replace(/\s+/g, ' ')); }).filter(Boolean);
      var groupSize = Math.max(1, Math.ceil(paras.length / Math.max(1, maxSlides - 1)));
      for (var i = 0; i < paras.length && slides.length < maxSlides - 1; i += groupSize) {
        var group = paras.slice(i, i + groupSize);
        var slideTitle = group[0].split(/[。！？?!：:]/)[0].slice(0, 26) || ('要点 ' + (slides.length + 1));
        var items = group.slice(0, 5).map(function (g) { return '- ' + g.slice(0, 100); });
        slides.push('## ' + slideTitle + '\n\n' + items.join('\n'));
      }
    }

    var finalSlides = slides.slice(0, Math.max(1, maxSlides - 1));
    return '# ' + fallbackTitle + '\n\n' + finalSlides.join('\n\n') + '\n';
  }

  function generateOutline(sourceText, aiConfig, options, deps) {
    var ai = root.ChatSavorLocalAI;
    var cfg = ai && typeof ai.normalizeConfig === 'function' ? ai.normalizeConfig(aiConfig) : (aiConfig || {});
    if (!ai || !cfg || !cfg.enabled || typeof ai.chatCompletion !== 'function') {
      return Promise.resolve({
        ok: true,
        outline: buildHeuristicOutline(sourceText, options),
        usedAi: false,
        fallbackReason: 'AI_DISABLED'
      });
    }
    var prompt = buildOutlinePrompt(sourceText, options);
    return Promise.resolve(ai.chatCompletion(prompt, cfg, deps)).then(function (res) {
      if (res && res.ok && res.text) {
        var clean = sanitizeOutlineMarkdown(res.text);
        if (clean) {
          return {
            ok: true,
            outline: clean,
            usedAi: true,
            provider: res.provider || cfg.provider,
            model: res.model || cfg.model
          };
        }
      }
      return {
        ok: true,
        outline: buildHeuristicOutline(sourceText, options),
        usedAi: false,
        fallbackReason: (res && res.error) || 'AI_FALLBACK'
      };
    }).catch(function (err) {
      return {
        ok: true,
        outline: buildHeuristicOutline(sourceText, options),
        usedAi: false,
        fallbackReason: String((err && err.message) || err)
      };
    });
  }

  function exportPptx(outlineMarkdown, options) {
    var pptx = root.ChatSavorPptx;
    if (!pptx || typeof pptx.build !== 'function') {
      throw new Error('PPTX_MODULE_UNAVAILABLE');
    }
    var opts = options || {};
    var clean = sanitizeOutlineMarkdown(outlineMarkdown);
    var firstH1 = clean.match(/^#\s+(.+)$/m);
    var title = String(opts.title || (firstH1 && firstH1[1]) || 'AI Presentation').trim();
    var theme = opts.theme || 'executive';
    var blob = pptx.build(clean, { title: title, theme: theme });
    var filename = title.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 50) + '.pptx';
    return { blob: blob, filename: filename, slideCount: countSlides(clean) };
  }

  root.ChatSavorAiPptx = {
    STYLE_LABELS: STYLE_LABELS,
    sanitizeOutlineMarkdown: sanitizeOutlineMarkdown,
    countSlides: countSlides,
    buildOutlinePrompt: buildOutlinePrompt,
    buildHeuristicOutline: buildHeuristicOutline,
    generateOutline: generateOutline,
    exportPptx: exportPptx
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
