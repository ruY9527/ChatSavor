/* ==========================================================================
   ChatSavor Official Website — Interactive Engine & ZH/EN i18n
   ========================================================================== */

(() => {
  'use strict';

  /* ==================== I18N DICTIONARY ==================== */
  const I18N = {
    zh: {
      pageTitle: 'ChatSavor — 把 AI 深度对话，炼成永久的高保真知识资产',
      'nav.platforms': '支持平台',
      'nav.formats': '导出格式',
      'nav.features': '硬核能力',
      'nav.security': '隐私安全',
      'nav.changelog': '版本演进',
      'nav.install': '快速安装',
      'nav.cta': '免费安装',
      'hero.badge': 'v5.8.0 · 100% 本地离线 · 729/729 回归测试通过',
      'hero.title1': '把每一场 AI 深度对话，',
      'hero.title2': '炼成永久的高保真知识资产',
      'hero.subtitle':
        '零构建 Manifest V3 Chrome 扩展。覆盖 ChatGPT、Claude、DeepSeek、NotebookLM、秘塔、纳米等 20+ AI 平台，内置伴随式知识篮侧边栏、跨平台对话接力与思考过程过滤，一键高保真导出 Markdown、原生可编辑公式 Word、洁净 PDF、LaTeX、EPUB 3.0、离线幻灯片与高清长图卡片。',
      'hero.ctaInstall': '立即安装 Chrome 扩展',
      'hero.ctaGithub': '查看 GitHub 源码',
      'hero.capsuleHint': '模拟页内交互：试试点击下方拨杆或切换导出格式',
      'hero.capsulePreview': '导出 / 预览',
      'hero.capsuleCopy': '复制 MD',
      'wb.includeQ': '包含提问',
      'wb.cot': '思考过程',
      'wb.redact': '隐私脱敏',
      'wb.redactCount': '已脱敏 2 处',
      'wb.redactOff': '未脱敏 (2 风险)',
      'wb.activeFormat': '当前输出形态',
      'wb.detectedAssets': '智能识别内容',
      'wb.filenamePreview': '模板文件名预览',
      'wb.cardBtn': '长图卡片',
      'wb.localVault': '直写本地库',
      'metrics.platforms': '专用 AI 平台适配器',
      'metrics.formats': '高保真导出格式',
      'metrics.network': '外部服务器与云端请求',
      'metrics.tests': 'JSDOM 真行为回归测试',
      'platforms.eyebrow': 'UNIVERSAL COMPATIBILITY',
      'platforms.title': '一次安装，打通 20+ 海内外主流 AI 平台',
      'platforms.desc':
        '每个平台均有深度定制的 DOM 适配器，精准识别流式输出、公式节点、思考过程与参考脚注；小众或自建站点更可通过「可视化规则拾取器」2 步无缝接入。',
      'picker.tag': '任意站点扩展',
      'picker.title': '可视化站点规则拾取器 · 2 次点击适配任何 AI 网页',
      'picker.desc':
        '遇到企业内部 AI 助手或小众镜像站？打开弹窗点击「站点规则拾取」，在页面点选 AI 回复容器与提问区域，自动生成语义化 CSS 选择器并即时生效，无需手写代码。',
      'formats.eyebrow': 'MULTI-FORMAT ALCHEMY',
      'formats.title': '一站式多格式炼金台，每一种都做到出版级',
      'formats.desc':
        '告别复制粘贴格式错乱、公式变乱码、图片外链失效。点击下方标签，直观感受 ChatSavor 为不同工作流打磨的专属导出引擎。',
      'pg.tabAcademic': 'Word 原生公式 & LaTeX',
      'pg.tabCards': '三主题高清长图卡片',
      'pg.tabEpub': 'EPUB 3.0 & 离线幻灯片',
      'pg.tabPdf': '洁净 PDF & 离线含图 ZIP',
      'pg.tabStructured': '代码打包 & 表格提取',
      'pg.academicTitle': '零依赖原生 OOXML + Overleaf 论文直出',
      'pg.academic1': 'Word (.docx) 内置 OMML 数学公式引擎，分式、上下标、根式、∑/∏ 运算符与矩阵导出后在 Word 中可直接双击编辑。',
      'pg.academic2': 'SVG / WebP / 外链图表走异步高清 PNG 管线直接嵌入 word/media/，表格支持自动表头重复。',
      'pg.academic3': 'LaTeX (.tex) 预设 xelatex + ctexart，生成 booktabs + longtable 跨页三线表；Deep Research 长报告支持一键插入目录（TOC）与导出 BibTeX / APA / IEEE 参考文献。',
      'pg.cardsTitle': '2× Retina 高清长图，小红书 3:4 智能分片',
      'pg.cardsDesc': '严格 1:1 视口不变量绝不纵向拉伸，内置零依赖离线代码语法高亮与 JSON 自定义主题工坊，外链图片自动转 Base64 防止丢图。试试切换右侧卡片的主题与比例：',
      'pg.themeLabel': '主题皮肤',
      'pg.themeLight': '极简白',
      'pg.themeDark': '深邃夜',
      'pg.themeWarm': '学术暖纸',
      'pg.ratioLabel': '比例预设',
      'pg.ratioXhs': '小红书 3:4',
      'pg.ratioMobile': '手机 480',
      'pg.ratioDesktop': '标准 760',
      'pg.cardSampleQ': '用一句话讲清楚为什么 Transformer 比 RNN 更适合并行训练？',
      'pg.cardSampleH': '核心差异：自注意力机制',
      'pg.cardSampleP': 'RNN 必须按时间步顺序计算隐藏状态，而 Transformer 通过自注意力一次性计算序列内任意两个 Token 的相关性，彻底打破时间依赖。',
      'pg.epubTitle': '一键生成 EPUB 3.0 电子书与单文件离线演示文稿',
      'pg.epub1': 'EPUB 3.0：严格 XHTML 序列化与护眼衬线排版，按 ## 自动分章，直接导入 Apple Books / Calibre / KOReader。',
      'pg.epub2': '离线幻灯片 (.slides.html)：双击浏览器即可演示，零外部依赖，支持键盘 ← → 翻页、O 网格总览、T 明暗切换与 F 全屏。',
      'pg.pdfTitle': '告别丑陋扩展页脚，矢量水印与离线含图归档',
      'pg.pdf1': '洁净学术 PDF：独创 @page { size: A4; margin: 0 } 彻底消除浏览器网址页脚；支持单栏 / 双栏学术排版、12/18/24mm 三档页边距与学术封面页。',
      'pg.pdf2': '内联 SVG 矢量水印：支持全页斜向平铺或右下角标，自定义文案与浓度，自动等待外链图加载完成再唤起打印。',
      'pg.pdf3': '离线含图 ZIP：自动下载并本地化所有图片至 assets/ 目录，UTF-8 文件名标志位保证 Windows/macOS 中文零乱码。',
      'pg.structTitle': '代码块自动推断路径打包，表格一键进 Excel',
      'pg.struct1': '代码提取：从围栏信息串或首行注释自动推断文件名（如 src/utils/calc.py），一键打包为 _code.zip 并保留目录层级。',
      'pg.struct2': '表格提取：智能跳过代码块内的假表格，支持复制 TSV 直贴 Excel/Numbers，或下载带 UTF-8 BOM 的 RFC 4180 .csv。',
      'pg.struct3': 'JSON / JSONL & Logseq 大纲：统一结构化 Schema 输出与 .logseq.md 原生块级缩进大纲；支持 Mermaid 源码/SVG 保真及 Claude Artifact / Gemini Canvas 侧边栏联动提取。',
      'bento.eyebrow': 'POWERFUL WORKFLOW ENGINE',
      'bento.title': '六大硬核能力，重塑你的 AI 知识流',
      'bento.desc': '从单条问答精准排版，到长对话批量归档、隐私脱敏与本地知识库全文检索，每一处细节都为重度 AI 用户而生。',
      'bento.c0Tag': 'v4.4 知识流闭环升级',
      'bento.c0Title': '伴随式知识篮、跨平台接力与备份 v2，全面落地',
      'bento.c0Desc': 'Side Panel 支持高亮平台芯片、批量入篮、导出 .md 与直达接力；跨平台 Handoff 新增 .md 附件上传与支持度徽章；配套 Ctrl/Cmd+K 命令面板、备份 v2（状态预览/存储配额条/旧历史清理）与思考过程过滤优化。',
      'bento.c1Tag': '问答上下文保真',
      'bento.c1Title': '包含提问 + CoT 深度思考排版',
      'bento.c1Desc': '自动配对前置用户提问，固定「提问 → 思考过程 → AI 回答」阅读流。三种原生排版一键切换：',
      'bento.c2Tag': '本地零联网脱敏',
      'bento.c2Title': '可逆隐私脱敏盾',
      'bento.c2Desc': '导出与分享前一键拦截 API Key、手机号、邮箱、IP、身份证及自定义敏感词，关闭即刻无损恢复原文。',
      'bento.c2Toggle': '开启脱敏',
      'bento.c2Placeholder': '占位符模式',
      'bento.c2Mask': '掩码模式',
      'bento.c3Tag': '批量整理长对话',
      'bento.c3Title': '多问答批量工作台',
      'bento.c3Desc': '按元信息筛选、Shift 区间勾选，支持长对话增量续导（自动标记「仅新增」轮次），一键拆分导出含图 ZIP 或批量直写本地库。',
      'bento.c4Tag': '可编程工作流',
      'bento.c4Title': '模板引擎 & 多本地库直写',
      'bento.c4Desc': '工作台顶栏就地速切导出预设与多本地库 Profile；支持文件名/Frontmatter 实时预览、Daily Note 追加及 Logseq 原生大纲导出。',
      'bento.c5Tag': 'IndexedDB 离线知识库 2.0',
      'bento.c5Title': '本地倒排索引、Obsidian MOC 与合集导出',
      'bento.c5Desc': '中文二元分词 + 英文词干本地全文检索，支持按代码语言/公式/图片多维筛选、行内编辑与多格式再导出、一键生成 Obsidian [[双链]] MOC 索引及重复快照清理。',
      'bento.c5Placeholder': '试试输入关键词筛选：Rust / Transformer / Obsidian...',
      'bento.c6Tag': '极速操控',
      'bento.c6Title': '6 种提取方式 & 全局快捷键',
      'bento.c6Desc': '6 种提取方式 + 自定义胶囊快捷动作 + 扩展内置中英双语（i18n），支持右键划词兜底与全局快捷键。',
      'bento.c6S': '提取最新回复',
      'bento.c6M': '多问答工作台',
      'bento.c6B': '知识篮侧边栏',
      'bento.c6O': '对话导航大纲',
      'sec.eyebrow': 'ZERO-COMPROMISE PRIVACY',
      'sec.title': '你的对话，永远只留在你的设备上',
      'sec.desc':
        'ChatSavor 坚持 100% 本地离线架构：没有后端服务器、没有第三方分析脚本、无需注册登录。从 DOM 解析、公式转 OMML、正则脱敏到 ZIP/EPUB 打包，全部在你的浏览器本地沙盒内瞬间完成。',
      'sec.b1Title': '全链路 XSS & XHTML 净化',
      'sec.b1Desc': '自动剥离恶意 SVG 脚本与内联事件',
      'sec.b2Title': 'Manifest V3 零构建源码',
      'sec.b2Desc': '无打包混淆黑盒，每行代码可审计',
      'sec.b3Title': '按需最小权限原则',
      'sec.b3Desc': '外链图抓取仅在导出离线包时按需授权',
      'sec.b4Title': '729 项自动化测试护航',
      'sec.b4Desc': 'node:test + JSDOM 全量回归 0 fail',
      'changelog.eyebrow': 'RELEASE HISTORY',
      'changelog.title': '版本演进与迭代说明',
      'changelog.desc': '按大版本梳理每个小版本的核心功能迭代，见证 ChatSavor 从单页导出器进化为全链路离线 AI 知识工作台。',
      'presets.eyebrow': 'BUILT-IN EXPORT PRESETS',
      'presets.title': '三套内置导出预设，一键进入最佳工作流',
      'presets.p1Title': 'Obsidian 归档',
      'presets.p1Desc': '知识管理极客专属：Frontmatter 自动注入、问题卡片排版、折叠思考过程，一键直写本地库或追加至 Daily Note。',
      'presets.p2Title': '学术论文',
      'presets.p2Desc': '科研与学生党利器：章节标题结构化排版、隐藏冗余思考过程、Word 原生 OMML 公式 + Overleaf XeLaTeX 零损导出。',
      'presets.p3Title': '社交分享',
      'presets.p3Desc': '内容创作者必备：问题卡片首图呈现、小红书 3:4 竖版自动分片、自定义页脚署名与隐私脱敏双重护航。',
      'install.eyebrow': 'QUICK START IN 30 SECONDS',
      'install.title': '3 步极速安装，无需构建即可运行',
      'install.desc': '浏览器加载扩展不需要安装任何 Node.js 依赖，下载即用，源码完全透明。',
      'install.s1Title': '获取扩展源码',
      'install.s1Desc': '克隆仓库或直接从 GitHub 下载最新版 ZIP 压缩包并解压到本地。',
      'install.downloadZip': '或直接下载 main.zip →',
      'install.s2Title': '开启开发者模式',
      'install.s2Desc': '在 Chrome / Edge 地址栏打开扩展管理页，开启右上角「开发者模式」。',
      'install.s3Title': '加载 chrome-extension 目录',
      'install.s3Desc': '点击「加载已解压的扩展程序」，选中项目中的 chrome-extension 文件夹即可！打开任意 AI 对话页，回复末尾即现双联胶囊。',
      'install.copy': '复制',
      'cta.title': '别让高价值灵感，沉睡在聊天记录里',
      'cta.desc': '免费、开源、100% 本地离线。现在就用 ChatSavor 打造你的个人 AI 知识金库。',
      'cta.star': '前往 GitHub 获取 & Star',
      'cta.docs': '阅读完整使用指南',
      'footer.note': '100% 本地离线 · Manifest V3 零构建',
      'footer.guide': '使用指南',
      toastCopied: '✓ 已复制到剪贴板',
      toastMdCopied: '✓ 已复制示例 Markdown（含当前开关状态）',
    },
    en: {
      pageTitle: 'ChatSavor — Turn AI Conversations into Permanent Knowledge Assets',
      'nav.platforms': 'Platforms',
      'nav.formats': 'Formats',
      'nav.features': 'Features',
      'nav.security': 'Privacy',
      'nav.changelog': 'Changelog',
      'nav.install': 'Install',
      'nav.cta': 'Install Free',
      'hero.badge': 'v5.8.0 · 100% Local Offline · 729/729 Tests Passing',
      'hero.title1': 'Turn Every AI Conversation into',
      'hero.title2': 'Permanent, Publication-Grade Knowledge',
      'hero.subtitle':
        'Zero-build Manifest V3 Chrome extension for 20+ AI platforms (ChatGPT, Claude, DeepSeek, NotebookLM, Metaso, Nami & more). Companion knowledge basket side panel, cross-platform handoff, thinking-block filtering, and lossless export to Markdown, editable OMML Word, clean PDF, Overleaf LaTeX, EPUB 3.0, offline slides, and Retina cards — 100% offline.',
      'hero.ctaInstall': 'Install Chrome Extension',
      'hero.ctaGithub': 'View on GitHub',
      'hero.capsuleHint': 'Interactive Demo: toggle switches or pick any export format below',
      'hero.capsulePreview': 'Export / Preview',
      'hero.capsuleCopy': 'Copy MD',
      'wb.includeQ': 'Include Question',
      'wb.cot': 'Thinking (CoT)',
      'wb.redact': 'Privacy Redact',
      'wb.redactCount': '2 Redacted',
      'wb.redactOff': 'Raw (2 Secrets)',
      'wb.activeFormat': 'Active Output Format',
      'wb.detectedAssets': 'Detected Assets',
      'wb.filenamePreview': 'Template Filename',
      'wb.cardBtn': 'Image Card',
      'wb.localVault': 'Direct Vault',
      'metrics.platforms': 'Dedicated AI Adapters',
      'metrics.formats': 'High-Fidelity Formats',
      'metrics.network': 'External Server Requests',
      'metrics.tests': 'JSDOM Regression Tests',
      'platforms.eyebrow': 'UNIVERSAL COMPATIBILITY',
      'platforms.title': 'One Extension for 20+ Global & Chinese AI Platforms',
      'platforms.desc':
        'Purpose-built DOM adapters accurately capture streaming replies, math equations, CoT reasoning, and footnotes — plus a 2-click Visual Rule Picker for any custom AI site.',
      'picker.tag': 'Any Custom Site',
      'picker.title': 'Visual Rule Picker · Adapt Any AI Web App in 2 Clicks',
      'picker.desc':
        'Using an internal enterprise AI portal or mirror? Launch the Visual Rule Picker, click the AI reply container and user prompt once, and semantic CSS selectors activate immediately.',
      'formats.eyebrow': 'MULTI-FORMAT ALCHEMY',
      'formats.title': 'One-Stop Export Engine, Built to Publication Standards',
      'formats.desc':
        'Say goodbye to broken equations, ugly browser print URLs, and dead image links. Explore each dedicated export pipeline below.',
      'pg.tabAcademic': 'Word OMML & LaTeX',
      'pg.tabCards': '3-Theme Retina Cards',
      'pg.tabEpub': 'EPUB 3.0 & Offline Slides',
      'pg.tabPdf': 'Clean PDF & Offline ZIP',
      'pg.tabStructured': 'Code ZIP & Tables',
      'pg.academicTitle': 'Zero-Dependency Native OOXML + Overleaf Ready LaTeX',
      'pg.academic1': 'Word (.docx) features a native OMML math engine: fractions, radicals, matrices, and operators stay natively editable in Microsoft Word.',
      'pg.academic2': 'SVG, WebP, and remote charts run through an async HD PNG pipeline embedded inside word/media/ with repeating table headers.',
      'pg.academic3': 'LaTeX (.tex) targets xelatex + ctexart with booktabs + longtable; Deep Research reports also gain 1-click TOC insertion and BibTeX / APA / IEEE citation exports.',
      'pg.cardsTitle': '2× Retina Long-Image Cards with Smart 3:4 Slicing',
      'pg.cardsDesc': 'Strict 1:1 viewport invariant with offline syntax highlighting, custom JSON theme workshop, and Base64 image inlining. Try switching themes and ratios:',
      'pg.themeLabel': 'Theme',
      'pg.themeLight': 'Minimal Light',
      'pg.themeDark': 'Midnight Dark',
      'pg.themeWarm': 'Warm Paper',
      'pg.ratioLabel': 'Aspect Ratio',
      'pg.ratioXhs': 'Social 3:4',
      'pg.ratioMobile': 'Mobile 480',
      'pg.ratioDesktop': 'Desktop 760',
      'pg.cardSampleQ': 'In one sentence, why is Transformer easier to parallelize than RNN?',
      'pg.cardSampleH': 'Core Difference: Self-Attention',
      'pg.cardSampleP': 'RNNs must compute hidden states sequentially step-by-step, whereas Transformers compute pairwise token attention in parallel across the entire sequence.',
      'pg.epubTitle': 'Instant EPUB 3.0 E-Books & Single-File Offline Slide Decks',
      'pg.epub1': 'EPUB 3.0: Strict XHTML serialization with comfortable serif typography and auto-chapters by ## headings for Apple Books, Calibre, and KOReader.',
      'pg.epub2': 'Offline Slides (.slides.html): Double-click to present anywhere offline with keyboard ← → navigation, O grid overview, T theme toggle, and F fullscreen.',
      'pg.pdfTitle': 'Clean A4 PDFs, Vector Watermarks & Offline Image ZIPs',
      'pg.pdf1': 'Clean Academic PDF: Eliminates ugly browser print URLs, and adds single/two-column academic layouts, 12/18/24mm margin presets, and an optional cover page.',
      'pg.pdf2': 'Inline SVG Vector Watermarks: Choose tiled or corner badges with custom text and opacity; waits for all images to decode before printing.',
      'pg.pdf3': 'Offline Image ZIP: Downloads and localizes all images into assets/ with UTF-8 ZIP flags so international filenames never garble.',
      'pg.structTitle': 'Auto-Named Code Bundles & Excel-Ready Tables',
      'pg.struct1': 'Code Extraction: Infers file paths (e.g., src/utils/calc.py) from fence headers or top comments and packs everything into _code.zip.',
      'pg.struct2': 'Table Extraction: Skips fake tables inside code blocks, copies TSV straight into Excel/Numbers, or exports UTF-8 BOM RFC 4180 .csv.',
      'pg.struct3': 'JSON / JSONL & Logseq Outliner: Structured schema output plus native .logseq.md indented blocks, Mermaid source/SVG fidelity, and Claude Artifact / Gemini Canvas side-panel capture.',
      'bento.eyebrow': 'POWERFUL WORKFLOW ENGINE',
      'bento.title': 'Six Core Capabilities Built for Power Users',
      'bento.desc': 'From single-reply precision formatting to multi-QA batch archiving, reversible redaction, and an offline IndexedDB knowledge base.',
      'bento.c0Tag': 'v4.4 Knowledge Workflow Upgrade',
      'bento.c0Title': 'Companion Basket, Cross-Platform Handoff & Backup v2',
      'bento.c0Desc': 'Side Panel now features highlight platform chips, batch basket add, .md export, and direct handoff; Handoff adds .md attachment upload and support badges; paired with Ctrl/Cmd+K command palette, Backup v2 (status preview, quota bar, old-history cleanup), and improved thinking-block filtering.',
      'bento.c1Tag': 'Context Preservation',
      'bento.c1Title': 'Include Question + CoT Thinking Layouts',
      'bento.c1Desc': 'Automatically pairs the preceding user prompt in a fixed Question → Thinking → Answer flow across 3 styles:',
      'bento.c2Tag': 'Zero-Network Redaction',
      'bento.c2Title': 'Reversible Privacy Shield',
      'bento.c2Desc': 'Automatically redacts API keys, phones, emails, IPs, IDs, and custom terms before export — toggle off to restore instantly.',
      'bento.c2Toggle': 'Enable Redaction',
      'bento.c2Placeholder': 'Placeholder',
      'bento.c2Mask': 'Mask Mode',
      'bento.c3Tag': 'Batch Curation',
      'bento.c3Title': 'Multi-QA Batch Workbench',
      'bento.c3Desc': 'Filter by metadata chips, Shift-click range select, track incremental new turns automatically, split into image-bundled ZIPs, or batch write to your local vault.',
      'bento.c4Tag': 'Programmable PKM',
      'bento.c4Title': 'Templates & Multi-Vault Direct Write',
      'bento.c4Desc': 'Switch presets and multi-vault profiles right inside the workbench, preview filename/frontmatter live, append Daily Notes, or export native Logseq outlines.',
      'bento.c5Tag': 'Offline Knowledge Base 2.0',
      'bento.c5Title': 'Local Inverted Search, Obsidian MOC & Anthologies',
      'bento.c5Desc': 'Offline CJK bigram + English stemmed search, code-language/math/image facets, inline editing & re-export, Obsidian [[wikilink]] MOC generator, and duplicate snapshot cleanup.',
      'bento.c5Placeholder': 'Try searching: Rust / Transformer / Obsidian...',
      'bento.c6Tag': 'Fast Controls',
      'bento.c6Title': '6 Extraction Modes & Global Shortcuts',
      'bento.c6Desc': '6 extraction modes, customizable reply capsule quick actions, built-in bilingual (ZH/EN) UI, right-click selection fallback, and global shortcuts.',
      'bento.c6S': 'Extract Latest Reply',
      'bento.c6M': 'Multi-QA Workbench',
      'bento.c6B': 'Knowledge Basket Panel',
      'bento.c6O': 'Conversation Minimap',
      'sec.eyebrow': 'ZERO-COMPROMISE PRIVACY',
      'sec.title': 'Your Conversations Never Leave Your Device',
      'sec.desc':
        'ChatSavor is 100% local and offline by design: no backend servers, no analytics, no accounts. DOM parsing, OMML conversion, redaction, and ZIP/EPUB packaging all execute inside your browser sandbox.',
      'sec.b1Title': 'End-to-End XSS & XHTML Sanitization',
      'sec.b1Desc': 'Strips malicious SVG scripts and inline handlers',
      'sec.b2Title': 'Zero-Build Manifest V3 Source',
      'sec.b2Desc': 'No opaque bundler — every line is auditable',
      'sec.b3Title': 'Least-Privilege Permissions',
      'sec.b3Desc': 'Optional image fetch permission requested only on demand',
      'sec.b4Title': '729 Automated Regression Tests',
      'sec.b4Desc': 'node:test + JSDOM full suite with 0 failures',
      'changelog.eyebrow': 'RELEASE HISTORY',
      'changelog.title': 'Release History & Iterations',
      'changelog.desc': 'Browse every minor iteration grouped by major release — from a single-page exporter to a full offline AI knowledge workbench.',
      'presets.eyebrow': 'BUILT-IN EXPORT PRESETS',
      'presets.title': 'Three Built-In Presets for Instant Workflows',
      'presets.p1Title': 'Obsidian Archive',
      'presets.p1Desc': 'Built for PKM pros: YAML Frontmatter enabled, Callout question cards, collapsed CoT, and direct write or Daily Note append.',
      'presets.p2Title': 'Academic Paper',
      'presets.p2Desc': 'Built for researchers: Heading structure, hidden CoT clutter, native Word OMML equations, and Overleaf XeLaTeX export.',
      'presets.p3Title': 'Social Share',
      'presets.p3Desc': 'Built for creators: Question card hero, 3:4 vertical auto-sliced Retina cards, custom footer signature, and privacy redaction.',
      'install.eyebrow': 'QUICK START IN 30 SECONDS',
      'install.title': 'Install in 3 Steps — Zero Build Required',
      'install.desc': 'No Node.js or build step needed to load into Chrome or Edge. Download, load, and go.',
      'install.s1Title': 'Get the Extension',
      'install.s1Desc': 'Clone the repository or download the latest main.zip archive from GitHub and unzip it.',
      'install.downloadZip': 'Or download main.zip directly →',
      'install.s2Title': 'Enable Developer Mode',
      'install.s2Desc': 'Open the extensions page in Chrome / Edge and toggle Developer Mode in the top-right corner.',
      'install.s3Title': 'Load chrome-extension Folder',
      'install.s3Desc': 'Click "Load unpacked" and select the chrome-extension folder. Open any supported AI chat to see the dual capsule!',
      'install.copy': 'Copy',
      'cta.title': 'Stop Letting Brilliant Insights Vanish in Chat Logs',
      'cta.desc': 'Free, open-source, and 100% local offline. Build your permanent AI knowledge vault with ChatSavor today.',
      'cta.star': 'Get ChatSavor & Star on GitHub',
      'cta.docs': 'Read Full User Guide',
      'footer.note': '100% Local Offline · Manifest V3 Zero-Build',
      'footer.guide': 'User Guide',
      toastCopied: '✓ Copied to clipboard',
      toastMdCopied: '✓ Sample Markdown copied with active toggles',
    },
  };

  let currentLang = localStorage.getItem('cs_lang') || 'zh';
  let currentTheme = localStorage.getItem('cs_theme') || 'dark';

  const t = (key) => (I18N[currentLang] && I18N[currentLang][key]) || I18N.zh[key] || key;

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
      if (key && I18N[lang][key]) el.textContent = I18N[lang][key];
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key && I18N[lang][key]) el.setAttribute('placeholder', I18N[lang][key]);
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

  const FORMAT_META = {
    md: {
      ext: '.md',
      zh: { title: 'Markdown (.md)', desc: '纯净 Markdown 源码，自动附带 YAML Frontmatter、保留公式与代码块语言标注。' },
      en: { title: 'Markdown (.md)', desc: 'Clean Markdown with YAML Frontmatter, raw LaTeX equations, and language-tagged code fences.' },
    },
    docx: {
      ext: '.docx',
      zh: { title: 'Word 文档 (.docx · OMML)', desc: '零依赖原生 OOXML，公式转为 Microsoft Word 原生可编辑 <m:oMath> 对象，图片高清嵌入。' },
      en: { title: 'Word (.docx · OMML)', desc: 'Native OOXML with editable <m:oMath> Word equations and embedded HD PNG graphics.' },
    },
    pdf: {
      ext: '.pdf',
      zh: { title: '洁净 PDF (.pdf)', desc: '@page margin:0 彻底隐藏扩展页脚，支持内联 SVG 矢量水印与多页安全留白。' },
      en: { title: 'Clean PDF (.pdf)', desc: 'Zero browser URL footers via @page margin:0, with inline SVG vector watermarks.' },
    },
    tex: {
      ext: '.tex',
      zh: { title: 'LaTeX (.tex · Overleaf)', desc: '预设 xelatex + ctexart，零破坏保留公式源码，表格自动转为 booktabs 三线表。' },
      en: { title: 'LaTeX (.tex · Overleaf)', desc: 'XeLaTeX + ctexart ready, preserving raw math and converting tables to booktabs.' },
    },
    epub: {
      ext: '.epub',
      zh: { title: 'EPUB 3.0 电子书 (.epub)', desc: '严格 XHTML 序列化、自动分章目录，直接导入 Apple Books / Calibre / KOReader。' },
      en: { title: 'EPUB 3.0 E-Book (.epub)', desc: 'Strict XHTML with auto-chapters for Apple Books, Calibre, and KOReader.' },
    },
    slides: {
      ext: '.slides.html',
      zh: { title: '离线幻灯片 (.slides.html)', desc: '单文件 16:9 演示文稿，断网双击即可放映，支持键盘翻页、网格总览与全屏。' },
      en: { title: 'Offline Slides (.slides.html)', desc: 'Single-file 16:9 presentation deck with keyboard shortcuts, grid view, and fullscreen.' },
    },
    card: {
      ext: '_cards.zip',
      zh: { title: '高清长图卡片 (.png / 3:4)', desc: '2× Retina 高清不拉伸，支持三套主题与小红书 3:4 智能分片页码。' },
      en: { title: 'Retina Image Card (.png)', desc: '2× Retina crisp export with 3 themes and smart 3:4 vertical pagination.' },
    },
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
  const DECK_SLIDES = {
    zh: [
      { title: 'Transformer 架构深度解析', body: 'ChatSavor 自动生成封面、章节页与底部进度条，断网环境也能流畅汇报。' },
      { title: '01 · 自注意力并行计算优势', body: '通过 Q / K / V 矩阵乘法一次性捕获长距离依赖，训练吞吐量大幅提升。' },
      { title: '02 · 键盘快捷键与网格总览', body: '支持 ← → 空格翻页，按 O 打开全览网格，按 T 随时切换暗/亮演示主题。' },
    ],
    en: [
      { title: 'Deep Dive into Transformer Architecture', body: 'ChatSavor auto-generates covers, section slides, and progress bars for 100% offline talks.' },
      { title: '01 · Parallel Self-Attention', body: 'Captures long-range dependencies in a single matrix pass via Q, K, and V projections.' },
      { title: '02 · Keyboard Controls & Grid Overview', body: 'Use ← → Space to navigate, O for grid overview, T to toggle dark/light theme, F for fullscreen.' },
    ],
  };

  function renderMiniDeck() {
    const slides = DECK_SLIDES[currentLang] || DECK_SLIDES.zh;
    const s = slides[deckIdx];
    const titleEl = document.getElementById('deckSlideTitle');
    const bodyEl = document.getElementById('deckSlideBody');
    const counterEl = document.getElementById('deckCounter');
    const barEl = document.getElementById('deckProgressBar');
    if (titleEl) titleEl.textContent = s.title;
    if (bodyEl) bodyEl.textContent = s.body;
    if (counterEl) counterEl.textContent = `${deckIdx + 1} / ${slides.length}`;
    if (barEl) barEl.style.width = `${((deckIdx + 1) / slides.length) * 100}%`;
  }

  document.getElementById('deckPrev')?.addEventListener('click', () => {
    deckIdx = (deckIdx + 2) % 3;
    renderMiniDeck();
  });
  document.getElementById('deckNext')?.addEventListener('click', () => {
    deckIdx = (deckIdx + 1) % 3;
    renderMiniDeck();
  });

  /* ==================== BENTO MICRO-INTERACTIONS ==================== */
  // 1. Include Question Style Switcher
  const Q_STYLES = {
    callout: `> [!question] 提问\n> 如何设计高并发下的分布式限流器？\n---\n> [!abstract]- 深度思考过程 (CoT)\n> 先对比令牌桶与滑动窗口的边界突发问题...`,
    heading: `## 提问\n\n如何设计高并发下的分布式限流器？\n\n---\n\n## 回答\n\n推荐使用 Redis + Lua 原子脚本实现滑动窗口限流...`,
    quote: `> **提问**：如何设计高并发下的分布式限流器？\n\n推荐使用 Redis + Lua 原子脚本实现滑动窗口限流...`,
  };
  document.querySelectorAll('#qStyleSwitcher .mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#qStyleSwitcher .mini-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const codeEl = document.querySelector('#qStylePreview code');
      if (codeEl) codeEl.textContent = Q_STYLES[btn.dataset.qstyle];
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
  const FM_SAMPLES = {
    obsidian: `---\ntitle: Transformer 深度解析\nplatform: DeepSeek\ndate: 2026-12-09\ntags: [ai-notes, llm]\n---`,
    logseq: `title:: Transformer 深度解析\nplatform:: DeepSeek\ndate:: [[2026-12-09]]\ntags:: ai-notes, llm`,
    hugo: `---\ntitle: "Transformer 深度解析"\ndate: 2026-12-09T12:00:00+08:00\ndraft: false\ncategories: ["AI"]\ntags: ["llm"]\n---`,
  };
  document.querySelectorAll('#fmTabs .mini-pill').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#fmTabs .mini-pill').forEach((b) => b.classList.remove('active'));
      tab.classList.add('active');
      const codeEl = document.querySelector('#fmPreview code');
      if (codeEl) codeEl.textContent = FM_SAMPLES[tab.dataset.fm];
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
  const CHANGELOG_DATA = [
    {
      major: 'v5.x',
      labelZh: 'v5.x · 最新里程碑',
      labelEn: 'v5.x · Current Milestone',
      summaryZh: '从「导出工具」跃升为「本地 AI 知识工作站 2.0」：自动发版、声明式工作流引擎、统一三资产检索与交互减负。',
      summaryEn: 'Evolution into Local AI Knowledge Workstation 2.0: automated releases, declarative workflow pipelines, unified local search, and cleaner UX.',
      items: [
        {
          version: 'v5.8.0',
          latest: true,
          badgeZh: '当前最新',
          badgeEn: 'Latest',
          titleZh: '双端全库终极对称、工作流专业化与重复检测引擎',
          titleEn: 'Full Search Parity, Pro Workflow UX & Duplicate Detection',
          pointsZh: [
            'Options 大屏全库新增类型筛选胶囊、安全 <mark> 关键词高亮、一键清空与联动导出',
            '自定义工作流支持「取消编辑」、「复制为副本」与默认输出格式（.md/.pdf/.docx/.tex 等）',
            'options-history-ui.js 新增 findDuplicateRecords() 本地重复检测，新增跨端资产契约测试（729/729）',
          ],
          pointsEn: [
            'Added type filter chips, safe <mark> highlights, Clear button, and filtered topic export in Options unified search',
            'Added Cancel Edit, Duplicate clone, and optional default export format to custom workflows',
            'Added local findDuplicateRecords() helper and cross-surface unified search contract tests (729/729)',
          ],
        },
        {
          version: 'v5.7.0',
          titleZh: '大屏全库接入知识篮、专题导出与工作流模块抽离',
          titleEn: 'Options Full KB Search with Baskets, Export & Workflow Module',
          pointsZh: [
            'Options 全库统一检索真正接入知识篮条目，实现与 Side Panel 100% 资产对称',
            '大屏全库新增「导出专题 .md」按钮，结果升级为卡片并支持高亮「引用卡」复制与原对话回跳',
            '抽离 options-workflows.js 独立零构建模块，通过 725/725 全量回归与三端打包',
          ],
          pointsEn: [
            'Wired Options unified search to flatten and search basket items for true parity with Side Panel',
            'Added topic .md export, card layout, highlight callout copy, and source links to Options unified search',
            'Extracted options-workflows.js standalone module; verified 725/725 tests and browser archives',
          ],
        },
        {
          version: 'v5.6.0',
          titleZh: '大屏全库同步、工作流一键编辑与双端对称',
          titleEn: 'Options Unified Search, One-Click Workflow Edit & Parity',
          pointsZh: [
            'Options 大屏知识库同步引入 unified-search.js / workflow-engine.js 并上线全库统一检索',
            '自定义工作流列表新增「编辑」按钮，一键回填表单并按原 ID 覆盖保存',
            '新增 v56 契约测试并通过 722/722 全量回归与三端纯净发布打包',
          ],
          pointsEn: [
            'Loaded unified-search.js & workflow-engine.js in Options with full unified KB search parity',
            'Added one-click Edit button for custom workflows to populate and overwrite by ID',
            'Added v56 tests and verified 722/722 passing tests plus multi-browser release packages',
          ],
        },
        {
          version: 'v5.5.0',
          titleZh: '全库体验收口、平台改版健康引导与发布就绪',
          titleEn: 'Unified Search Polish, Adapter Health Guidance & Release Ready',
          pointsZh: [
            'Side Panel 全库统一检索新增接力能力徽章与一键「清空」重置按钮',
            'Popup 诊断新增回复命中为 0 时的可操作中文引导（采样结构 / 站点规则拾取 / 划词兜底）',
            '新增 v55 契约测试并通过 719/719 全量回归与三端纯净发布打包',
          ],
          pointsEn: [
            'Added handoff capability badge and one-click Clear button in Side Panel unified search',
            'Added actionable guidance in Popup health diagnostics when zero reply containers are matched',
            'Added v55 tests and verified 719/719 passing tests plus multi-browser release packages',
          ],
        },
        {
          version: 'v5.4.0',
          titleZh: '全库直达接力、工作流排序分享与快捷聚焦',
          titleEn: 'Unified Search Handoff, Workflow Sort/Share & Quick Focus',
          pointsZh: [
            'Side Panel 全库统一检索新增目标平台选择与「接力深挖 →」一键上传专题 .md',
            'Options 自定义工作流支持 ↑/↓ 排序与 JSON 导出/导入分享',
            'Side Panel 支持 Ctrl/Cmd + Shift + F 一键切换并聚焦全库搜索（716/716 测试通过）',
          ],
          pointsEn: [
            'Added direct target selection and .md handoff button in Side Panel unified search',
            'Added up/down sorting and JSON export/import sharing for custom workflows in Options',
            'Added Ctrl/Cmd + Shift + F shortcut to focus Side Panel unified search (716/716 tests passing)',
          ],
        },
        {
          version: 'v5.3.0',
          titleZh: '命令面板直达工作流、全库专题 .md 导出与备份工作流统计',
          titleEn: 'Palette Workflow Actions, Unified .md Export & Backup Workflow Count',
          pointsZh: [
            'Ctrl/Cmd + K 命令面板自动注册 4 套内置流与全部自定义工作流，键盘回车直达运行',
            'Side Panel 全库统一检索新增「导出专题 .md」一键生成结构化 Markdown 笔记',
            '备份导入预览摘要展示自定义工作流数量（713/713 测试通过）',
          ],
          pointsEn: [
            'Registered builtin and custom workflows directly inside the Ctrl/Cmd + K command palette',
            'Added one-click topic .md export in Side Panel unified search',
            'Added custom workflow counts to backup import confirmation summary (713/713 tests passing)',
          ],
        },
        {
          version: 'v5.2.0',
          titleZh: '自定义工作流管理器、全库检索增强与偏好记忆',
          titleEn: 'Custom Workflow Manager, Enhanced Unified Search & Dock Memory',
          pointsZh: [
            'Options 设置页新增可视化「自定义工作流」管理器（支持步骤勾选、目标选择与安全增删）',
            'Side Panel 全库统一检索新增类型筛选胶囊、安全 <mark> 关键词高亮与高亮引用卡一键复制',
            '工作台「更多工具 ▾」折叠状态支持跨会话持久化记忆（710/710 测试通过）',
          ],
          pointsEn: [
            'Added visual Custom Workflow manager in Options with step toggles, targets, and safe JSON persistence',
            'Added type filter chips, safe <mark> search highlights, and callout card copy to Side Panel unified search',
            'Persisted More Tools dock collapse state across sessions (710/710 tests passing)',
          ],
        },
        {
          version: 'v5.1.0',
          titleZh: '全库统一检索 UI、工作流真联动与底栏折叠减负',
          titleEn: 'Unified Search UI, Live Workflow Execution & Compact Dock',
          pointsZh: [
            'Side Panel 新增「全库」子视图，一次输入同时检索历史记录、划词高亮与知识篮',
            '预览工作台「运行流」真正联动 academic 公式预检与 handoff 接力聚焦，并支持自定义工作流',
            '预览工作台进阶工具栏新增「更多工具 ▾」折叠控制，全量测试达 706/706',
          ],
          pointsEn: [
            'Added All-in-One unified search tab in Side Panel across history, highlights, and basket',
            'Wired workbench workflow execution to live preview refresh, academic math preflight, and handoff focus',
            'Added collapsible More Tools toggle in preview dock and reached 706/706 passing tests',
          ],
        },
        {
          version: 'v5.0.0',
          titleZh: '工作流引擎、统一检索与全自动 Release 发版',
          titleEn: 'Workflow Engine, Unified Local Search & Automated Releases',
          pointsZh: [
            '新增 workflow-engine.js（4 套内置旗舰流 + 自定义流）并接入预览工作台一键运行',
            '新增 unified-search.js 支持一次查询同时检索历史记录、高亮批注与知识篮',
            '新增 .github/workflows/release.yml 自动打包并发布 Chrome / Edge / Firefox 三端 Release 附件（702/702 测试通过）',
          ],
          pointsEn: [
            'Added workflow-engine.js (4 builtin pipelines + custom workflows) wired into the preview workbench',
            'Added unified-search.js across history, highlights, and basket items with relevance ranking',
            'Added .github/workflows/release.yml to auto-publish Chrome/Edge/Firefox zip archives on tag push (702/702 tests passing)',
          ],
        },
      ],
    },
    {
      major: 'v4.x',
      labelZh: 'v4.x · 历史稳定系列',
      labelEn: 'v4.x · Previous Series',
      summaryZh: '聚焦工作流闭环、伴随式知识篮侧边栏、跨平台接力体验、备份可靠性与 CI 自动化护航。',
      summaryEn: 'Focused on workflow closure, companion knowledge basket side panel, cross-platform handoff, backup reliability, and CI automation.',
      items: [
        {
          version: 'v4.9.1',
          titleZh: '深度审计 P0 全面修复与跨模块契约测试护航',
          titleEn: 'Deep-Audit P0 Bugfixes & Cross-Module Contract Tests',
          pointsZh: [
            '补齐 background.js 注入白名单缺失的 9 个懒加载模块，恢复按需注入全链路',
            '修复 options.js 7 处 prefs 原生对象写入与 customRules 序列化错位，补齐 prefs-store 配置键',
            '修复 sidepanel.js 调用 addRecord 与 pruneOldHistory 真实删除 IndexedDB，新增 7 项跨模块契约测试（696/696）',
          ],
          pointsEn: [
            'Added all 9 moved lazy-loader modules to background.js CHATSAVOR_INJECT_MODULES whitelist',
            'Fixed 7 raw prefs writes and customRules serialization mismatch in options.js; added missing prefs-store keys',
            'Fixed sidepanel.js addRecord call, IndexedDB pruning, popup block hints, SVG sanitization, and added 7 contract tests (696/696)',
          ],
        },
        {
          version: 'v4.9.0',
          titleZh: 'v4.x 系列收官：模块 100% 实装、规划归档与取消勾选',
          titleEn: 'v4.x Finale: Full Module Wiring, Plan Archive & Clear Selection',
          pointsZh: [
            'Chat Minimap visibleItems() 正式复用 filterMinimapTurns()，统一筛选语义',
            'Options 设置页正式接入 ChatSavorOptionsHighlights（筛选、统计与 Obsidian 引用卡按钮）',
            'Side Panel 新增「取消勾选」按钮并完成 v4.0–v4.8 规划文档规范归档（689/689 测试通过）',
          ],
          pointsEn: [
            'Chat Minimap visibleItems() now delegates directly to filterMinimapTurns() as the single source of truth',
            'Options highlights panel now integrates ChatSavorOptionsHighlights with stats, filters, and Obsidian callout copy',
            'Added Clear Selection button in Side Panel and archived v4.0–v4.8 plans cleanly (689/689 tests passing)',
          ],
        },
        {
          version: 'v4.8.0',
          titleZh: 'Minimap 搜索星标过滤、Obsidian 引用卡片与模块真接线',
          titleEn: 'Minimap Filter Helper, Obsidian Callout Copy & Final Module Wiring',
          pointsZh: [
            'ChatSavorMinimap 新增 filterMinimapTurns 支持关键词与仅看星标组合过滤',
            '侧边栏高亮与设置页统一新增 Obsidian [!quote] 引用卡片格式化与一键复制',
            'options.js 正式接入 historyUiMod 与 ecoAiMod 委托调用，全量测试达 685/685',
          ],
          pointsEn: [
            'Added filterMinimapTurns helper in ChatSavorMinimap for keyword and starred-only filtering',
            'Added unified Obsidian [!quote] callout card formatting and one-click copy in Side Panel and Options',
            'Wired options.js directly to historyUiMod and ecoAiMod delegates; reached 685/685 passing tests',
          ],
        },
        {
          version: 'v4.7.0',
          titleZh: '懒加载 100% 收口、主文件去重瘦身与清空筛选',
          titleEn: 'Complete Lazy-Loading, Core Deduplication & Clear Filters',
          pointsZh: [
            '补齐 research（插入目录 / BibTeX）与 logseq 懒加载闭环，6 大迁出模块全部按需注入',
            '移除 core.js / options.js 中已被拆分模块接管的重复兜底实现，消除双份维护风险',
            'Side Panel 高亮工具条新增「清空筛选」一键按钮并优化 fallback 接力引导文案，全量测试达 680/680',
          ],
          pointsEn: [
            'Closed the last two lazy-loading gaps (research & logseq) so all 6 moved content modules load on demand',
            'Removed duplicate fallback bodies in core.js and options.js in favor of the extracted standalone modules',
            'Added one-click Clear Filters in Side Panel highlights, refined fallback handoff copy, and reached 680/680 tests',
          ],
        },
        {
          version: 'v4.6.0',
          titleZh: '懒加载闭环、第二阶段模块化拆分与独立 E2E 门禁',
          titleEn: 'Lazy-Load Closures, Phase-2 Split & E2E Workflow',
          pointsZh: [
            '为 scholar / local-ai / knowledge-graph / dev-hub 接入点击即懒加载',
            '新增 modal-tabs / modal-thread / options-history-ui / options-eco-ai 四个零构建模块',
            'Grok / 腾讯元宝 / 智谱清言升级为 verified 自动上传（共 11 个平台）并新增独立 E2E workflow',
          ],
          pointsEn: [
            'Wired click-to-load lazy injection for scholar, local-ai, knowledge-graph, and dev-hub',
            'Extracted modal-tabs, modal-thread, options-history-ui, and options-eco-ai standalone modules',
            'Promoted Grok, Yuanbao, and ChatGLM to verified uploads (11 total) and added dedicated E2E workflow',
          ],
        },
        {
          version: 'v4.5.0',
          titleZh: '注入瘦身、主力接力转正与先备份再清理',
          titleEn: 'Content Script Slimming, Major Handoff Promotion & Safe Prune',
          pointsZh: [
            '从常驻 content_scripts 移除 9 个低频离线库并纳入 lazy-loader 白名单',
            'ChatGPT / Claude / DeepSeek / Kimi 升级为 verified 自动上传 .md',
            'Options 新增「清理前先导出 .json」、Side Panel 支持高亮精确勾选批处理与 CI 三端打包干跑',
          ],
          pointsEn: [
            'Moved 9 low-frequency libraries out of permanent content_scripts into lazy-loader whitelist',
            'Promoted ChatGPT, Claude, DeepSeek, and Kimi to verified .md uploads',
            'Added backup-before-prune in Options, selective highlight batching in Side Panel, and CI release packaging dry-run',
          ],
        },
        {
          version: 'v4.4.0',
          titleZh: '侧边栏高亮批处理与旧历史清理',
          titleEn: 'Side Panel Highlight Batch Tools & Old-History Cleanup',
          pointsZh: [
            'Side Panel 新增高亮平台筛选芯片、批量加入知识篮、一键导出 Markdown 与直达接力',
            'Options 备份面板新增过期未星标历史记录清理（自动保留星标内容）',
            '持续优化深度思考（thinking）块过滤准确度并对齐 664/664 全量测试',
          ],
          pointsEn: [
            'Added highlight platform filter chips, batch add-to-basket, .md export, and direct handoff in Side Panel',
            'Added old-history cleanup in Options that prunes expired unstarred records while preserving starred items',
            'Improved thinking-block filtering accuracy and verified 664/664 passing regression tests',
          ],
        },
        {
          version: 'v4.3.0',
          titleZh: '接力支持度徽章、高亮搜索命中与存储配额条',
          titleEn: 'Handoff Support Badges, Highlight Search Hits & Quota Bar',
          pointsZh: [
            '跨平台接力（Handoff）界面展示各平台上传支持度徽章与「包含提问」开关',
            'Side Panel 高亮搜索支持 XSS 安全 <mark> 命中高亮及批量摘要/Prompt 工具',
            'Options 备份面板新增本地存储配额可视化进度条与高占用预警',
          ],
          pointsEn: [
            'Added platform upload support badges and includeQuestion toggle to the Handoff UI',
            'Added XSS-safe <mark> search hit highlighting and batch summary/prompt actions in Side Panel',
            'Added storage quota meter with high-usage warning in Options backup panel',
          ],
        },
        {
          version: 'v4.2.0',
          titleZh: '备份 v2、智能标签页跳转与 .md 附件接力',
          titleEn: 'Backup v2, Smart Tab Jump & .md Attachment Handoff',
          pointsZh: [
            '备份 v2 支持状态提示、导入前预览确认、知识篮数据纳入备份与重载提示',
            '高亮来源链接智能复用已打开标签页（忽略 hash 差异）',
            'Handoff 支持能力映射、.md 附件上传模式（含安全下载/文本回退）与通义/千问别名域名适配',
            '串行化高亮写入（移除 localStorage 回退，失败自动回滚 DOM），完善悬停批注与离线知识库抽屉',
          ],
          pointsEn: [
            'Backup v2 with status hints, import preview confirmation, knowledge basket coverage, and reload tips',
            'Smart tab reuse when jumping to highlight sources (ignoring URL hash)',
            'Handoff capability matrix, .md attachment upload mode with safe fallbacks, and Tongyi/Qianwen alias support',
            'Serialized highlighter writes with rollback on failure, hover note tooltips, and integrated KB drawer',
          ],
        },
        {
          version: 'v4.1.0',
          titleZh: '命令面板增强、导出预检与图表/公式复制',
          titleEn: 'Command Palette Recents, Preflight Badge & Diagrams Tab',
          pointsZh: [
            '预览窗新增命令面板触发按钮、最近使用置顶与敏感词未脱敏导出预检徽章',
            '新增图表（Diagrams）标签页，支持 SVG/Mermaid 提取、PNG/SVG/MD 复制与 ZIP 打包',
            '表格与公式支持复制 Markdown，公式额外支持 PowerPoint 原生 MathML 复制与 KaTeX 预览',
            '适配 Grok 新版 data-testid DOM 并清理追踪/页脚噪点',
          ],
          pointsEn: [
            'Added command palette button, recent commands pinning, and unredacted-secret preflight badge',
            'Added Diagrams tab with SVG/Mermaid extraction, PNG/SVG/MD copy, and ZIP export',
            'Added Markdown copy for tables/formulas plus PowerPoint MathML copy and KaTeX preview',
            'Updated Grok adapter for new data-testid DOM and stripped trace/footer noise',
          ],
        },
        {
          version: 'v4.0.0',
          titleZh: 'CI 自动化、Ctrl/Cmd+K 命令面板与模块化重构',
          titleEn: 'CI Workflow, Ctrl/Cmd+K Palette & Modular Refactor',
          pointsZh: [
            '接入 GitHub Actions CI 自动执行版本一致性校验与全量回归测试',
            '预览工作台新增 Ctrl/Cmd+K 全局命令面板与 ZIP 图片下载进度反馈',
            '从 core.js 拆分 modal-styles 与 modal-actions，全面打通弹窗中英双语 i18n',
          ],
          pointsEn: [
            'Added GitHub Actions CI running version parity checks and full regression tests',
            'Added Ctrl/Cmd+K command palette and ZIP image download progress events',
            'Extracted modal-styles and modal-actions from core.js and wired full modal ZH/EN i18n',
          ],
        },
      ],
    },
    {
      major: 'v3.x',
      labelZh: 'v3.x · 20 平台与知识图谱',
      labelEn: 'v3.x · 20 Platforms & PKM',
      summaryZh: '达成 20 平台适配里程碑，补齐声明式自动化、学术核验、本地 BM25 检索与批量语料导出体系。',
      summaryEn: 'Reached the 20-platform milestone and added declarative automation, academic verification, local BM25 search, and corpus exports.',
      items: [
        {
          version: 'v3.16.0',
          titleZh: '3.x 系列收官：Options 架构清理与可视化自动化规则',
          titleEn: '3.x Finale: Options IA Cleanup & Visual Auto-Rules',
          pointsZh: [
            '重构 Options 信息架构、分层导出栏、标签芯片与排序持久化',
            '新增可视化自动化规则配置与预览弹窗底部「更多工具」折叠抽屉',
          ],
          pointsEn: [
            'Refactored Options IA with layered export bar, tag chips, and persisted sort order',
            'Added visual auto-rule builder and collapsible More Tools drawer in preview modal',
          ],
        },
        {
          version: 'v3.13.0–v3.15.0',
          titleZh: '历史排序统计、Excel CSV 与 JSONL 语料导出',
          titleEn: 'History Sorting, Excel CSV & JSONL Corpus Export',
          pointsZh: [
            '支持多种历史排序模式及已选条目的字数/阅读时长统计',
            '新增 Excel 友好 CSV 导出、反选操作、JSONL 语料导出与批量移除标签',
          ],
          pointsEn: [
            'Added history sort modes and selected character/reading-time statistics',
            'Added Excel-friendly CSV export, invert selection, JSONL corpus export, and batch tag removal',
          ],
        },
        {
          version: 'v3.9.0–v3.12.0',
          titleZh: '阅读状态工作流与全格式单条再导出',
          titleEn: 'Read-Status Workflow & Full Per-Record Re-export',
          pointsZh: [
            '阅读状态筛选与历史列表实时联动，支持可点击状态徽章、进度展示与安全批量删除',
            '新增批量加标签、合并 Anki/RIS 导出与单条记录全格式再导出（Podcast/SRT/VTT/Anki/RIS）',
          ],
          pointsEn: [
            'Synced readStatus filter with history list, adding clickable badges, live progress, and safe batch delete',
            'Added batch add-tag, merged Anki/RIS exports, and full per-record re-export formats',
          ],
        },
        {
          version: 'v3.5.0–v3.8.0',
          titleZh: '话题分章、演进时间线与播客字幕导出',
          titleEn: 'Topic Chapters, Evolution Timeline & Podcast Subtitles',
          pointsZh: [
            '新增 WebVTT / SRT 字幕、播客脚本与合集章节导出',
            '新增长对话话题自动分章、双向引用回链面板（Backlinks）与对话演进时间线',
          ],
          pointsEn: [
            'Added WebVTT/SRT subtitles, podcast scripts, and anthology chapter exports',
            'Added automatic topic chapter splitting, backlinks panel, and evolution timeline',
          ],
        },
        {
          version: 'v3.0.0–v3.4.0',
          titleZh: '20 平台里程碑、BM25 检索与纯净复制',
          titleEn: '20-Platform Milestone, BM25 Search & Clean Copy',
          pointsZh: [
            '陆续接入秘塔、文心一言、知乎直答、腾讯 ima.copilot 与纳米 AI 搜索（达成 20 平台适配）',
            '新增声明式自动化规则、学术核验工具、离线知识图谱、本地 BM25 检索与可选本地 AI 引擎',
            '新增去水纯净复制、Notion/飞书/语雀适配、星标轮次导出、万能快捷键与站点规则热分享导出',
          ],
          pointsEn: [
            'Added Metaso, Yiyan, Zhida, Tencent ima.copilot, and Nami AI Search (20 platform adapters)',
            'Added declarative auto-rules, scholar verification, offline knowledge graph, local BM25 search, and optional local AI',
            'Added clean copy, Notion/Feishu/Yuque formatting, starred-turn export, hotkey actions, and rule sharing',
          ],
        },
      ],
    },
    {
      major: 'v2.x',
      labelZh: 'v2.x · 离线工作台奠基',
      labelEn: 'v2.x · Offline Foundation',
      summaryZh: '完成从单条导出扩展到离线知识库 2.0、多格式出版引擎、分发工坊与按需注入架构的跨越。',
      summaryEn: 'Evolved from a single-reply exporter into Offline KB 2.0, multi-format publishing engines, distribution studio, and lazy loading.',
      items: [
        {
          version: 'v2.8.0',
          titleZh: '层级统一、Side Panel 瘦身与生态包管理',
          titleEn: 'Z-Index Unification, Side Panel Slimming & Eco Packs',
          pointsZh: [
            '统一全站 z-index 层级、移除原生 prompt 弹窗、优化 Side Panel 窄栏体验',
            '完善生态包规则管理并补齐 6 平台 stopSelectors 防流式误触发',
          ],
          pointsEn: [
            'Unified z-index layers, replaced native prompts, and streamlined Side Panel layout',
            'Added eco-pack rule management and stopSelectors across 6 platforms',
          ],
        },
        {
          version: 'v2.7.0',
          titleZh: '按需注入瘦身与新版千问适配',
          titleEn: 'On-Demand Lazy Loader & New Qwen Adapter',
          pointsZh: [
            '11 个重型导出器改为本地按需注入（Lazy Loader），大幅降低常驻内存',
            '适配新版千问 DOM，新增一键采样结构按钮并升级品牌矢量 Logo',
          ],
          pointsEn: [
            'Moved 11 heavy exporters to local on-demand injection to cut resident memory',
            'Adapted new Qwen DOM, added 1-click structure sampler, and refreshed vector Logo',
          ],
        },
        {
          version: 'v2.6.0',
          titleZh: '多平台分发工坊、Anki 闪卡与学习周报',
          titleEn: 'Distribution Studio, Anki Cards & Learning Reports',
          pointsZh: [
            '支持知乎 / 掘金 / CSDN 与 X Thread 权重拆条导出',
            '新增 Anki Basic/Cloze 闪卡导出、7/30 天离线学习报告与 Side Panel 每日回顾',
          ],
          pointsEn: [
            'Added Zhihu/Juejin/CSDN and weighted X Thread splitting',
            'Added Anki Basic/Cloze exports, 7/30-day offline reports, and Side Panel daily review',
          ],
        },
        {
          version: 'v2.5.0',
          titleZh: '跨浏览器兼容、离线生态包与健康诊断',
          titleEn: 'Cross-Browser Builds, Eco Packs & Diagnostics',
          pointsZh: [
            '新增跨浏览器兼容层与三端打包、离线生态包、脱敏合规审计与开发者工程 Hub',
          ],
          pointsEn: [
            'Added cross-browser compatibility, multi-target packaging, eco-packs, redaction audit, and Dev Hub',
          ],
        },
        {
          version: 'v2.3.0',
          titleZh: '微信公众号排版、原生 PPTX 与跨平台接力',
          titleEn: 'WeChat Styling, Native PPTX & Context Handoff',
          pointsZh: [
            '新增微信公众号无损内联排版复制、原生可编辑 PPTX 与跨平台上下文接力原型',
          ],
          pointsEn: [
            'Added lossless inline-styled WeChat copy, editable native PPTX, and initial context handoff',
          ],
        },
        {
          version: 'v2.1.0–v2.2.0',
          titleZh: '离线知识库 2.0、Deep Research 与工作流闭环',
          titleEn: 'Offline KB 2.0, Deep Research & Workflow Closure',
          pointsZh: [
            '上线 IndexedDB 离线知识库 2.0（本地倒排索引、Obsidian MOC 双链索引）',
            '支持 Deep Research 目录/参考文献导出、主题工坊与 Logseq 原生大纲导出',
          ],
          pointsEn: [
            'Launched IndexedDB Offline KB 2.0 with local inverted index and Obsidian MOC generator',
            'Added Deep Research TOC/citations, custom theme workshop, and Logseq outline export',
          ],
        },
      ],
    },
  ];

  let activeMajorIdx = 0;

  function renderChangelog() {
    const tabsEl = document.getElementById('clMajorTabs');
    const summaryEl = document.getElementById('clMajorSummary');
    const timelineEl = document.getElementById('clTimeline');
    if (!tabsEl || !summaryEl || !timelineEl) return;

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
