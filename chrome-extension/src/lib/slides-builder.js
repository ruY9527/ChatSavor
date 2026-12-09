// ChatSavor — self-contained offline slide deck builder (zero-build, offline).
// Exposed as window.ChatSavorSlides.
//
// Produces ONE .html file: inline CSS + inline JS, no external requests, no CDN.
// Keys: ← / → / Space paging, O = grid overview, T = theme toggle, F = fullscreen.
(function () {
  'use strict';

  var MAX_SLIDES = 80;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function today(meta) {
    if (meta && meta.date) return meta.date;
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function isDivider(line) {
    return /^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(String(line || ''));
  }

  function splitSlides(markdown) {
    var lines = String(markdown == null ? '' : markdown).replace(/\r\n?/g, '\n').split('\n');
    var pages = [];
    var current = [];
    var fence = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var open = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (fence) {
        if (open && open[1].charAt(0) === fence.charAt(0) && open[1].length >= fence.length && /^\s*(?:`{3,}|~{3,})\s*$/.test(line)) fence = null;
        current.push(line);
        continue;
      }
      if (open) { fence = open[1]; current.push(line); continue; }
      var boundary = isDivider(line) || /^##\s+/.test(line);
      if (boundary && current.join('\n').trim()) {
        pages.push(current.join('\n'));
        current = /^##\s+/.test(line) ? [line] : [];
        continue;
      }
      current.push(line);
    }
    if (current.join('\n').trim()) pages.push(current.join('\n'));
    return pages.filter(function(page) { return page.trim().length > 0; }).slice(0, MAX_SLIDES);
  }

  function slideTitle(markdown, index) {
    var m = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/m.exec(String(markdown || ''));
    if (m) return m[2].trim();
    var first = String(markdown || '').replace(/^[ \t]*\n+/, '').trim().split('\n')[0] || '';
    var plain = first.replace(/^[>*\-\s#]+/, '').trim();
    return plain ? plain.slice(0, 48) : '第 ' + (index + 1) + ' 页';
  }

  // Renders slide markdown to sanitized HTML using the shared renderer when present.
  function renderSlide(markdown) {
    var md = window.ChatSavorMarkdown;
    if (md && typeof md.render === 'function') return md.render(String(markdown || ''));
    return '<pre>' + escapeHtml(markdown) + '</pre>';
  }

  var STYLE = [
    ':root{--bg:#0b1120;--fg:#e2e8f0;--muted:#94a3b8;--card:#111a2e;--border:#1e293b;--accent:#818cf8;}',
    'html.light{--bg:#f8fafc;--fg:#0f172a;--muted:#64748b;--card:#ffffff;--border:#e2e8f0;--accent:#4f46e5;}',
    '.cs-hl-keyword{color:#c084fc;font-weight:600}.cs-hl-string{color:#86efac}.cs-hl-comment{color:#94a3b8;font-style:italic}.cs-hl-number{color:#fbbf24}.cs-hl-fn{color:#60a5fa}.cs-hl-type{color:#38bdf8}.cs-hl-tag{color:#f472b6}.cs-hl-attr{color:#93c5fd}',
    'html.light .cs-hl-keyword{color:#7c3aed}html.light .cs-hl-string{color:#047857}html.light .cs-hl-comment{color:#64748b}html.light .cs-hl-number{color:#b45309}html.light .cs-hl-fn{color:#2563eb}html.light .cs-hl-type{color:#0f766e}',
    '*{box-sizing:border-box;}',
    'html,body{margin:0;padding:0;height:100%;background:var(--bg);color:var(--fg);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans SC",sans-serif;}',
    '.deck{position:relative;width:100%;height:100%;overflow:hidden;}',
    '.slide{position:absolute;inset:0;display:none;padding:4vh 5vw;overflow:auto;}',
    '.slide.active{display:block;}',
    '.slide-inner{max-width:min(1180px,92vw);margin:0 auto;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:clamp(20px,3.2vh,42px) clamp(22px,3.4vw,56px);min-height:calc(100% - 2px);}',
    '.slide h1{font-size:clamp(24px,3.4vw,42px);line-height:1.28;margin:0 0 .7em;}',
    '.slide h2{font-size:clamp(20px,2.6vw,32px);line-height:1.32;margin:.2em 0 .66em;}',
    '.slide h3,.slide h4{font-size:clamp(17px,1.9vw,23px);margin:.7em 0 .4em;}',
    '.slide p,.slide li{font-size:clamp(14px,1.28vw,18.5px);line-height:1.75;margin:.5em 0;}',
    '.slide ul,.slide ol{padding-left:1.35em;}',
    '.slide pre{background:rgba(99,102,241,.09);border:1px solid var(--border);border-radius:10px;padding:.75em .9em;overflow:auto;font-size:clamp(12px,1.02vw,14.6px);line-height:1.58;white-space:pre-wrap;word-break:break-word;}',
    '.slide code{font-family:Consolas,Menlo,monospace;font-size:.94em;background:rgba(99,102,241,.12);padding:.1em .3em;border-radius:4px;}',
    '.slide pre code{background:transparent;padding:0;}',
    '.slide table{width:100%;border-collapse:collapse;margin:.8em 0;font-size:clamp(12px,1.02vw,15px);}',
    '.slide th,.slide td{border:1px solid var(--border);padding:.4em .6em;text-align:left;vertical-align:top;}',
    '.slide th{background:rgba(99,102,241,.1);font-weight:600;}',
    '.slide blockquote{margin:.7em 0;padding:.4em .9em;border-left:3px solid var(--accent);background:rgba(99,102,241,.08);border-radius:0 8px 8px 0;}',
    '.slide img{max-width:100%;height:auto;border-radius:8px;}',
    '.slide .cs-question-block{border:1px solid var(--border);border-left:3px solid var(--accent);border-radius:10px;padding:.6em .9em;margin-bottom:1em;background:rgba(99,102,241,.06);}',
    '.slide .chatsavor-math{max-width:100%;overflow-x:auto;}',
    '.cover{display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:.4em;}',
    '.cover .eyebrow{font-size:clamp(11px,.95vw,13px);letter-spacing:.16em;text-transform:uppercase;color:var(--accent);font-weight:700;}',
    '.cover h1{margin:.1em 0 .2em;}',
    '.cover .sub{font-size:clamp(12px,1.05vw,15px);color:var(--muted);}',
    '.progress{position:fixed;left:0;bottom:0;height:3px;background:var(--accent);transition:width .18s ease;width:0;}',
    '.indicator{position:fixed;right:16px;bottom:12px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;background:var(--card);border:1px solid var(--border);border-radius:999px;padding:2px 10px;}',
    '.hintbar{position:fixed;left:16px;bottom:12px;font-size:11.5px;color:var(--muted);}',
    '.overview{position:fixed;inset:0;display:none;background:rgba(2,6,23,.94);z-index:20;padding:4vh 4vw;overflow:auto;}',
    '.overview.open{display:block;}',
    'html.light .overview{background:rgba(241,245,249,.96);}',
    '.overview-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;max-width:1200px;margin:0 auto;}',
    '.overview-item{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:12px 14px;cursor:pointer;font-size:13px;line-height:1.5;}',
    '.overview-item strong{display:block;font-size:11px;letter-spacing:.1em;color:var(--accent);margin-bottom:.35em;}',
    '.overview-item.current{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent) inset;}',
    '@media print{.overview,.indicator,.hintbar,.progress{display:none;}.slide{position:static;display:block;page-break-after:always;}}',
  ].join('\n');

  var SCRIPT = [
    '(function(){',
    '  "use strict";',
    '  var deck=document.querySelector(".deck");',
    '  var slides=[].slice.call(document.querySelectorAll(".slide"));',
    '  var overview=document.querySelector(".overview");',
    '  var grid=document.querySelector(".overview-grid");',
    '  var bar=document.querySelector(".progress");',
    '  var indicator=document.querySelector(".indicator");',
    '  var index=0;',
    '  function clamp(i){return Math.max(0,Math.min(slides.length-1,i));}',
    '  function sync(){',
    '    slides.forEach(function(slide,i){slide.classList.toggle("active",i===index);});',
    '    if(bar) bar.style.width=(slides.length?((index+1)/slides.length*100):0)+"%";',
    '    if(indicator) indicator.textContent=(index+1)+" / "+slides.length;',
    '    [].slice.call(document.querySelectorAll(".overview-item")).forEach(function(item,i){',
    '      item.classList.toggle("current",i===index);',
    '    });',
    '    try{history.replaceState(null,"","#slide-"+(index+1));}catch(ignored){}',
    '  }',
    '  function go(i){index=clamp(i);sync();}',
    '  function next(){go(index+1);}',
    '  function prev(){go(index-1);}',
    '  function toggleOverview(){',
    '    if(!overview) return;',
    '    overview.classList.toggle("open");',
    '    if(overview.classList.contains("open")&&grid) grid.focus();',
    '  }',
    '  function toggleTheme(){document.documentElement.classList.toggle("light");}',
    '  function fullscreen(){',
    '    if(document.fullscreenElement){ if(document.exitFullscreen) document.exitFullscreen(); return; }',
    '    if(document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();',
    '  }',
    '  if(grid&&slides.length){',
    '    slides.forEach(function(slide,i){',
    '      var item=document.createElement("div");',
    '      item.className="overview-item";',
    '      var label=document.createElement("strong");',
    '      label.textContent="P"+(i+1);',
    '      item.appendChild(label);',
    '      var heading=slide.querySelector("h1,h2,h3");',
    '      item.appendChild(document.createTextNode((heading&&heading.textContent||"").trim().slice(0,72)||("第 "+(i+1)+" 页")));',
    '      item.addEventListener("click",function(){go(i);toggleOverview();});',
    '      grid.appendChild(item);',
    '    });',
    '  }',
    '  document.addEventListener("keydown",function(event){',
    '    if(event.altKey||event.ctrlKey||event.metaKey) return;',
    '    var key=event.key;',
    '    if(key==="ArrowRight"||key==="PageDown"||key===" "){event.preventDefault();next();}',
    '    else if(key==="ArrowLeft"||key==="PageUp"){event.preventDefault();prev();}',
    '    else if(key==="Home"){event.preventDefault();go(0);}',
    '    else if(key==="End"){event.preventDefault();go(slides.length-1);}',
    '    else if(key==="o"||key==="O"){event.preventDefault();toggleOverview();}',
    '    else if(key==="t"||key==="T"){event.preventDefault();toggleTheme();}',
    '    else if(key==="f"||key==="F"){event.preventDefault();fullscreen();}',
    '    else if(key==="Escape"&&overview&&overview.classList.contains("open")){overview.classList.remove("open");}',
    '  });',
    '  if(deck){deck.addEventListener("click",function(event){',
    '    if(event.target.closest("a,button,.overview")) return;',
    '    var rect=deck.getBoundingClientRect();',
    '    if(!rect.width) return;',
    '    if((event.clientX-rect.left)/rect.width>0.62) next(); else if((event.clientX-rect.left)/rect.width<0.38) prev();',
    '  });}',
    '  var hash=/^#slide-(\\d+)$/.exec(location.hash||"");',
    '  if(hash) index=clamp(parseInt(hash[1],10)-1);',
    '  sync();',
    '})();',
  ].join('\n');

  function buildSlidesHtml(markdown, pageMeta, options) {
    options = options || {};
    var meta = pageMeta || {};
    var pages = options.pages || splitSlides(markdown);
    if (!pages.length) pages = [String(markdown || '')];
    var title = meta.title || slideTitle(pages[0], 0) || 'AI Response';

    var slides = [];
    slides.push(
      '<section class="slide" data-slide="1">' +
        '<div class="slide-inner cover">' +
          '<p class="eyebrow">' + escapeHtml(meta.platform || 'AI') + '</p>' +
          '<h1>' + escapeHtml(title) + '</h1>' +
          '<p class="sub">' + escapeHtml(today(meta)) + (meta.url ? ' · ' + escapeHtml(meta.url) : '') + '</p>' +
        '</div>' +
      '</section>'
    );
    pages.forEach(function(page, i) {
      slides.push(
        '<section class="slide" data-slide="' + (i + 2) + '">' +
          '<div class="slide-inner">' + renderSlide(page) + '</div>' +
        '</section>'
      );
    });

    var overview = '<div class="overview" role="dialog" aria-label="幻灯片总览"><div class="overview-grid" tabindex="-1"></div></div>';
    var total = slides.length;

    return '<!DOCTYPE html>\n' +
      '<html lang="zh-CN">\n' +
      '<head>\n' +
      '<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + escapeHtml(title) + '</title>\n' +
      '<style>\n' + STYLE + '\n</style>\n' +
      '</head>\n' +
      '<body>\n' +
      '<main class="deck" data-total="' + total + '">\n' + slides.join('\n') + '\n</main>\n' +
      overview + '\n' +
      '<div class="progress" aria-hidden="true"></div>\n' +
      '<div class="indicator" aria-live="polite">1 / ' + total + '</div>\n' +
      '<div class="hintbar">← → 翻页 · O 总览 · T 主题 · F 全屏</div>\n' +
      '<script>\n' + SCRIPT + '\n</script>\n' +
      '</body>\n</html>\n';
  }

  function baseNameOf(meta, ext) {
    var name = String((meta && (meta.title || meta.platform)) || 'ai-response')
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'ai-response';
    var stamp = meta && meta.date ? meta.date + '_' : '';
    return stamp + name + '.' + ext;
  }

  window.ChatSavorSlides = {
    buildSlidesHtml: buildSlidesHtml,
    splitSlides: splitSlides,
    slideTitle: slideTitle,
    escapeHtml: escapeHtml,
    STYLE: STYLE,
    SCRIPT: SCRIPT,
    filenameFor: function(meta) { return baseNameOf(meta, 'slides.html'); },
  };
  if (typeof globalThis !== 'undefined') globalThis.ChatSavorSlides = window.ChatSavorSlides;
})();
