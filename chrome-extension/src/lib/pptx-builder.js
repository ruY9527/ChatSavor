// ChatSavor — zero-dependency native OOXML .pptx builder (16:9 widescreen, ECMA-376).
// Exposed as globalThis.ChatSavorPptx. Uses ChatSavorZip to pack a valid editable .pptx Blob.
(function() {
  'use strict';

  var SLIDE_W = 12192000; // 13.333 in
  var SLIDE_H = 6858000;  // 7.5 in
  var MARGIN_X = 720000;  // ~0.79 in
  var CONTENT_W = SLIDE_W - MARGIN_X * 2;
  var PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

  var THEMES = {
    executive: {
      id: 'executive',
      label: '商务深蓝',
      bg: 'FFFFFF',
      coverBg: '0F172A',
      coverText: 'FFFFFF',
      coverSub: 'CBD5E1',
      title: '0F172A',
      text: '1E293B',
      muted: '64748B',
      accent: '2563EB',
      accentLight: 'DBEAFE',
      tableHeaderBg: '1E3A8A',
      tableHeaderText: 'FFFFFF',
      tableAltBg: 'F1F5F9',
      tableBorder: 'CBD5E1',
      codeBg: '0F172A',
      codeText: 'E2E8F0',
    },
    academic: {
      id: 'academic',
      label: '学术典雅',
      bg: 'FAF8F5',
      coverBg: '1B4332',
      coverText: 'FAF8F5',
      coverSub: 'D8F3DC',
      title: '1B4332',
      text: '292524',
      muted: '57534E',
      accent: '2D6A4F',
      accentLight: 'D8F3DC',
      tableHeaderBg: '2D6A4F',
      tableHeaderText: 'FFFFFF',
      tableAltBg: 'F0EFE9',
      tableBorder: 'D6D3D1',
      codeBg: '1F2937',
      codeText: 'F3F4F6',
    },
    'dark-tech': {
      id: 'dark-tech',
      label: '暗夜科技',
      bg: '0F172A',
      coverBg: '020617',
      coverText: 'F8FAFC',
      coverSub: '94A3B8',
      title: 'F8FAFC',
      text: 'E2E8F0',
      muted: '94A3B8',
      accent: '38BDF8',
      accentLight: '1E293B',
      tableHeaderBg: '0EA5E9',
      tableHeaderText: '0F172A',
      tableAltBg: '1E293B',
      tableBorder: '334155',
      codeBg: '020617',
      codeText: '7DD3FC',
    },
  };

  function listThemes() {
    return Object.keys(THEMES).map(function(k) {
      return { id: THEMES[k].id, label: THEMES[k].label, accent: '#' + THEMES[k].accent };
    });
  }

  function getTheme(id) {
    return THEMES[id] || THEMES.executive;
  }

  function escXml(text) {
    return String(text == null ? '' : text)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function stripFrontmatter(md) {
    return String(md || '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  }

  function cleanInlineMd(text) {
    return String(text || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<br\s*\/?>/gi, ' ')
      .trim();
  }

  function splitTableRow(line) {
    var trimmed = String(line || '').trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map(function(cell) { return cleanInlineMd(cell.trim()); });
  }

  function isTableSep(line) {
    return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(String(line || '').trim());
  }

  function parseInlineRuns(text, baseSize, defaultColor) {
    var raw = String(text || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    var re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
    var out = '';
    var last = 0;
    var m;
    while ((m = re.exec(raw))) {
      if (m.index > last) {
        out += runXml(raw.slice(last, m.index), baseSize, defaultColor, {});
      }
      var tok = m[1];
      if (tok.slice(0, 2) === '**' && tok.slice(-2) === '**') {
        out += runXml(tok.slice(2, -2), baseSize, defaultColor, { bold: true });
      } else if (tok.charAt(0) === '*' && tok.slice(-1) === '*') {
        out += runXml(tok.slice(1, -1), baseSize, defaultColor, { italic: true });
      } else if (tok.charAt(0) === '`' && tok.slice(-1) === '`') {
        out += runXml(tok.slice(1, -1), Math.max(baseSize - 100, 1100), defaultColor, { mono: true });
      }
      last = re.lastIndex;
    }
    if (last < raw.length) {
      out += runXml(raw.slice(last), baseSize, defaultColor, {});
    }
    return out || runXml('', baseSize, defaultColor, {});
  }

  function runXml(text, size, color, opts) {
    var o = opts || {};
    var b = o.bold ? ' b="1"' : '';
    var it = o.italic ? ' i="1"' : '';
    var font = o.mono ? 'Consolas' : 'Microsoft YaHei';
    return '<a:r><a:rPr lang="zh-CN" sz="' + size + '"' + b + it + ' dirty="0">' +
      '<a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill>' +
      '<a:latin typeface="' + font + '"/><a:ea typeface="Microsoft YaHei"/>' +
      '</a:rPr><a:t>' + escXml(text) + '</a:t></a:r>';
  }

  function parseMarkdownToBlocks(markdown) {
    var lines = stripFrontmatter(markdown).replace(/\r\n/g, '\n').split('\n');
    var sections = [];
    var current = { title: '', blocks: [] };

    function flushSection() {
      if (current.title || current.blocks.length) {
        sections.push(current);
      }
      current = { title: '', blocks: [] };
    }

    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (!trimmed) { i++; continue; }

      if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
        flushSection();
        i++;
        continue;
      }

      var hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        var level = hMatch[1].length;
        var hText = cleanInlineMd(hMatch[2]);
        if (level <= 2) {
          flushSection();
          current.title = hText;
        } else {
          current.blocks.push({ type: 'bullet', text: '**' + hText + '**', level: 0 });
        }
        i++;
        continue;
      }

      // Code fence
      var fenceMatch = /^(`{3,})\s*([^\s`]*)/.exec(trimmed);
      if (fenceMatch) {
        var fence = fenceMatch[1];
        var lang = fenceMatch[2] || '';
        var codeLines = [];
        i++;
        while (i < lines.length && lines[i].trim().indexOf(fence) !== 0) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        current.blocks.push({ type: 'code', lang: lang, text: codeLines.join('\n') });
        continue;
      }

      // Markdown table
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        var header = splitTableRow(trimmed);
        var rows = [header];
        i += 2;
        while (i < lines.length && lines[i].trim().indexOf('|') !== -1) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        current.blocks.push({ type: 'table', rows: rows });
        continue;
      }

      // Standalone image
      var imgMatch = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(trimmed);
      if (imgMatch) {
        current.blocks.push({ type: 'image', alt: imgMatch[1], src: imgMatch[2] });
        i++;
        continue;
      }

      // Bullet / ordered list
      var liMatch = /^(\s*)(?:[-*+]|\d+\.)\s+(.+)$/.exec(line);
      if (liMatch) {
        current.blocks.push({ type: 'bullet', text: liMatch[2].trim(), level: liMatch[1].length >= 2 ? 1 : 0 });
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.charAt(0) === '>') {
        current.blocks.push({ type: 'bullet', text: trimmed.replace(/^>\s*/, ''), level: 0 });
        i++;
        continue;
      }

      // Normal paragraph
      current.blocks.push({ type: 'text', text: trimmed });
      i++;
    }
    flushSection();
    return sections;
  }

  function paginateSlides(sections, meta, options) {
    var m = meta || {};
    var opts = options || {};
    var maxBullets = Math.max(3, Math.min(12, Number(opts.maxBulletsPerSlide) || 7));
    var maxChars = Math.max(200, Math.min(1000, Number(opts.maxCharsPerSlide) || 420));

    var title = String(m.title || '').trim();
    if (!title && sections.length && sections[0].title) {
      title = sections[0].title;
    }
    if (!title) title = 'AI 对话演示文稿';

    var subParts = [];
    if (m.platform) subParts.push('来源：' + m.platform);
    if (m.date) subParts.push(m.date);
    var subtitle = subParts.join(' · ') || 'Generated by ChatSavor';

    var slides = [{ kind: 'cover', title: title, subtitle: subtitle }];

    sections.forEach(function(sec, sIdx) {
      var baseTitle = sec.title || (sIdx === 0 ? title : '要点 ' + (sIdx + 1));
      if (!sec.blocks.length) {
        slides.push({ kind: 'content', title: baseTitle, items: [] });
        return;
      }

      var curItems = [];
      var curChars = 0;
      var pageNum = 0;

      function pushContentSlide() {
        if (!curItems.length) return;
        pageNum++;
        slides.push({
          kind: 'content',
          title: pageNum === 1 ? baseTitle : baseTitle + ' (续)',
          items: curItems.slice(),
        });
        curItems = [];
        curChars = 0;
      }

      sec.blocks.forEach(function(block) {
        if (block.type === 'table') {
          pushContentSlide();
          slides.push({ kind: 'table', title: baseTitle, rows: block.rows });
        } else if (block.type === 'code') {
          pushContentSlide();
          slides.push({ kind: 'code', title: baseTitle + (block.lang ? ' · ' + block.lang : ''), text: block.text, lang: block.lang });
        } else if (block.type === 'image') {
          pushContentSlide();
          slides.push({ kind: 'image', title: baseTitle, alt: block.alt, src: block.src });
        } else {
          var len = String(block.text || '').length;
          if (curItems.length >= maxBullets || (curItems.length > 0 && curChars + len > maxChars)) {
            pushContentSlide();
          }
          curItems.push(block);
          curChars += len;
        }
      });
      pushContentSlide();
    });

    if (opts.includeClosing !== false) {
      slides.push({ kind: 'closing', title: '感谢阅读', subtitle: subtitle });
    }
    return slides;
  }

  function bgXml(colorHex) {
    return '<p:bg><p:bgPr><a:solidFill><a:srgbClr val="' + colorHex + '"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>';
  }

  function shapeTextXml(id, name, x, y, cx, cy, paragraphsXml, fillHex, lineHex) {
    var fill = fillHex ? '<a:solidFill><a:srgbClr val="' + fillHex + '"/></a:solidFill>' : '<a:noFill/>';
    var ln = lineHex ? '<a:ln w="12700"><a:solidFill><a:srgbClr val="' + lineHex + '"/></a:solidFill></a:ln>' : '<a:ln><a:noFill/></a:ln>';
    return '<p:sp>' +
      '<p:nvSpPr><p:cNvPr id="' + id + '" name="' + escXml(name) + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' + fill + ln + '</p:spPr>' +
      '<p:txBody><a:bodyPr wrap="square" rtlCol="0" lIns="120000" rIns="120000" tIns="80000" bIns="80000"><a:normAutofit/></a:bodyPr>' +
      '<a:lstStyle/>' + paragraphsXml + '</p:txBody></p:sp>';
  }

  function rectXml(id, name, x, y, cx, cy, fillHex) {
    return '<p:sp>' +
      '<p:nvSpPr><p:cNvPr id="' + id + '" name="' + escXml(name) + '"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>' +
      '<a:solidFill><a:srgbClr val="' + fillHex + '"/></a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>';
  }

  function footerXml(id, pageNum, total, theme) {
    var txt = pageNum + ' / ' + total;
    var p = '<a:p><a:pPr algn="r"/>' + runXml(txt, 1100, theme.muted, {}) + '</a:p>';
    return shapeTextXml(id, 'PageNumber', SLIDE_W - 1800000, SLIDE_H - 460000, 1200000, 320000, p, null, null);
  }

  function renderHeaderShapes(nextId, title, theme) {
    var bar = rectXml(nextId(), 'AccentBar', MARGIN_X, 420000, 80000, 460000, theme.accent);
    var p = '<a:p><a:pPr algn="l"/>' + runXml(title, 2600, theme.title, { bold: true }) + '</a:p>';
    var head = shapeTextXml(nextId(), 'SlideTitle', MARGIN_X + 160000, 380000, CONTENT_W - 160000, 560000, p, null, null);
    var rule = rectXml(nextId(), 'HeaderRule', MARGIN_X, 1020000, CONTENT_W, 18000, theme.tableBorder);
    return bar + head + rule;
  }

  function renderTableGraphic(id, rows, theme) {
    var maxCols = 0;
    rows.forEach(function(r) { if (r.length > maxCols) maxCols = r.length; });
    if (maxCols === 0) maxCols = 1;
    var colW = Math.floor(CONTENT_W / maxCols);
    var rowH = Math.min(540000, Math.floor(4600000 / Math.max(rows.length, 1)));
    var gridCols = '';
    for (var c = 0; c < maxCols; c++) gridCols += '<a:gridCol w="' + colW + '"/>';

    var trs = rows.map(function(row, rIdx) {
      var isHead = rIdx === 0;
      var fill = isHead ? theme.tableHeaderBg : (rIdx % 2 === 0 ? theme.tableAltBg : theme.bg);
      var fg = isHead ? theme.tableHeaderText : theme.text;
      var cells = '';
      for (var c = 0; c < maxCols; c++) {
        var val = row[c] != null ? String(row[c]) : '';
        cells += '<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>' +
          '<a:p><a:pPr algn="l"/>' + runXml(val, isHead ? 1300 : 1200, fg, { bold: isHead }) + '</a:p>' +
          '</a:txBody><a:tcPr marL="90000" marR="90000" marT="45000" marB="45000">' +
          '<a:lnL w="12700"><a:solidFill><a:srgbClr val="' + theme.tableBorder + '"/></a:solidFill></a:lnL>' +
          '<a:lnR w="12700"><a:solidFill><a:srgbClr val="' + theme.tableBorder + '"/></a:solidFill></a:lnR>' +
          '<a:lnT w="12700"><a:solidFill><a:srgbClr val="' + theme.tableBorder + '"/></a:solidFill></a:lnT>' +
          '<a:lnB w="12700"><a:solidFill><a:srgbClr val="' + theme.tableBorder + '"/></a:solidFill></a:lnB>' +
          '<a:solidFill><a:srgbClr val="' + fill + '"/></a:solidFill></a:tcPr></a:tc>';
      }
      return '<a:tr h="' + rowH + '">' + cells + '</a:tr>';
    }).join('');

    return '<p:graphicFrame>' +
      '<p:nvGraphicFramePr><p:cNvPr id="' + id + '" name="Table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>' +
      '<p:xfrm><a:off x="' + MARGIN_X + '" y="1280000"/><a:ext cx="' + CONTENT_W + '" cy="' + (rowH * rows.length) + '"/></p:xfrm>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">' +
      '<a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>' + gridCols + '</a:tblGrid>' + trs + '</a:tbl>' +
      '</a:graphicData></a:graphic></p:graphicFrame>';
  }

  function renderSlideXml(slide, idx, total, theme, mediaInfo) {
    var seq = 2;
    function nextId() { return seq++; }
    var spBody = '';
    var bgHex = theme.bg;

    if (slide.kind === 'cover') {
      bgHex = theme.coverBg;
      spBody += rectXml(nextId(), 'CoverAccent', MARGIN_X, 2100000, 1200000, 90000, theme.accent);
      var tp = '<a:p><a:pPr algn="l"/>' + runXml(slide.title, 3800, theme.coverText, { bold: true }) + '</a:p>';
      spBody += shapeTextXml(nextId(), 'CoverTitle', MARGIN_X, 2360000, CONTENT_W, 1800000, tp, null, null);
      var sp = '<a:p><a:pPr algn="l"/>' + runXml(slide.subtitle, 1700, theme.coverSub, {}) + '</a:p>';
      spBody += shapeTextXml(nextId(), 'CoverSubtitle', MARGIN_X, 4300000, CONTENT_W, 600000, sp, null, null);
    } else if (slide.kind === 'closing') {
      bgHex = theme.coverBg;
      var cp = '<a:p><a:pPr algn="ctr"/>' + runXml(slide.title, 4000, theme.coverText, { bold: true }) + '</a:p>';
      spBody += shapeTextXml(nextId(), 'ClosingTitle', MARGIN_X, 2500000, CONTENT_W, 1100000, cp, null, null);
      var csp = '<a:p><a:pPr algn="ctr"/>' + runXml(slide.subtitle, 1600, theme.coverSub, {}) + '</a:p>';
      spBody += shapeTextXml(nextId(), 'ClosingSub', MARGIN_X, 3750000, CONTENT_W, 560000, csp, null, null);
    } else if (slide.kind === 'table') {
      spBody += renderHeaderShapes(nextId, slide.title, theme);
      spBody += renderTableGraphic(nextId(), slide.rows, theme);
      spBody += footerXml(nextId(), idx + 1, total, theme);
    } else if (slide.kind === 'code') {
      spBody += renderHeaderShapes(nextId, slide.title, theme);
      var codeLines = String(slide.text || '').split('\n').slice(0, 26);
      var codeParas = codeLines.map(function(line) {
        return '<a:p><a:pPr algn="l"/><a:lnSpc><a:spcPct val="115000"/></a:lnSpc>' +
          runXml(line || ' ', 1250, theme.codeText, { mono: true }) + '</a:p>';
      }).join('');
      spBody += shapeTextXml(nextId(), 'CodeBlock', MARGIN_X, 1280000, CONTENT_W, 4900000, codeParas, theme.codeBg, theme.tableBorder);
      spBody += footerXml(nextId(), idx + 1, total, theme);
    } else if (slide.kind === 'image') {
      spBody += renderHeaderShapes(nextId, slide.title, theme);
      if (mediaInfo && mediaInfo.rId) {
        var boxW = CONTENT_W - 800000;
        var boxH = 4600000;
        var ratio = (mediaInfo.width && mediaInfo.height) ? (mediaInfo.width / mediaInfo.height) : 1.5;
        var drawW = boxW;
        var drawH = Math.round(drawW / ratio);
        if (drawH > boxH) {
          drawH = boxH;
          drawW = Math.round(drawH * ratio);
        }
        var offX = MARGIN_X + Math.round((CONTENT_W - drawW) / 2);
        var offY = 1280000 + Math.round((boxH - drawH) / 2);
        spBody += '<p:pic>' +
          '<p:nvPicPr><p:cNvPr id="' + nextId() + '" name="Picture"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>' +
          '<p:blipFill><a:blip r:embed="' + mediaInfo.rId + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>' +
          '<p:spPr><a:xfrm><a:off x="' + offX + '" y="' + offY + '"/><a:ext cx="' + drawW + '" cy="' + drawH + '"/></a:xfrm>' +
          '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>';
      } else {
        var ip = '<a:p><a:pPr algn="ctr"/>' + runXml('[图片] ' + (slide.alt || slide.src || ''), 1600, theme.muted, {}) + '</a:p>';
        spBody += shapeTextXml(nextId(), 'ImagePlaceholder', MARGIN_X, 2400000, CONTENT_W, 900000, ip, theme.accentLight, theme.tableBorder);
      }
      spBody += footerXml(nextId(), idx + 1, total, theme);
    } else {
      spBody += renderHeaderShapes(nextId, slide.title, theme);
      var paras = (slide.items || []).map(function(item) {
        if (item.type === 'bullet') {
          var lvl = item.level || 0;
          var indent = lvl > 0 ? 540000 : 280000;
          return '<a:p><a:pPr lvl="' + lvl + '" marL="' + indent + '" indent="-200000">' +
            '<a:spcAft><a:spcPts val="900"/></a:spcAft>' +
            '<a:buClr><a:srgbClr val="' + theme.accent + '"/></a:buClr>' +
            '<a:buChar char="•"/></a:pPr>' +
            parseInlineRuns(item.text, lvl > 0 ? 1550 : 1750, theme.text) + '</a:p>';
        }
        return '<a:p><a:pPr><a:spcAft><a:spcPts val="1000"/></a:spcAft></a:pPr>' +
          parseInlineRuns(item.text, 1750, theme.text) + '</a:p>';
      }).join('');
      if (!paras) {
        paras = '<a:p>' + runXml(' ', 1600, theme.text, {}) + '</a:p>';
      }
      spBody += shapeTextXml(nextId(), 'BodyText', MARGIN_X, 1260000, CONTENT_W, 4950000, paras, null, null);
      spBody += footerXml(nextId(), idx + 1, total, theme);
    }

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
      '<p:cSld>' + bgXml(bgHex) +
      '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
      '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
      spBody + '</p:spTree></p:cSld>' +
      '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  }

  function themeXml(theme) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ChatSavorTheme">' +
      '<a:themeElements>' +
      '<a:clrScheme name="ChatSavor">' +
      '<a:dk1><a:srgbClr val="' + theme.title + '"/></a:dk1>' +
      '<a:lt1><a:srgbClr val="' + theme.bg + '"/></a:lt1>' +
      '<a:dk2><a:srgbClr val="' + theme.text + '"/></a:dk2>' +
      '<a:lt2><a:srgbClr val="' + theme.tableAltBg + '"/></a:lt2>' +
      '<a:accent1><a:srgbClr val="' + theme.accent + '"/></a:accent1>' +
      '<a:accent2><a:srgbClr val="0EA5E9"/></a:accent2>' +
      '<a:accent3><a:srgbClr val="10B981"/></a:accent3>' +
      '<a:accent4><a:srgbClr val="F59E0B"/></a:accent4>' +
      '<a:accent5><a:srgbClr val="EF4444"/></a:accent5>' +
      '<a:accent6><a:srgbClr val="8B5CF6"/></a:accent6>' +
      '<a:hlink><a:srgbClr val="' + theme.accent + '"/></a:hlink>' +
      '<a:folHlink><a:srgbClr val="6366F1"/></a:folHlink>' +
      '</a:clrScheme>' +
      '<a:fontScheme name="ChatSavor">' +
      '<a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:majorFont>' +
      '<a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:minorFont>' +
      '</a:fontScheme>' +
      '<a:fmtScheme name="ChatSavor"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
      '<a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="25400"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="38100"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
      '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
      '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>' +
      '</a:themeElements></a:theme>';
  }

  function decodeDataUri(src) {
    var m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(String(src || ''));
    if (!m) return null;
    try {
      var bin = atob(m[2]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var ext = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
      return { bytes: bytes, ext: ext === 'jpeg' ? 'jpg' : ext, contentType: 'image/' + ext };
    } catch (ignored) {
      return null;
    }
  }

  function packSlides(slides, theme, mediaMap) {
    var zipApi = globalThis.ChatSavorZip;
    if (!zipApi || typeof zipApi.pack !== 'function') {
      throw new Error('ChatSavorZip is required to build .pptx');
    }

    var mediaEntries = [];
    var mediaExts = Object.create(null);
    Object.keys(mediaMap || {}).forEach(function(k) {
      var info = mediaMap[k];
      if (!info) return;
      mediaExts[info.ext] = info.contentType;
      mediaEntries.push({ name: 'ppt/media/' + info.fileName, data: info.bytes });
    });

    var sldIds = '';
    var presRels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>';
    var contentTypes = '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>';
    Object.keys(mediaExts).forEach(function(ext) {
      contentTypes += '<Default Extension="' + ext + '" ContentType="' + mediaExts[ext] + '"/>';
    });

    contentTypes += '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
      '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
      '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
      '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>';

    var entries = [
      {
        name: '_rels/.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'ppt/theme/theme1.xml',
        data: themeXml(theme),
      },
      {
        name: 'ppt/slideLayouts/slideLayout1.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">' +
          '<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>' +
          '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>',
      },
      {
        name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'ppt/slideMasters/slideMaster1.xml',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
          '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>' +
          '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
          '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>',
      },
      {
        name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>' +
          '</Relationships>',
      },
    ];

    slides.forEach(function(slide, idx) {
      var n = idx + 1;
      var rId = 'rId' + (n + 2);
      var mediaInfo = (mediaMap && mediaMap[idx]) ? mediaMap[idx] : null;
      sldIds += '<p:sldId id="' + (255 + n) + '" r:id="' + rId + '"/>';
      presRels += '<Relationship Id="' + rId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + n + '.xml"/>';
      contentTypes += '<Override PartName="/ppt/slides/slide' + n + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>';

      entries.push({
        name: 'ppt/slides/slide' + n + '.xml',
        data: renderSlideXml(slide, idx, slides.length, theme, mediaInfo),
      });

      var rels = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>';
      if (mediaInfo && mediaInfo.rId) {
        rels += '<Relationship Id="' + mediaInfo.rId + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/' + mediaInfo.fileName + '"/>';
      }
      entries.push({
        name: 'ppt/slides/_rels/slide' + n + '.xml.rels',
        data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '</Relationships>',
      });
    });

    entries.unshift({
      name: '[Content_Types].xml',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' + contentTypes + '</Types>',
    });

    entries.push({
      name: 'ppt/presentation.xml',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
        '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
        '<p:sldIdLst>' + sldIds + '</p:sldIdLst>' +
        '<p:sldSz cx="' + SLIDE_W + '" cy="' + SLIDE_H + '"/>' +
        '<p:notesSz cx="6858000" cy="9144000"/></p:presentation>',
    });

    entries.push({
      name: 'ppt/_rels/presentation.xml.rels',
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + presRels + '</Relationships>',
    });

    mediaEntries.forEach(function(me) { entries.push(me); });

    return zipApi.pack(entries, PPTX_MIME);
  }

  function parseSlides(markdown, meta, options) {
    return paginateSlides(parseMarkdownToBlocks(markdown), meta, options);
  }

  function build(markdown, meta, options) {
    var opts = options || {};
    var theme = getTheme(opts.theme);
    var slides = parseSlides(markdown, meta, opts);
    var mediaMap = Object.create(null);
    var imgCount = 0;
    slides.forEach(function(slide, idx) {
      if (slide.kind === 'image' && /^data:image\//i.test(String(slide.src || ''))) {
        var decoded = decodeDataUri(slide.src);
        if (decoded) {
          imgCount++;
          mediaMap[idx] = {
            rId: 'rId2',
            fileName: 'image' + imgCount + '.' + decoded.ext,
            bytes: decoded.bytes,
            ext: decoded.ext,
            contentType: decoded.contentType,
          };
        }
      }
    });
    return packSlides(slides, theme, mediaMap);
  }

  function buildAsync(markdown, meta, options) {
    var opts = options || {};
    var theme = getTheme(opts.theme);
    var slides = parseSlides(markdown, meta, opts);
    var mediaMap = Object.create(null);
    var imgCount = 0;
    var tasks = slides.map(function(slide, idx) {
      if (slide.kind !== 'image' || !slide.src) return Promise.resolve();
      if (/^data:image\//i.test(String(slide.src))) {
        var decoded = decodeDataUri(slide.src);
        if (decoded) {
          imgCount++;
          mediaMap[idx] = {
            rId: 'rId2',
            fileName: 'image' + imgCount + '.' + decoded.ext,
            bytes: decoded.bytes,
            ext: decoded.ext,
            contentType: decoded.contentType,
          };
        }
        return Promise.resolve();
      }
      if (typeof fetch !== 'function' || !/^https?:\/\//i.test(String(slide.src))) return Promise.resolve();
      return fetch(slide.src).then(function(res) {
        if (!res || !res.ok) return null;
        return res.arrayBuffer().then(function(buf) {
          var ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || 'image/png').split(';')[0].trim().toLowerCase();
          var ext = ct.indexOf('jpeg') !== -1 || ct.indexOf('jpg') !== -1 ? 'jpg' : ct.indexOf('gif') !== -1 ? 'gif' : 'png';
          imgCount++;
          mediaMap[idx] = {
            rId: 'rId2',
            fileName: 'image' + imgCount + '.' + ext,
            bytes: new Uint8Array(buf),
            ext: ext,
            contentType: ext === 'jpg' ? 'image/jpeg' : 'image/' + ext,
          };
        });
      }).catch(function() {});
    });

    return Promise.all(tasks).then(function() {
      return packSlides(slides, theme, mediaMap);
    });
  }

  function filenameFor(meta) {
    var raw = (meta && meta.title ? String(meta.title) : 'chatsavor-slides')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'chatsavor-slides';
    return raw + '.pptx';
  }

  globalThis.ChatSavorPptx = {
    listThemes: listThemes,
    parseSlides: parseSlides,
    build: build,
    buildAsync: buildAsync,
    filenameFor: filenameFor,
  };
})();
