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
      'nav.install': '快速安装',
      'nav.cta': '免费安装',
      'hero.badge': 'v2.7.0 · 100% 本地离线 · 539/539 回归测试通过',
      'hero.title1': '把每一场 AI 深度对话，',
      'hero.title2': '炼成永久的高保真知识资产',
      'hero.subtitle':
        '零构建 Manifest V3 Chrome 扩展。覆盖 ChatGPT、Claude、DeepSeek、NotebookLM、Open WebUI 等 15+ AI 平台，支持离线代码语法高亮、Mermaid/Canvas 保真与中英双语，一键高保真导出 Markdown、原生可编辑公式 Word、洁净 PDF、LaTeX、EPUB 3.0、离线幻灯片与高清长图卡片。',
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
      'platforms.title': '一次安装，打通 15+ 海内外主流 AI 平台',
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
      'bento.c0Tag': 'v2.7 全链路 UI 闭环',
      'bento.c0Title': '分发、闪卡、学习回顾，一键真正落地',
      'bento.c0Desc': '知乎 / 掘金 / CSDN 与 X Thread 权重拆条、Anki Basic / Cloze 三入口、7/30 天离线学习报告和 Side Panel 每日回顾均已接入真实 UI；11 个重型导出器改为本地按需注入，仅保留 55 个核心常驻脚本。',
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
      'bento.c6C': '一键复制 MD',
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
      'sec.b4Title': '539 项自动化测试护航',
      'sec.b4Desc': 'node:test + JSDOM 全量回归 0 fail',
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
      'nav.install': 'Install',
      'nav.cta': 'Install Free',
      'hero.badge': 'v2.7.0 · 100% Local Offline · 539/539 Tests Passing',
      'hero.title1': 'Turn Every AI Conversation into',
      'hero.title2': 'Permanent, Publication-Grade Knowledge',
      'hero.subtitle':
        'Zero-build Manifest V3 Chrome extension for 15+ AI platforms (ChatGPT, Claude, DeepSeek, NotebookLM, Open WebUI & more). Offline syntax highlighting, Mermaid/Canvas fidelity, bilingual UI, and lossless export to Markdown, editable OMML Word, clean PDF, Overleaf LaTeX, EPUB 3.0, offline slides, and Retina cards — 100% offline.',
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
      'platforms.title': 'One Extension for 15+ Global & Chinese AI Platforms',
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
      'bento.c0Tag': 'v2.7 Complete UI Workflows',
      'bento.c0Title': 'Distribution, Flashcards and Reviews—Fully Wired',
      'bento.c0Desc': 'Zhihu/Juejin/CSDN and weighted X Threads, three Anki Basic/Cloze entries, 7/30-day offline reports, and Side Panel daily review now all have real UI. Eleven heavy exporters are injected locally on demand, leaving only 55 core resident scripts.',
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
      'bento.c6C': 'Copy Markdown',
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
      'sec.b4Title': '539 Automated Regression Tests',
      'sec.b4Desc': 'node:test + JSDOM full suite with 0 failures',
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
