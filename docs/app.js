/* ==========================================================================
   ChatSavor Official Website — Interactive Engine & ZH/EN i18n
   Data lives in ./data/*.json and is bundled into ./data/bundle.js (offline-safe).
   ========================================================================== */

(() => {
  'use strict';

  const DOCS_DATA = window.ChatSavorDocsData || {};
  const I18N = DOCS_DATA.I18N || { zh: {}, en: {} };
  const FORMAT_META = DOCS_DATA.FORMAT_META || {};
  const DECK_SLIDES = DOCS_DATA.DECK_SLIDES || { zh: [], en: [] };
  const Q_STYLES = DOCS_DATA.Q_STYLES || {};
  const FM_SAMPLES = DOCS_DATA.FM_SAMPLES || {};
  const CHANGELOG_DATA = Array.isArray(DOCS_DATA.CHANGELOG_DATA) ? DOCS_DATA.CHANGELOG_DATA : [];

  let currentLang = localStorage.getItem('cs_lang') || 'zh';
  let currentTheme = localStorage.getItem('cs_theme') || 'dark';

  const t = (key) => (I18N[currentLang] && I18N[currentLang][key]) || (I18N.zh && I18N.zh[key]) || key;

  /* ==================== TOAST HELPER ==================== */
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  /* ==================== THEME & LANGUAGE ==================== */
  function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('cs_theme', theme);
  }

  function applyLang(lang) {
    currentLang = lang;
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t('pageTitle');
    localStorage.setItem('cs_lang', lang);

    const langLabel = document.querySelector('#langToggle .lang-label');
    if (langLabel) langLabel.textContent = lang === 'zh' ? 'EN' : '中文';

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key && I18N[lang] && I18N[lang][key]) el.textContent = I18N[lang][key];
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key && I18N[lang] && I18N[lang][key]) el.setAttribute('placeholder', I18N[lang][key]);
    });

    renderHeroWorkbench();
    renderBentoRedaction();
    renderMiniDeck();
    renderChangelog();
  }

  document.getElementById('themeToggle')?.addEventListener('click', () => {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  });

  document.getElementById('langToggle')?.addEventListener('click', () => {
    applyLang(currentLang === 'zh' ? 'en' : 'zh');
  });

  /* ==================== NAVBAR & MOBILE MENU ==================== */
  const navbar = document.getElementById('navbar');
  const mobileDrawer = document.getElementById('mobileDrawer');
  window.addEventListener('scroll', () => {
    navbar?.classList.toggle('scrolled', window.scrollY > 24);
  }, { passive: true });

  document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
    mobileDrawer?.classList.toggle('open');
  });

  mobileDrawer?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => mobileDrawer.classList.remove('open'));
  });

  /* ==================== REVEAL & CURSOR SPOTLIGHT ==================== */
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));

  document.querySelectorAll('.spotlight-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    });
  });

  /* ==================== HERO WORKBENCH SIMULATOR ==================== */
  const wbState = {
    format: 'md',
    includeQ: true,
    showCot: true,
    redact: true,
  };

  function getSampleText(redact) {
    const keyVal = redact ? '[REDACTED_KEY]' : 'sk-proj-9a8f7e6d5c4b';
    const mailVal = redact ? '[REDACTED_EMAIL]' : 'dev@company.io';
    const q = currentLang === 'zh'
      ? '请给出 Scaled Dot-Product Attention 的公式和一段 Python 调用示例。'
      : 'Show the Scaled Dot-Product Attention equation and a quick Python snippet.';
    const cot = currentLang === 'zh'
      ? '先写出矩阵缩放因子 1/√d_k 的数学意义，再给出带鉴权头的测试调用...'
      : 'First explain the 1/√d_k scaling factor, then provide a clean client call...';
    return { keyVal, mailVal, q, cot };
  }

  function buildSampleMarkdown() {
    const { keyVal, mailVal, q, cot } = getSampleText(wbState.redact);
    let out = `---\ntitle: Transformer Attention\nplatform: DeepSeek\ndate: 2026-12-09\n---\n\n`;
    if (wbState.includeQ) {
      out += `> [!question] ${currentLang === 'zh' ? '提问' : 'Question'}\n> ${q}\n\n---\n\n`;
    }
    if (wbState.showCot) {
      out += `> [!abstract]- ${currentLang === 'zh' ? '思考过程 (CoT)' : 'Thinking (CoT)'}\n> ${cot}\n\n`;
    }
    out += `$$\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\!\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$\n\n`;
    out += `API Key: ${keyVal}  |  Contact: ${mailVal}\n\n`;
    out += "```python title=\"src/attention.py\"\nscores = (Q @ K.T) / math.sqrt(d_k)\nweights = softmax(scores, axis=-1)\n```";
    return out;
  }

  function renderHeroWorkbench() {
    const viewport = document.getElementById('wbViewport');
    const titleEl = document.getElementById('wbFormatTitle');
    const descEl = document.getElementById('wbFormatDesc');
    const fileEl = document.getElementById('wbFilename');
    const badgeEl = document.getElementById('wbRedactBadge');
    const shieldEl = document.getElementById('wbInspectorShield');
    if (!viewport) return;

    const meta = FORMAT_META[wbState.format];
    if (!meta) return;
    const langMeta = meta[currentLang] || meta.zh;
    titleEl.textContent = langMeta.title;
    descEl.textContent = langMeta.desc;
    fileEl.textContent = `2026-12-09_DeepSeek_Transformer_Attention${meta.ext}`;

    if (badgeEl) {
      badgeEl.textContent = wbState.redact ? t('wb.redactCount') : t('wb.redactOff');
      badgeEl.classList.toggle('off', !wbState.redact);
    }
    if (shieldEl) {
      shieldEl.textContent = wbState.redact
        ? (currentLang === 'zh' ? '🛡 已脱敏 2 处' : '🛡 2 Redacted')
        : (currentLang === 'zh' ? '⚠ 2 敏感词未脱敏' : '⚠ 2 Raw Secrets');
    }

    const { keyVal, mailVal, q, cot } = getSampleText(wbState.redact);
    const secretSpan = (val) =>
      wbState.redact
        ? `<span class="sim-redact-token">${val}</span>`
        : `<span class="sim-raw-secret">${val}</span>`;

    const qBlockHtml = wbState.includeQ
      ? `<div class="sim-q-card"><span class="sim-q-badge">Q</span><div>${q}</div></div>`
      : '';
    const cotBlockHtml = wbState.showCot
      ? `<div class="sim-cot"><strong>💭 CoT:</strong> ${cot}</div>`
      : '';

    if (wbState.format === 'md') {
      viewport.innerHTML = `<pre class="sim-pre">${escapeHtml(buildSampleMarkdown())
        .replace(/\[REDACTED_[A-Z]+\]/g, (m) => `<span class="sim-redact-token">${m}</span>`)
        .replace(/sk-proj-9a8f7e6d5c4b|dev@company\.io/g, (m) => `<span class="sim-raw-secret">${m}</span>`)}</pre>`;
    } else if (wbState.format === 'docx') {
      viewport.innerHTML = `
        <div class="sim-docx-sheet">
          ${qBlockHtml}
          ${cotBlockHtml}
          <div style="font-weight:700;margin-bottom:6px;">Scaled Dot-Product Attention</div>
          <div class="sim-docx-math">Attention(<i>Q, K, V</i>) = softmax( <i>QK</i><sup>T</sup> / √<i>d<sub>k</sub></i> ) · <i>V</i> <span style="font-size:0.72rem;color:#2563eb;display:block;margin-top:4px;">[Native Word OMML Equation · Double-Click to Edit]</span></div>
          <div style="font-size:0.8rem;color:#475569;">Auth: ${secretSpan(keyVal)} · ${secretSpan(mailVal)}</div>
        </div>`;
    } else if (wbState.format === 'pdf') {
      viewport.innerHTML = `
        <div class="sim-pdf-preview">
          <div class="sim-pdf-wm">CHATSAVOR · A4 CLEAN</div>
          ${qBlockHtml}
          ${cotBlockHtml}
          <p style="margin:0 0 8px;font-weight:600;">Scaled Dot-Product Attention</p>
          <p style="margin:0 0 10px;font-size:0.82rem;color:#334155;">Auth: ${secretSpan(keyVal)} · Contact: ${secretSpan(mailVal)}</p>
          <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#10b981;border-top:1px solid #e2e8f0;padding-top:8px;">
            <span>✓ Zero chrome-extension:// Footer</span><span>Page 1 / 1</span>
          </div>
        </div>`;
    } else if (wbState.format === 'tex') {
      const qTex = wbState.includeQ ? `\\begin{quote}\\textbf{${currentLang === 'zh' ? '提问' : 'Question'}}: ${q}\\end{quote}\n` : '';
      const texCode = `% !TEX program = xelatex\n\\documentclass[11pt,a4paper]{ctexart}\n\\usepackage{amsmath, booktabs, longtable}\n\\begin{document}\n${qTex}\\[\n  \\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\!\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V\n\\]\n% Auth: ${keyVal} | ${mailVal}\n\\end{document}`;
      viewport.innerHTML = `<pre class="sim-pre">${escapeHtml(texCode)}</pre>`;
    } else if (wbState.format === 'epub') {
      viewport.innerHTML = `
        <div class="sim-docx-sheet" style="background:#faf6ef;color:#292524;font-family:Georgia,serif;">
          <div style="font-size:0.72rem;letter-spacing:0.08em;color:#78716c;margin-bottom:8px;">EPUB 3.0 · CHAPTER 1 · NAV.XHTML</div>
          ${qBlockHtml}
          <h4 style="margin:0 0 8px;">Transformer Attention Mechanism</h4>
          <p style="margin:0;font-size:0.84rem;line-height:1.7;">Strictly serialized XHTML with scripts stripped. Auth: ${secretSpan(keyVal)} · ${secretSpan(mailVal)}.</p>
        </div>`;
    } else if (wbState.format === 'slides') {
      viewport.innerHTML = `
        <div class="sim-slide-preview">
          <div style="font-family:var(--font-mono);font-size:0.72rem;color:#a5b4fc;margin-bottom:8px;">SLIDE 01 / 04 · 16:9 OFFLINE DECK</div>
          <h3 style="margin:0 0 10px;font-size:1.25rem;">Transformer Scaled Dot-Product Attention</h3>
          ${wbState.includeQ ? `<p style="font-size:0.82rem;color:#cbd5e1;margin:0 0 10px;">Q: ${q}</p>` : ''}
          <div style="font-size:0.8rem;color:#94a3b8;">Keys: ← → Flip · O Grid · T Theme · F Fullscreen · ${secretSpan(keyVal)}</div>
        </div>`;
    } else if (wbState.format === 'card') {
      viewport.innerHTML = `
        <div class="sim-card-preview">
          ${qBlockHtml}
          <div style="font-weight:700;margin-bottom:6px;">Attention(Q, K, V)</div>
          <p style="margin:0 0 10px;font-size:0.8rem;color:#44403c;">2× Retina crisp card · 3:4 auto-sliced · ${secretSpan(keyVal)}</p>
          <div style="display:flex;justify-content:space-between;font-size:0.7rem;color:#78716c;border-top:1px solid #e7e5e4;padding-top:8px;">
            <span>ChatSavor · Warm Paper</span><span>1 / 1</span>
          </div>
        </div>`;
    }
  }

  function escapeHtml(str) {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  document.querySelectorAll('.fmt-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.fmt-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      wbState.format = btn.dataset.format;
      renderHeroWorkbench();
    });
  });

  document.getElementById('wbIncludeQ')?.addEventListener('change', (e) => {
    wbState.includeQ = e.target.checked;
    renderHeroWorkbench();
  });

  document.getElementById('wbShowCot')?.addEventListener('change', (e) => {
    wbState.showCot = e.target.checked;
    renderHeroWorkbench();
  });

  document.getElementById('wbRedact')?.addEventListener('change', (e) => {
    wbState.redact = e.target.checked;
    renderHeroWorkbench();
  });

  document.getElementById('heroCopyMdBtn')?.addEventListener('click', () => {
    copyText(buildSampleMarkdown(), t('toastMdCopied'));
  });

  /* ==================== FORMAT PLAYGROUND ==================== */
  document.querySelectorAll('.pg-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.pg-tab').forEach((tBtn) => {
        tBtn.classList.remove('active');
        tBtn.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.pg-panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      document.getElementById(`pg-${tab.dataset.pg}`)?.classList.add('active');
    });
  });

  // Long-Image Card Theme & Ratio Switcher
  const liveLongCard = document.getElementById('liveLongCard');
  document.querySelectorAll('#cardThemePills .ctrl-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cardThemePills .ctrl-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      liveLongCard?.classList.remove('theme-light', 'theme-dark', 'theme-warm');
      liveLongCard?.classList.add(`theme-${btn.dataset.cardTheme}`);
    });
  });

  document.querySelectorAll('#cardRatioPills .ctrl-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#cardRatioPills .ctrl-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      liveLongCard?.classList.remove('ratio-xhs', 'ratio-mobile', 'ratio-desktop');
      liveLongCard?.classList.add(`ratio-${btn.dataset.cardRatio}`);
    });
  });

  // Mini Slide Deck
  let deckIdx = 0;

  function renderMiniDeck() {
    const slides = DECK_SLIDES[currentLang] || DECK_SLIDES.zh || [];
    if (!slides.length) return;
    const s = slides[deckIdx % slides.length];
    const titleEl = document.getElementById('deckSlideTitle');
    const bodyEl = document.getElementById('deckSlideBody');
    const counterEl = document.getElementById('deckCounter');
    const barEl = document.getElementById('deckProgressBar');
    if (titleEl) titleEl.textContent = s.title;
    if (bodyEl) bodyEl.textContent = s.body;
    if (counterEl) counterEl.textContent = `${(deckIdx % slides.length) + 1} / ${slides.length}`;
    if (barEl) barEl.style.width = `${(((deckIdx % slides.length) + 1) / slides.length) * 100}%`;
  }

  document.getElementById('deckPrev')?.addEventListener('click', () => {
    const len = (DECK_SLIDES[currentLang] || DECK_SLIDES.zh || []).length || 1;
    deckIdx = (deckIdx + len - 1) % len;
    renderMiniDeck();
  });
  document.getElementById('deckNext')?.addEventListener('click', () => {
    const len = (DECK_SLIDES[currentLang] || DECK_SLIDES.zh || []).length || 1;
    deckIdx = (deckIdx + 1) % len;
    renderMiniDeck();
  });

  /* ==================== BENTO MICRO-INTERACTIONS ==================== */
  // 1. Include Question Style Switcher
  document.querySelectorAll('#qStyleSwitcher .mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#qStyleSwitcher .mini-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const codeEl = document.querySelector('#qStylePreview code');
      if (codeEl && Q_STYLES[btn.dataset.qstyle]) codeEl.textContent = Q_STYLES[btn.dataset.qstyle];
    });
  });

  // 2. Bento Redaction Widget
  let bentoRedactOn = true;
  let bentoRedactMode = 'placeholder';
  function renderBentoRedaction() {
    const sampleEl = document.getElementById('bentoRedactSample');
    const countEl = document.getElementById('bentoRedactCount');
    if (!sampleEl) return;

    const wrap = (txt) =>
      bentoRedactOn
        ? `<span class="sim-redact-token">${txt}</span>`
        : `<span class="sim-raw-secret">${txt}</span>`;

    const vals = !bentoRedactOn
      ? ['sk-ant-api03-9x8k2m', '13812345678', 'alice@corp.dev', '10.24.8.192']
      : bentoRedactMode === 'placeholder'
        ? ['[REDACTED_KEY]', '[REDACTED_PHONE]', '[REDACTED_EMAIL]', '[REDACTED_IP]']
        : ['sk-ant-***2m', '138****5678', 'al***@corp.dev', '10.24.*.*'];

    sampleEl.innerHTML = [
      `KEY: ${wrap(vals[0])}`,
      `TEL: ${wrap(vals[1])}`,
      `MAIL: ${wrap(vals[2])}`,
      `HOST: ${wrap(vals[3])}`,
    ].join('<br/>');

    if (countEl) {
      countEl.textContent = bentoRedactOn
        ? (currentLang === 'zh' ? '已脱敏 4 处' : '4 Redacted')
        : (currentLang === 'zh' ? '已恢复原文' : 'Restored');
      countEl.classList.toggle('off', !bentoRedactOn);
    }
  }

  document.getElementById('bentoRedactToggle')?.addEventListener('change', (e) => {
    bentoRedactOn = e.target.checked;
    renderBentoRedaction();
  });

  document.querySelectorAll('.redact-mode-row .mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.redact-mode-row .mini-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      bentoRedactMode = btn.dataset.rmode;
      renderBentoRedaction();
    });
  });

  // 3. Multi-QA Filter & Shift-Click Range Select
  let lastMqaIdx = 0;
  const mqaRows = Array.from(document.querySelectorAll('#mqaList .mqa-row'));
  mqaRows.forEach((row, idx) => {
    row.addEventListener('click', (e) => {
      if (e.shiftKey) {
        const [start, end] = [Math.min(lastMqaIdx, idx), Math.max(lastMqaIdx, idx)];
        const targetState = !row.classList.contains('checked');
        for (let i = start; i <= end; i++) {
          if (!mqaRows[i].classList.contains('hidden')) {
            mqaRows[i].classList.toggle('checked', targetState);
            mqaRows[i].querySelector('.mqa-check').textContent = targetState ? '✓' : '';
          }
        }
      } else {
        const checked = row.classList.toggle('checked');
        row.querySelector('.mqa-check').textContent = checked ? '✓' : '';
        lastMqaIdx = idx;
      }
    });
  });

  document.querySelectorAll('#mqaFilterChips .mini-pill').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#mqaFilterChips .mini-pill').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      const f = chip.dataset.filter;
      mqaRows.forEach((row) => {
        const match = f === 'all' || (row.dataset.tags || '').includes(f);
        row.classList.toggle('hidden', !match);
      });
    });
  });

  // 4. Frontmatter Switcher
  document.querySelectorAll('#fmTabs .mini-pill').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#fmTabs .mini-pill').forEach((b) => b.classList.remove('active'));
      tab.classList.add('active');
      const codeEl = document.querySelector('#fmPreview code');
      if (codeEl && FM_SAMPLES[tab.dataset.fm]) codeEl.textContent = FM_SAMPLES[tab.dataset.fm];
    });
  });

  // 5. Offline Knowledge Base Live Search
  document.getElementById('kbSearchInput')?.addEventListener('input', (e) => {
    const terms = e.target.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    document.querySelectorAll('#kbItems .kb-item').forEach((item) => {
      const hay = `${item.dataset.search || ''} ${item.textContent}`.toLowerCase();
      const visible = terms.every((term) => hay.includes(term));
      item.classList.toggle('hidden', !visible);
    });
  });

  /* ==================== COPY BUTTONS ==================== */
  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
    showToast(successMsg);
  }

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      copyText(btn.dataset.copy || '', t('toastCopied'));
    });
  });

  /* ==================== VERSION CHANGELOG ==================== */
  let activeMajorIdx = 0;

  function renderChangelog() {
    const tabsEl = document.getElementById('clMajorTabs');
    const summaryEl = document.getElementById('clMajorSummary');
    const timelineEl = document.getElementById('clTimeline');
    if (!tabsEl || !summaryEl || !timelineEl || !CHANGELOG_DATA.length) return;

    const isEn = currentLang === 'en';
    tabsEl.innerHTML = CHANGELOG_DATA.map((group, idx) => {
      const active = idx === activeMajorIdx;
      const label = isEn ? group.labelEn : group.labelZh;
      return `<button class="cl-major-tab${active ? ' active' : ''}" type="button" role="tab" aria-selected="${active}" data-major-idx="${idx}">
        <span>${escapeHtml(label)}</span>
        <span class="cl-major-count">${group.items.length}</span>
      </button>`;
    }).join('');

    tabsEl.querySelectorAll('.cl-major-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMajorIdx = Number(btn.dataset.majorIdx) || 0;
        renderChangelog();
      });
    });

    const current = CHANGELOG_DATA[activeMajorIdx] || CHANGELOG_DATA[0];
    summaryEl.textContent = isEn ? current.summaryEn : current.summaryZh;

    timelineEl.innerHTML = current.items.map((item) => {
      const title = isEn ? item.titleEn : item.titleZh;
      const badge = isEn ? item.badgeEn : item.badgeZh;
      const points = isEn ? item.pointsEn : item.pointsZh;
      return `<article class="cl-item${item.latest ? ' is-latest' : ''}">
        <div class="cl-item-head">
          <span class="cl-version">${escapeHtml(item.version)}</span>
          ${badge ? `<span class="cl-badge">${escapeHtml(badge)}</span>` : ''}
          <span class="cl-title">${escapeHtml(title)}</span>
        </div>
        <ul class="cl-points">
          ${points.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}
        </ul>
      </article>`;
    }).join('');
  }

  /* ==================== RULE PICKER PULSE LOOP ==================== */
  const pickerBoxes = document.querySelectorAll('.picker-box');
  if (pickerBoxes.length === 2) {
    let activeIdx = 1;
    setInterval(() => {
      activeIdx = activeIdx === 1 ? 0 : 1;
      pickerBoxes.forEach((box, i) => box.classList.toggle('active', i === activeIdx));
    }, 2600);
  }

  /* ==================== INIT ==================== */
  applyTheme(currentTheme);
  applyLang(currentLang);
})();
