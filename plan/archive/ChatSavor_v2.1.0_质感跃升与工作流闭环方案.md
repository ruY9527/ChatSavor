# ChatSavor v2.1.0 质感跃升与工作流闭环方案

> **文档定位**：本规范面向 ChatSavor **v2.1.0**（基于 `v2.0.6` / `425/425` 测试基线），定义 5 个分阶段交付包（Phase 1–5）的详细架构设计、模块接口、UI 契约保护、边界条件与自动化验收蓝图。
>
> **核心工程原则**：**零构建（Zero-Build）· 100% 本地离线 · 物理模块解耦 · 425 项既有测试 0 回归**。

---

## 一、全局工程红线与契约保护

1. **零构建与零外网依赖**：
   - 全部源码保持纯浏览器原生 JS（IIFE + `'use strict'`），不引入编译步骤或远程 CDN/字体/API。
   - 新增内容脚本按依赖顺序注册至 `chrome-extension/manifest.json` 的 `content_scripts[0].js`。
2. **既有契约不可破坏**：
   - `src/content/core.js` 预览弹窗既有 **12 个导出/操作按钮精确 `textContent` 契约**（`tests/ui-redesign.test.cjs`）在默认中文模式下保持不变。
   - `src/popup/popup.html` 既有按钮 ID（`#convert-latest`、`#export-all`、`#multi-select`、`#convert-selection`、`#scan-page`、`#multi-qa-select`、`#open-options`、`#copy-diagnostics`、`#start-rule-picker`）保持向后兼容。
   - `src/options/options.html` 既有控件 ID 全部保留，仅在视觉组织上升级为侧边栏导航分页。
   - `src/content/core.js` 保留 `saveHistory` 中 `local.get('history')` 与 `slice(0, 50)` 的降级实现，确保既有源码契约测试通过。
   - 单问答偏好（`prefs`）与多问答偏好（`multiQaPrefs`）保持存储隔离。
3. **安全与隐私底线**：
   - 离线代码语法高亮输出必须先 HTML 转义再注入 Token `<span>`，严禁未转义代码直拼 DOM。
   - Mermaid SVG 捕获与嵌入必须经 `sanitizeHtml()` / XML 净化，剥离 `<script>`、`on*` 事件与 `javascript:` URL。
   - 增量续导指纹仅存储规范化 URL 与哈希/轮次号，不存储明文正文。

---

## 二、总体模块地图

| 阶段 | 主题 | 新增/核心改动文件 | 新增测试文件 |
| --- | --- | --- | --- |
| **Phase 1** | 架构拆分 + 侧边栏设置中心 | `src/content/prefs-store.js` [新增], `src/content/export-runner.js` [新增], `src/content/core.js`, `src/options/options.html`, `src/options/options.js` | `tests/v21-arch-and-options.test.cjs` |
| **Phase 2** | 工作台效率闭环 | `src/content/core.js`, `src/popup/popup.html`, `src/popup/controller.js`, `src/background.js` | `tests/v21-workbench-flow.test.cjs` |
| **Phase 3** | 离线语法高亮 + Mermaid/Canvas 保真 | `src/lib/syntax-highlight.js` [新增], `src/content/markdown.js`, `src/lib/card-image.js`, `src/lib/slides-builder.js`, `src/lib/epub-builder.js`, `src/export/print.html`, `src/content/platforms/{claude,chatgpt,gemini}.js` | `tests/v21-highlight-mermaid-canvas.test.cjs` |
| **Phase 4** | 长对话增量续导 + 知识库再导出 + 新平台 | `src/lib/incremental-tracker.js` [新增], `src/content/multi-qa-model.js`, `src/content/multi-qa-picker.js`, `src/options/options.html/js`, `src/content/platforms/{notebooklm,openwebui}.js` [新增] | `tests/v21-incremental-kb-platforms.test.cjs` |
| **Phase 5** | 中英双语 i18n + 发布流水线 + 文档同步 | `_locales/{zh_CN,en}/messages.json` [新增], `src/lib/i18n.js` [新增], `scripts/pack-release.cjs` [新增], `package.json`, `manifest.json`, `README.md`, `USER_USE.md`, `docs/` | `tests/v21-i18n-and-release.test.cjs` |

---

## 三、分阶段详细设计

### Phase 1：架构拆分与侧边栏设置中心

1. **拆分 `core.js` 内部职责**：
   - **`src/content/prefs-store.js`**（暴露 `window.ChatSavorPrefs`）：
     - 统一管理 `PREFS_DEFAULTS`、`cachedPrefs`、`syncPrefsFromStorage`、`persistPref`、`storage.onChanged` 监听与各类 typed getter（含新增 `lang`、`quickAction`、`activeVaultProfile`、`wideModal`）。
     - `core.js` 优先委托给 `window.ChatSavorPrefs`，无此模块时保持安全回退。
   - **`src/content/export-runner.js`**（暴露 `window.ChatSavorExportRunner`）：
     - 抽离 `saveBlob`、`downloadBlob`、`singleFileHtml`、`downloadPdf`、`legacyPdf`、`docxHtml`、`downloadDocx`、`buildObsidianUri`，减少 `core.js` 体积并便于单元测试。
2. **设置与知识库侧边栏导航（`options.html` / `options.js`）**：
   - 顶部保留品牌头与状态栏，主体升级为左侧固定导航 + 右侧分面板（默认展示「导出与偏好」，支持 URL hash `#kb` / `#templates` / `#rules` / `#backup` 直达）：
     - `tab-prefs`：导出与排版偏好
     - `tab-templates`：模板、预设与多本地库（**新增文件名与 Frontmatter 实时预览盒**，输入模板实时展示渲染结果）
     - `tab-privacy`：隐私脱敏（**新增脱敏规则试测沙盒**）与自定义站点规则
     - `tab-kb`：离线知识库（宽屏独立视图）
     - `tab-backup`：全量备份与恢复
   - 所有既有 DOM ID 保持不变，保证既有 `options.test.cjs`、`templates-and-vault.test.cjs`、`history-kb.test.cjs`、`redactor-and-shortcuts.test.cjs` 全部零修改通过。

### Phase 2：工作台效率闭环

1. **工作台就地切换导出预设与本地库 Profile**：
   - 在预览弹窗控制条中新增：
     - `select.preset-quick-select`：列出全部内置预设（Obsidian 归档 / 学术论文 / 社交分享）与用户自定义预设；选中后即时应用对应的 Frontmatter、提问排版、CoT 策略、长图主题与比例，实时重绘预览与 Markdown 源码（保留用户手动编辑正文）。
     - `select.vault-profile-select`：读取已保存的本地库 Profile 列表（`vaultProfiles`）；选中后立即持久化为当前激活的本地库，点击「保存到本地库」时直写该 Profile 对应的目录与子路径。
2. **胶囊快捷动作自定义**：
   - `prefs` 新增 `quickAction`：`'copy-md'`（默认，文案 `复制 MD`）、`'save-vault'`（直写本地库）、`'copy-card'`（复制长图）。
   - 默认值 `'copy-md'` 100% 保持既有行为与按钮文案。
3. **Popup 快捷状态栏与知识库直达**：
   - 在 `popup.html` 状态卡下方新增紧凑徽标行，展示当前激活的本地库名称与当前语言/快捷信息，并新增 `#open-kb` 按钮一键打开 `options.html#kb`。

### Phase 3：离线代码语法高亮 + Mermaid / Canvas 保真

1. **零依赖离线语法高亮器（`src/lib/syntax-highlight.js`）**：
   - 暴露 `window.ChatSavorHighlight`，提供 `highlightCode(code, lang)` 与 `highlightHtmlBlocks(html)` 及主题 CSS `getCss()`。
   - 支持语言家族：JS/TS/JSX/TSX、Python、Java/Kotlin/C#/Go/Rust/C/C++、SQL、Bash/Shell/PowerShell、JSON、YAML、HTML/XML、CSS、Diff。
   - 纯正则单遍扫描，先完整 HTML 转义，仅输出受控 `<span class="cs-hl-*">`，杜绝 XSS 与嵌套替换污染。
   - 接入：`ChatSavorMarkdown.render()`、`singleFileHtml`、`print.html`、`card-image.js`、`slides-builder.js`、`epub-builder.js`（XHTML 安全）。
2. **Mermaid SVG 捕获与保真**：
   - 在 `markdown.js` DOM 提取阶段识别已渲染的 Mermaid 容器（`.mermaid svg`、`[data-mermaid] svg`、`svg[id^="mermaid"]`）：
     - 若存在原始源码（`data-mermaid-source` / `data-source` / 邻近 `code.language-mermaid`），Markdown 输出标准 ` ```mermaid ` 代码块，并在导出上下文保留 `mermaidSvgMap`；
     - 若仅有渲染后的 SVG，则按块级无损 SVG 保留，确保 Word / PDF / 长图 / HTML 不丢图。
3. **Claude Artifacts / ChatGPT Canvas / Gemini Canvas 联动提取**：
   - 为 `claude.js`、`chatgpt.js`、`gemini.js` 增加 `extractSidePanel(doc)` 钩子：当页面打开侧边栏 Canvas/Artifact 且存在独立正文/代码内容时，在单条回复提取时自动识别并以 `### Artifact / Canvas` 分节附带（避免重复提取已包含在正文中的文本）。

### Phase 4：长对话增量续导 + 知识库二次导出 + 新平台

1. **长对话增量追踪器（`src/lib/incremental-tracker.js`）**：
   - 暴露 `window.ChatSavorIncremental`，使用 `chrome.storage.local`（键 `exportCursors`，保留最近 200 场对话）记录每场对话（规范化 `origin + pathname`）上次导出的：`lastCount`、`lastFingerprint`（DJB2 哈希，不存正文）、`updatedAt`。
   - 接入 `multi-qa-model.js` 与 `multi-qa-picker.js`：
     - 打开多问答工作台时自动比对历史游标，为新出现的问答标记 `isNew: true` 与 `新增` 徽标；
     - 筛选芯片栏新增 **`仅新增 (N)`** 芯片（当存在历史游标且有新增轮次时显示）；
     - 每次成功导出（合并/拆分/写库）后自动推进该对话的游标。
2. **离线知识库增强（`options.html` / `options.js`）**：
   - 历史卡片新增**「编辑」**（行内编辑 Markdown 正文并回写 IndexedDB）与**「再导出」**（支持单条直接导出为 `.html`、`.pdf` 打印页、`.docx`、`.epub`、`.slides.html`）。
3. **新平台开箱即用适配**：
   - 新增 `src/content/platforms/notebooklm.js`（适配 `notebooklm.google.com`）与 `src/content/platforms/openwebui.js`（通用特征匹配 Open WebUI / LobeChat 常见 DOM 结构，补充 `manifest.json` 权限）。

### Phase 5：中英双语国际化（i18n）、发布脚本与文档同步

1. **双语国际化（`chrome-extension/_locales/` + `src/lib/i18n.js`）**：
   - 新增 `_locales/zh_CN/messages.json` 与 `_locales/en/messages.json`。
   - 新增 `window.ChatSavorI18n`：`t(key, vars)`、`getLang()`、`setLang('auto' | 'zh' | 'en')`、`applyToDocument(doc)`。
   - 默认 `'auto'` 在中文环境及无 `chrome.i18n` 的测试环境下回退为 `'zh'`，确保全部既有中文契约测试 100% 通过；切换到 `'en'` 时 Popup、Options、工作台核心文案完整切换英文。
2. **自动化发布打包脚本（`scripts/pack-release.cjs`）**：
   - 新增 `npm run pack:release`：校验版本一致性，将纯净运行时文件打包至 `dist/ChatSavor-v2.1.0.zip`（排除 `tests/`、`node_modules/`、`scripts/`、`.pem`、`.git`）。
3. **版本升级与文档同步**：
   - `package.json` 升级至 `2.1.0`，执行 `npm run sync:version` 同步 `manifest.json` 与 `bridge.js`。
   - 同步更新 `README.md`、`USER_USE.md`（保持逐字嵌入一致）及 `docs/index.html`、`docs/app.js` 版本号与新特性说明。

---

## 四、验收标准

- 既有 **425 项测试 100% 通过**，零回归。
- 新增 5 个阶段专项测试文件，全量测试通过数提升至 **500+ 项**。
- `npm --prefix chrome-extension run check:version` 校验 `2.1.0` 一致通过。
- `npm --prefix chrome-extension run pack:release` 成功生成纯净商店发布包。
