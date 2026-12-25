# ChatSavor 六大能力扩展与生态升级方案

> **文档定位**：本规范面向 ChatSavor（当前基线 `v2.0.6`，`300/300` 测试通过），系统定义下一阶段的 **6 大扩展能力（Phase 1–6）** 及 **文档同步验收（Phase 7）** 的完整架构设计、模块接口、数据模型、UI 交互、边界条件与自动化测试蓝图，可直接作为编码代理（如 DeepSeek Harness / Codex）的分阶段施工规范。
>
> **核心工程原则**：**零构建（Zero-Build） · 100% 本地离线 · 物理模块解耦 · 强契约零回归**。

---

## 一、 全局工程红线与契约保护（执行前必读）

任何阶段的代码修改都必须严格遵守以下约束：

1. **零构建与零外网依赖**：
   - 所有扩展源码保持纯浏览器原生 JS（IIFE + `'use strict'`），不引入 Webpack/Vite/TypeScript 编译步骤，不引入任何远程 CDN、字体或联网 API。
   - 新增内容脚本必须按依赖顺序注册到 `chrome-extension/manifest.json` 的 `content_scripts[0].js` 中（`connection.js` 会自动同步读取它进行热重载注入）。
2. **既有 300 项测试 0 回归**：
   - 任何阶段完成后必须执行 `npm --prefix chrome-extension test` 和 `npm --prefix chrome-extension run check:version`，保证既有 300 项测试与新增测试全部通过。
3. **既有 UI 与数据契约不可破坏**：
   - `src/content/core.js` 中预览弹窗既有 **12 个导出/操作按钮的精确 `textContent` 契约**（见 `tests/ui-redesign.test.cjs`）严禁改名或删除；新增能力通过独立开关、新标签页或扩展按钮区域承载。
   - `src/popup/popup.html` 既有按钮 ID（`#convert-latest`、`#export-all`、`#multi-select`、`#convert-selection`、`#scan-page`、`#multi-qa-select`、`#open-options`、`#copy-diagnostics`）保持向后兼容。
   - 单问答偏好（`prefs`）与多问答偏好（`multiQaPrefs`）保持存储隔离。
4. **安全与隐私底线**：
   - 所有新增 HTML 预览、EPUB/Slides 导出内容必须经 `ChatSavorMarkdown.sanitizeHtml()`（或严格 XHTML 序列化）净化，严禁未转义的用户内容直接拼接 `innerHTML`。
   - 所有文件路径拼接（自定义模板、本地库写入、ZIP 打包）必须过滤 `..`、盘符、控制字符与非法文件名字符，防止路径穿越。
   - 诊断信息继续严格脱敏，不泄露聊天正文与完整 URL 路径。
5. **分阶段交付纪律**：
   - 严格按 **Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5 → Phase 6 → Phase 7** 顺序推进；每完成一个 Phase，必须运行全量测试并确认 0 失败后再进入下一 Phase。

---

## 二、 总体规划与模块地图

| 阶段 | 能力主题 | 核心新增/改动文件 | 新增测试文件 |
| --- | --- | --- | --- |
| **Phase 1** | 多问答（Multi-QA）生态深化 | `multi-qa-model.js`, `multi-qa-picker.js`, `background.js`, `fs-vault.js`, `writer.js` | `tests/multi-qa-ext.test.cjs` |
| **Phase 2** | 模板化与知识库工作流升级 | `src/lib/template-engine.js` [新增], `metadata.js`, `fs-vault.js`, `options.html/js`, `core.js` | `tests/templates-and-vault.test.cjs` |
| **Phase 3** | 内容提取与结构化导出扩展 | `src/content/structured-extractor.js` [新增], `src/content/rule-picker.js` [新增], `core.js`, `bridge.js`, `options.html/js` | `tests/structured-and-picker.test.cjs` |
| **Phase 4** | 离线导出形态与长图玩法扩展 | `src/lib/epub-builder.js` [新增], `src/lib/slides-builder.js` [新增], `zip.js`, `card-image.js`, `core.js` | `tests/epub-slides-card.test.cjs` |
| **Phase 5** | 跨对话离线知识库（历史中心升级） | `src/lib/history-db.js` [新增], `core.js`, `options.html/js` | `tests/history-kb.test.cjs` |
| **Phase 6** | 隐私脱敏与快捷交互 | `src/lib/redactor.js` [新增], `core.js`, `manifest.json`, `background.js`, `options.html/js` | `tests/redactor-and-shortcuts.test.cjs` |
| **Phase 7** | 文档同步与全量回归验收 | `README.md`, `USER_USE.md` | 全量测试 + 一致性校验 |

---

## 三、 Phase 1：多问答（Multi-QA）生态深化

### 1.1 目标与现状缺口
当前 `multi-qa-model.js` 的 `buildSplitZip()` 仅把纯 Markdown 文本打包进 ZIP，未离线抓取问答中的图片，也不支持直接写入本地库；`multi-qa-picker.js` 仅支持关键词搜索与逐条勾选，长对话下缺少区间多选与条件过滤。

### 1.2 详细设计

#### A. 拆分导出支持离线含图（`buildSplitZipWithAssets`）
- **文件**：`chrome-extension/src/content/multi-qa-model.js`
- **保留兼容**：保留同步的 `buildSplitZip(extractedItems, options, pageMeta)` 签名与行为不变（保护既有 `tests/multi-qa.test.cjs`）。
- **新增异步方法**：`buildSplitZipAsync(extractedItems, options, pageMeta)`：
  1. 当 `options.bundleAssets === true`（默认开启，可在选择器底部勾选「离线打包图片」）且 `window.ChatSavorAssets` 可用时：
     - 对每条已选问答生成的 Markdown 调用 `ChatSavorAssets.collectAndFetchAssets(markdown)`。
     - 为避免不同问答的图片重名，将第 `i` 组问答的资源路径前缀化为 `assets/qa01_fig_01.png`，并重写对应 `.md` 中的引用路径为 `./assets/qa01_fig_01.png`。
     - 同一 URL 在多次问答中重复出现时去重复用同一份 `bytes` 和路径。
  2. 将 `00_目录索引.md`、所有 `NN_<title>.md` 及所有 `assets/*` 打包为单个 ZIP 下载；外链抓取失败时保留原 URL 并在选择器状态栏汇总提示失败张数。
  3. 返回 Promise：`{ blob, filename, stats: { total, fetched, failed }, entriesCount }`。

#### B. 多问答拆分直写本地库
- **文件**：`chrome-extension/src/lib/fs-vault.js`、`chrome-extension/src/background.js`、`chrome-extension/src/export/writer.js`、`chrome-extension/src/content/multi-qa-model.js`、`chrome-extension/src/content/multi-qa-picker.js`
- **fs-vault.js 新增 API**：`writeBatchToDirectory(rootHandle, subDir, files)`
  - `files`: `Array<{ relativePath: string, data: Uint8Array | string }>`（如 `00_目录索引.md`、`01_xxx.md`、`assets/qa01_fig_01.png`）。
  - 对每个 `relativePath` 使用 `safeSegments()` 逐级校验并创建子目录，严格拒绝 `..` 与绝对路径。
- **background.js 新增消息**：`CHATSAVOR_WRITE_VAULT_BATCH`
  - 复用 `CHATSAVOR_WRITE_VAULT` 的权限检查逻辑：已授权则静默写入 `<vaultDir>/<topicFolder>/`；未授权/待确认则写入 `storage.session` 临时任务并打开 `writer.html` 完成授权写盘后清理缓存。
- **Picker UI**：底部导出栏新增次按钮 `写入本地库`（仅在检测到本地库已绑定或点击后若未绑定则给出引导提示“请先在设置中心绑定本地库文件夹”）。

#### C. 选择器增强：区间勾选与元信息筛选
- **文件**：`chrome-extension/src/content/multi-qa-model.js`、`chrome-extension/src/content/multi-qa-picker.js`
- **模型元数据扩展**：`collectQAItems(adapter)` 中每项 `QAItem` 增加轻量标记（不触发 Turndown）：
  - `hasCode: !!turn.element.querySelector('pre, code')`
  - `hasMath: !!turn.element.querySelector('.katex, mjx-container, math, [data-math]') || /\$\$[\s\S]+?\$\$/.test(answerText)`
  - `hasImage: !!turn.element.querySelector('img, svg')`
- **筛选芯片栏（Filter Chips）**：在搜索框下方增加单选/组合过滤芯片：`全部`、`已选`、`含思考`、`含公式`、`含代码`；与搜索关键词取交集作用于 `visibleItems(state)`。
- **Shift + 点击连续区间勾选**：
  - 记录 `state.lastClickedId`；当用户按住 `Shift` 点击某条复选框或卡片时，将 `visibleItems` 中 `lastClickedId` 到当前项之间的所有可见项统一设为当前目标选中状态。
- **元信息标签展示**：卡片底部元信息区除字数和 `含思考` 外，按需展示 `含公式`、`含代码`、`含图` 紧凑徽章。

### 1.3 Phase 1 验收测试（`tests/multi-qa-ext.test.cjs`）
- `buildSplitZipAsync` 对多组问答图片去重、路径重写（`./assets/qa01_fig_01.png`）与失败降级测试。
- `writeBatchToDirectory` 正常嵌套写盘与 `../evil.md` 路径穿越拦截测试。
- `Shift+点击` 连续区间勾选（正向与反向）及在搜索过滤状态下的区间边界测试。
- 筛选芯片（`含思考` / `含公式` / `含代码` / `已选`）与搜索关键词组合过滤测试。

---

## 四、 Phase 2：模板化与知识库工作流升级

### 2.1 目标与现状缺口
当前 `metadata.js` 的文件名（`YYYY-MM-DD_平台_标题.ext`）与 YAML Frontmatter 字段固定不可定制；`fs-vault.js` 仅支持单一根目录覆盖写入，不支持按日期追加到 Daily Note，也不支持多库/导出预设切换。

### 2.2 详细设计

#### A. 轻量模板引擎（新增 `chrome-extension/src/lib/template-engine.js`）
- 暴露全局 `window.ChatSavorTemplate`（纯字符串替换，**严禁 `eval` / `new Function`**）。
- **内置变量**：
  - `{{date}}`（`YYYY-MM-DD`）、`{{year}}`、`{{month}}`、`{{day}}`、`{{time}}`（`HH-mm`）、`{{datetime}}`（`YYYY-MM-DD HH:mm`）
  - `{{platform}}`（如 `ChatGPT`）、`{{platformId}}`（如 `chatgpt`）
  - `{{title}}`（已清洗标题，最长 60 字符）、`{{mode}}`（`single` / `conversation` / `multi-qa` / `selection`）
- **核心函数**：
  - `renderFilename(template, meta, ext)`：默认模板为 `{{date}}_{{platform}}_{{title}}`（与现有行为 100% 兼容）；支持带 `/` 的相对子路径（如 `{{platform}}/{{year}}-{{month}}/{{date}}_{{title}}`），自动过滤非法字符与 `..`。
  - `renderFrontmatter(style, meta, options)`：
    - `obsidian`（默认，保持现有 YAML 格式，支持追加用户配置的 `customTags` 数组）
    - `logseq`（`title:: ...`、`platform:: ...`、`tags:: ai-chat, ...` 属性块格式）
    - `hugo`（含 `date` ISO 时间、`draft: false`、`categories`、`tags`）
    - `custom`（用户自定义文本模板，支持上述 `{{var}}` 占位符）

#### B. 追加写入模式（Append to Daily Note / 指定文件）
- **文件**：`chrome-extension/src/lib/fs-vault.js`、`chrome-extension/src/background.js`、`chrome-extension/src/content/core.js`、`chrome-extension/src/options/options.html`、`chrome-extension/src/options/options.js`
- **fs-vault.js 新增 API**：`appendToDirectoryFile(rootHandle, subDir, filename, markdownChunk, separator)`
  1. 若目标文件已存在，先读取原文本，再拼接 `\n\n---\n\n`（可配置分隔符）与新内容（追加时自动跳过重复的 YAML Frontmatter），最后写回。
  2. 若文件不存在，则直接创建并写入。
- **配置项**（存入 `prefs`）：
  - `vaultWriteMode`: `'create'`（默认，每次新建文件） | `'append-daily'`（追加到 `{{date}}.md`） | `'append-file'`（追加到指定文件名，如 `AI-Inbox.md`）
  - `vaultDailySubDir`: Daily Note 子目录（如 `Daily`）
  - `vaultAppendFilename`: 自定义汇总文件名
- **Obsidian URI 追加支持**：当 `vaultWriteMode !== 'create'` 时，发送到 Obsidian 可通过 `obsidian://new?...&append=true` 触发原生追加。

#### C. 多本地库绑定与场景预设（Profiles）
- **IndexedDB 多库存储**：在 `fs-vault.js` 中保留默认键 `'vaultRoot'` 向后兼容，新增：
  - `listVaultProfiles()` / `saveVaultProfile(id, name, handle)` / `deleteVaultProfile(id)` / `getVaultHandleById(id)`
  - 存储于 IndexedDB `chatsavor_fs` 的 `handles` 表（键格式 `vaultProfile:<id>`），并在 `chrome.storage.local` 的 `vaultProfilesMeta` 中保存 `{ id, name, subDir }` 列表供界面展示。
- **场景导出预设（Export Profiles）**：
  - 存储键 `exportProfiles`（内置 3 套只读推荐模板 + 支持用户新增/应用）：
    1. `obsidian-archive`：Frontmatter 开 + Callout 提问 + 折叠思考 + 本地库写入
    2. `academic-paper`：Frontmatter 关 + Heading 提问 + 隐藏思考 + 学术暖纸主题
    3. `social-share`：Frontmatter 关 + Callout 提问 + 隐藏思考 + 3:4 卡片长图
  - 在 `options.html` 中可管理模板、多库与预设；在预览弹窗与设置中心均可一键应用预设。

### 2.3 Phase 2 验收测试（`tests/templates-and-vault.test.cjs`）
- `renderFilename` 对默认模板、嵌套目录模板、特殊字符与 `../../etc/passwd` 路径穿越的清洗测试。
- `renderFrontmatter` 四种风格（`obsidian` / `logseq` / `hugo` / `custom`）及自定义标签输出测试。
- `appendToDirectoryFile` 对“文件不存在新建”与“文件已存在追加且去重 Frontmatter”的真行为测试。
- 多库 Handle 存取与旧 `'vaultRoot'` 兼容性回归测试。

---

## 五、 Phase 3：内容提取与结构化导出扩展

### 3.1 目标与现状缺口
当前预览工作台仅有 `预览 / Markdown / 公式 (N)` 三个标签页，用户面对包含多段代码或复杂数据表的 AI 回复时，无法单独抽取代码项目或导出 CSV 表格；此外，新平台自定义规则依赖手写 JSON 选择器，普通用户上手门槛高。

### 3.2 详细设计

#### A. 结构化提取模块（新增 `chrome-extension/src/content/structured-extractor.js`）
暴露全局 `window.ChatSavorStructured`：

1. **代码块解析 `extractCodeBlocks(markdown)`**：
   - 解析所有围栏代码块（支持 3 个及以上反引号/波浪号，避免被嵌套代码块误截断）。
   - 返回 `Array<{ index, lang, filename, code, lineCount }>`。
   - **文件名启发式识别**：
     - 优先检查代码围栏 info string（如 `` ```js title="src/app.js" `` 或 `` ```python:utils/calc.py ``）；
     - 其次检查代码块首行注释（`// path/to/file.js`、`# path/to/file.py`、`/* path/to/file.css */`、`<!-- index.html -->`）；
     - 否则自动命名为 `snippet_01.<ext>`（内置常见语言后缀映射）。
   - **`buildCodeZip(blocks, baseName)`**：使用 `ChatSavorZip.pack()` 将所有代码块按识别出的相对路径（经安全路径清洗，冲突自动加 `_2` 后缀）打包为 `<baseName>_code.zip`。

2. **Markdown 表格解析 `extractTables(markdown)`**：
   - 识别标准 GFM 表格（表头行 + 分隔行 `|---|` + 数据行），跳过代码块内部的管道符。
   - 正确处理转义管道符 `\|`。
   - 返回 `Array<{ index, headers: string[], rows: string[][], rowCount, colCount }>`。
   - **`tableToCsv(table)`**：生成符合 RFC 4180 规范的 CSV（双引号转义、含逗号/换行字段加引号），并带 UTF-8 BOM（`\uFEFF`）确保 Excel 打开中文不乱码。
   - **`tableToTsv(table)`**：生成制表符分隔文本，方便一键复制直接粘贴到 Excel / 飞书表格 / Google Sheets。

3. **结构化 JSON / JSONL 导出 `buildStructuredExport(payload, format)`**：
   - 统一输出 Schema：
     ```json
     {
       "schemaVersion": "1.0",
       "exportedAt": "2026-12-01T21:00:00.000Z",
       "platform": "ChatGPT",
       "title": "对话标题",
       "sourceUrl": "https://chatgpt.com/c/xxx",
       "mode": "multi-qa",
       "turns": [
         {
           "index": 1,
           "question": "...",
           "answer": "...",
           "thinking": "...",
           "citations": [{ "index": 1, "title": "...", "url": "..." }]
         }
       ]
     }
     ```
   - `format === 'jsonl'` 时每轮问答输出一行独立 JSON 对象（携带 `platform`、`title`、`sourceUrl`），可直接用于 RAG / 微调语料管道。

#### B. 预览工作台扩展（`chrome-extension/src/content/core.js`）
- **动态标签页**（当存在对应内容时展示，避免空页干扰）：
  - `代码 (N)`：展示每个代码块的语言、推定文件名、行数预览，提供 `复制代码`、`下载单文件` 和顶部 `打包全部代码 (.zip)` 按钮。
  - `表格 (N)`：渲染紧凑表格预览，每个表格提供 `复制 TSV (Excel)` 和 `下载 .csv` 按钮。
- **结构化导出入口**：在导出区新增扩展折叠菜单或二级按钮组（不影响既有 12 个按钮的精确 `textContent`），提供 `.json`、`.jsonl`（以及 Phase 4 的 `.epub`、`.slides.html`）。

#### C. 可视化自定义站点规则拾取器（新增 `chrome-extension/src/content/rule-picker.js`）
- **入口**：在 `options.html` 自定义规则卡片增加说明，同时在 `popup.html`（或设置页触发当前标签页消息 `START_RULE_PICKER`）允许在任意未内置支持的聊天网站启动拾取器。
- **交互流程**（独立 Shadow DOM `.ai-saver-rulepicker-host`，关闭后完全销毁）：
  1. **步骤 1（选 AI 回复）**：鼠标移动时用半透明遮罩高亮当前元素并显示生成的候选选择器与当前页面匹配数（如 `匹配 6 条`）；点击锁定 `responseSelector`。
  2. **步骤 2（选用户提问，可跳过）**：点击一条用户消息锁定 `userSelector`，或点击「跳过」。
  3. **选择器泛化算法 `generateGeneralSelector(el)`**：
     - 优先寻找稳定的语义属性（`data-message-author-role`、`data-testid`、`data-role`、`role`）；
     - 其次过滤掉含随机哈希的 CSS-in-JS 类名（如 `css-1a2b3c`、`sc-xxxxx`），保留语义类名组合；
     - 在页面上实时校验匹配节点数并展示预览。
  4. **保存与即时生效**：写入 `chrome.storage.local` 的 `customRules`（按 `hostPattern` 去重更新），并立即调用 `ChatSavorGeneric.startWithCustomRules()` 激活按钮注入。

### 3.3 Phase 3 验收测试（`tests/structured-and-picker.test.cjs`）
- `extractCodeBlocks` 嵌套围栏、文件名注释识别、语言后缀映射与 `buildCodeZip` 防路径穿越测试。
- `extractTables` 转义管道符、代码块内假表格忽略、`tableToCsv`（BOM + 引号转义）与 `tableToTsv` 测试。
- `buildStructuredExport` 的 JSON / JSONL 输出 Schema 校验。
- `rule-picker.js` 的 `generateGeneralSelector` 过滤随机哈希类名、拾取保存写入 `customRules` 与 `Esc` 退出清理 DOM 测试。

---

## 六、 Phase 4：离线导出形态与长图玩法扩展

### 4.1 目标与现状缺口
当前已具备 3 主题长图与离线 ZIP 能力，但长图缺乏社交媒体比例预设与自定义页脚署名；对于长对话/多问答深度阅读与汇报演示，缺少电子书（`.epub`）和演示文稿（`.slides.html`）形态。

### 4.2 详细设计

#### A. `src/lib/zip.js` 扩展支持未压缩（STORED）条目
- **关键规范约束**：EPUB 3.0 标准强制要求 ZIP 中第一个文件必须是 `mimetype`，内容为 `application/epub+zip`，且**必须使用 STORED（压缩方法 `0`）无额外字段**。
- 在 `zip.js` 中检查当前 `pack()` 实现（当前若已是 STORED 则显式保证支持 `entries` 顺序保持不变且不写入额外非标字段；若支持压缩则为条目增加可选 `store: true` 标志）。确保既有 `tests/zip-and-assets.test.cjs` 全部通过。

#### B. 零依赖 EPUB 3.0 电子书生成器（新增 `chrome-extension/src/lib/epub-builder.js`）
- 暴露全局 `window.ChatSavorEpub`，核心方法 `buildEpubBlob(markdown, pageMeta, options)`：
  1. **章节切分**：
     - 多问答/整场对话模式按 `---` 或二级标题自动切分为多章（每章独立 `OEBPS/chapter_01.xhtml`）；单条回复作为单章生成。
  2. **标准 EPUB 3.0 目录结构**：
     - `mimetype`（首项、未压缩、`application/epub+zip`）
     - `META-INF/container.xml`
     - `OEBPS/content.opf`（含 UUID `dc:identifier`、`dc:title`、`dc:creator`（平台名）、`dc:language`（`zh-CN`）、`dcterms:modified`、`manifest`、`spine`）
     - `OEBPS/nav.xhtml`（EPUB 3 导航目录）
     - `OEBPS/style.css`（简洁护眼排版、代码块、表格、`callout` 问题卡片样式）
     - `OEBPS/chapter_XX.xhtml`（严格 XHTML 1.1 / XML 序列化，调用 `sanitizeHtml` 净化，保留内联 SVG/MathML，外链图片可选通过 `assets-packager` 打包进 `OEBPS/images/`）
  3. 使用 `ChatSavorZip.pack(entries, 'application/epub+zip')` 输出 `.epub` Blob。

#### C. 离线单文件演示文稿生成器（新增 `chrome-extension/src/lib/slides-builder.js`）
- 暴露全局 `window.ChatSavorSlides`，核心方法 `buildSlidesHtml(markdown, pageMeta, options)`：
  1. **分页规则**：按水平分割线 `---` 或 `## ` 标题自动拆分为多页幻灯片；首张自动生成封面页（标题、平台、导出日期）。
  2. **自包含离线 HTML**：内联极简 CSS + JS（无外部依赖），支持：
     - 键盘 `←` / `→` / `Space` 翻页、`O` 键切换全览网格、`T` 键切换浅/深色主题、`F` 键全屏；
     - 底部页码指示与进度条；
     - 响应式缩放适配 16:9 演示比例；
     - 完整保留 KaTeX 公式样式与代码块高亮背景。

#### D. 长图卡片社交化增强（`chrome-extension/src/lib/card-image.js`）
- 保持默认调用参数与既有 1:1 视口不变量测试（`tests/card-image.test.cjs`）100% 兼容。
- 扩展 `options`：
  - `layoutPreset`：
    - `'standard'`（默认，`760px` 宽，最长单片 `3600px`）
    - `'mobile'`（手机窄屏，`480px` 宽，字号微调更紧凑）
    - `'xhs-3x4'`（小红书 3:4 竖版卡片：`600px` 宽，单片目标高度按 `800px` 智能在块级间隙分页，适合直接发多图笔记）
  - `showHeader`: `boolean`（默认 `true`，可关闭顶部来源标题栏）
  - `footerSignature`: `string`（自定义底部署名，如 `@我的ID · 由 ChatSavor 生成`）
  - `showPageNumber`: `boolean`（多片切分时在每片右下角显示 `1 / N`）

### 4.3 Phase 4 验收测试（`tests/epub-slides-card.test.cjs`）
- `buildEpubBlob` 生成的 ZIP 结构校验：首个条目名称为 `mimetype` 且内容为 `application/epub+zip`；包含 `META-INF/container.xml`、`OEBPS/content.opf`、`OEBPS/nav.xhtml` 与合法 XML 格式的章节文件；恶意 `<script>` 已被剥离。
- `buildSlidesHtml` 多页切分、封面生成、键盘导航脚本存在性与 XSS 净化测试。
- `card-image.js` 的 `mobile` 与 `xhs-3x4` 预设宽度/分片高度计算、页码渲染及既有默认行为零回归测试。

---

## 七、 Phase 5：跨对话离线知识库（本地历史中心升级）

### 5.1 目标与现状缺口
当前 `options.js` 与 `core.js` 将导出历史存在 `chrome.storage.local['history']` 中并硬限制 50 条，无法满足长期知识沉淀，也无法将不同对话、不同平台的回答拼成一篇合集。

### 5.2 详细设计

#### A. IndexedDB 历史数据库（新增 `chrome-extension/src/lib/history-db.js`）
- 暴露全局 `globalThis.ChatSavorHistoryDB`，数据库名 `chatsavor_history`（version 1），ObjectStore `records`（keyPath `id`），索引：`by_time`（`timestamp`）、`by_platform`（`platform`）、`by_starred`（`starred`）。
- **单条记录结构**：
  ```js
  {
    id: 'rec_<timestamp>_<rand>',
    title: '...',
    platform: 'ChatGPT',
    platformId: 'chatgpt',
    sourceUrl: 'https://...',
    mode: 'single',          // single | conversation | multi-qa | selection
    markdown: '...',
    charCount: 1234,
    time: '2026-12-01 21:00',
    timestamp: 1796130000000,
    starred: false,
    tags: []                 // string[]
  }
  ```
- **平滑迁移与兼容**：
  - 首次打开 DB 时自动检测 `chrome.storage.local['history']`，若存在旧记录则无损导入 IndexedDB 并标记 `historyMigratedV1: true`；
  - 当 IndexedDB 不可用（如某些受限测试环境）时自动优雅回退到 `chrome.storage.local`（上限 50 条），保证既有 `tests/options.test.cjs` 与 `tests/bugfix09.test.cjs` 100% 通过。
- **核心 API**：`addRecord`、`listRecords({ query, platform, starredOnly, tag, limit, offset })`、`updateRecord(id, patch)`、`deleteRecord(id)`、`clearAll()`、`exportAll()`、`importRecords(records, mode)`。

#### B. 历史中心增强与跨对话合集导出（`src/options/options.html` & `src/options/options.js`）
- **筛选与管理栏**：
  - 关键词全文检索 + 平台下拉筛选 + `仅看星标` 开关 + 按标签筛选 + 记录总数统计。
  - 每条记录支持：星标切换（`☆`/`★`）、编辑自定义标签、复制、下载 `.md`、删除、以及**复选框勾选**。
- **跨对话合集导出工具条**（勾选 ≥1 条时激活）：
  - 支持将来自不同平台、不同时间的多条历史记录合并为一篇文档（自动按选中顺序或时间顺序排列，附带每条的来源平台与标题分隔）。
  - 一键导出为：
    - `合并下载 .md`
    - `合并下载 .html`
    - `合并下载 .epub`（复用 `ChatSavorEpub`）
    - `打包拆分 .zip`（每条记录一个 `.md` + `00_合集索引.md`，复用 `ChatSavorZip`）

#### C. 全量配置与历史备份/恢复
- 在设置中心新增「数据备份与恢复」区块：
  - `导出全量备份 (.json)`：打包 `prefs`、`multiQaPrefs`、`customRules`、`exportProfiles` 及全部历史记录，标注 `backupVersion` 与导出时间。
  - `导入备份 (.json)`：校验 JSON 结构，支持「合并导入（保留现有并按 ID 去重）」与「覆盖导入」，导入后立即刷新界面。

### 5.3 Phase 5 验收测试（`tests/history-kb.test.cjs`）
- `history-db.js` 增删改查、平台/星标/标签/关键词组合查询、旧 `storage.local` 历史迁移与回退机制测试。
- 跨对话多条记录合并导出（`.md`、`.epub`、拆分 `.zip`）内容完整性测试。
- 全量配置与历史 JSON 备份导出、去重合并导入与非法 JSON 拦截测试。

---

## 八、 Phase 6：隐私脱敏与快捷交互

### 6.1 目标与现状缺口
用户常将含工作代码、接口密钥、手机号、内网地址的 AI 回复导出为长图或 PDF 分享，手动逐行删改极易遗漏；同时，高频用户希望通过全局快捷键或右键菜单一步触发导出。

### 6.2 详细设计

#### A. 纯本地隐私脱敏引擎（新增 `chrome-extension/src/lib/redactor.js`）
- 暴露全局 `window.ChatSavorRedactor`，零网络依赖，纯本地正则扫描。
- **内置规则集（可独立开关）**：
  1. `secrets`：常见 API Key / Token（`sk-...`、`sk-ant-...`、`ghp_...`、`gho_...`、`AKIA[0-9A-Z]{16}`、`Bearer <token>`、JWT `eyJ...`、常见 `api_key=...` / `password=...` 赋值）
  2. `email`：电子邮箱地址
  3. `phone`：中国大陆 11 位手机号（避免误伤长数字串，使用边界断言）
  4. `ip`：IPv4 地址（排除版本号如 `v2.0.6` 与明显非 IP 范围）
  5. `idCard`：18 位身份证号
  6. `customWords`：用户在设置中心配置的自定义敏感词列表（每行一个，字面量转义匹配，支持中英文）
- **脱敏模式**：
  - `'placeholder'`（默认）：替换为 `[REDACTED_KEY]`、`[REDACTED_EMAIL]`、`[REDACTED_PHONE]`、`[REDACTED_IP]`、`[REDACTED_CUSTOM]`
  - `'mask'`：保留前后少量字符并星号打码（如 `138****1234`、`ab***@example.com`）
- **核心 API**：
  - `redact(markdown, options)` → 返回 `{ text, count, summary: { secrets, email, phone, ip, idCard, custom } }`
  - 不破坏 Markdown 语法结构（链接结构与代码块围栏保持完整，仅替换敏感内容）。
- **预览工作台集成（`core.js`）**：
  - 顶栏或工具条新增非破坏性拨杆 `隐私脱敏`（开启后显示命中计数徽章，如 `已脱敏 3 处`）。
  - 开启时，预览渲染、Markdown 复制、富文本复制、长图、PDF、Word、LaTeX、HTML、ZIP、EPUB、Slides **全部自动使用脱敏后文本**；关闭开关立刻恢复原始未脱敏内容（保留用户编辑）。

#### B. 全局快捷键与右键菜单（`manifest.json` + `background.js`）
- **`manifest.json` 改动**：
  - `permissions` 增加 `"contextMenus"`。
  - 新增 `commands` 配置：
    ```json
    "commands": {
      "convert-latest": {
        "suggested_key": { "default": "Alt+Shift+S" },
        "description": "转换当前对话的最新一条 AI 回复"
      },
      "open-multi-qa": {
        "suggested_key": { "default": "Alt+Shift+M" },
        "description": "打开多问答选择与导出工作台"
      }
    }
    ```
- **`background.js` 改动**：
  - `chrome.commands.onCommand`：收到 `convert-latest` 或 `open-multi-qa` 时，定位当前活动标签页，通过 `connection.connect(tabId, { command })` 自动确保脚本就绪并下发 `LATEST` 或 `OPEN_MULTI_QA`。
  - `chrome.runtime.onInstalled`：创建右键菜单项 `chatsavor-convert-selection`（`contexts: ['selection']`，标题：`使用 ChatSavor 转换选中内容`）。
  - `chrome.contextMenus.onClicked`：向当前标签页连接并下发 `SELECTION` 命令（若未注入则先动态注入内容脚本，支持任意网页划词转换）。

### 6.3 Phase 6 验收测试（`tests/redactor-and-shortcuts.test.cjs`）
- `redactor.js` 对 API Key / JWT / 手机号 / 邮箱 / IPv4 / 身份证 / 自定义敏感词的命中与脱敏测试；验证版本号 `v2.0.6`、普通日期数字不会被误伤。
- 预览工作台开启/关闭「隐私脱敏」开关的往返可逆性测试，以及脱敏后导出链路一致性测试。
- `background.js` 对 `commands.onCommand`（`convert-latest` / `open-multi-qa`）与 `contextMenus.onClicked` 的分发与错误处理测试。

---

## 九、 Phase 7：文档同步与全量回归验收

完成 Phase 1–6 后，统一执行以下收尾与校验：

1. **同步更新 [README.md](file:///d:/coding/github_self/ChatSavor/README.md) 与 [USER_USE.md](file:///d:/coding/github_self/ChatSavor/USER_USE.md)**：
   - 补全 Multi-QA 及上述 6 大新能力的说明、目录树、模块列表与使用指南；
   - 修正既有偏差：提取方式数量、弹窗按钮实际文案（`转换选中内容` / `重连并显示按钮` / `复制诊断`）、平台数量准确表述（13 个专用适配器 + Poe 内置通用规则 + 可视化自定义站点拾取器）；
   - 更新测试基线为实际通过总数；
   - 校验 `README.md` 中 `<!-- USER_USE_EMBED_START -->` 到 `<!-- USER_USE_EMBED_END -->` 区块与 `USER_USE.md` 全文逐字一致。
2. **版本与全量测试门禁**：
   ```bash
   npm --prefix chrome-extension run check:version
   npm --prefix chrome-extension test
   ```
   要求：版本一致性校验通过，全部测试 **100% 通过（0 fail, 0 skipped）**。
