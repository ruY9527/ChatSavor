# ChatSavor 多问答（Multi-QA）选择与导出扩展方案

> **文档定位**：本规范为 ChatSavor 浏览器扩展新增**「多问答选择与导出（Multi-QA）」**子系统的可行性论证、隔离架构设计、产品交互规范与 Codex 编码施工蓝图。
>
> **核心架构原则**：**物理文件拆分 + 独立命名空间 + 独立偏好存储 + 极薄胶水接入**。多问答代码与单问答代码彻底解耦，**绝不影响单问答的任何逻辑、样式、交互、偏好与既有 248 项自动化测试**。

---

## 一、 可行性评估结论

**结论：完全可行，且当前代码库已具备 80% 的底层能力，改造成本低、回归风险极可控。**

| 能力维度 | 现有底座支撑情况 | 多问答扩展所需工作 |
| --- | --- | --- |
| **多平台问答识别** | 所有 13 个平台适配器（`platform-base.js` + `chatgpt.js`）均已实现 `getTurns()`、`getResponses()`、`findQuestionElement()`、`extractQuestion()`、`extractMarkdown()`（含 `thinking`） | **零改动**。新增纯数据层 `multi-qa-model.js` 直接消费 `adapter` 公共接口，归并为 `QAItem[]` |
| **多问答渲染** | `markdown.js` 的 `enhanceQuestionCallouts()` 已遍历文档中**所有** `> [!question] ...` 引用块，并自动保留 `[!question]` 后的自定义标题（如 `提问 1`、`提问 2`） | **零改动**。多问答组装器输出标准 `> [!question] 提问 1` 即可自动渲染多张卡片 |
| **全格式导出链路** | `docx-builder.js`、`latex-builder.js`、`card-image.js`、`print.html`、`core.js`（HTML/MD/ZIP/Obsidian/本地库）均已原生支持多个 `.cs-question-block` / `[!question]` | **零改动**。复用 `core.showPreviewModal(md, { mode: 'multi-qa', ... })` 即可一键获得全部 12 项导出能力 |
| **脚本注入与热重载** | `connection.js` 动态注入直接读取 `manifest.json` 的 `content_scripts[0].js` | 仅需在 `manifest.json` 注册新脚本文件，声明式注入与重连注入自动生效 |

---

## 二、 工程红线与单/多问答强隔离契约（Codex 执行前必读）

仓库当前共有 **248 项自动化测试**（运行命令：`npm --prefix chrome-extension test`）。实施时必须严格遵守以下隔离边界：

### 2.1 零修改红线区（禁止改动）
以下单问答与基础模块**严禁修改**，确保单问答 0 回归：
- `src/content/platform-base.js` 与 `src/content/platforms/*.js`（13 个平台适配器）
- `src/content/markdown.js`、`src/content/metadata.js`、`src/content/dom.js`、`src/content/assets-packager.js`
- `src/lib/*`（`katex.js`、`docx-builder.js`、`latex-builder.js`、`card-image.js`、`pdf.js`、`zip.js` 等）
- `src/options/options.html`、`src/options/options.js`（单问答全局偏好不动）
- `src/content/bridge.js` 中既有的 `EXPORT_ALL`、`TOGGLE_SELECT_MODE`、`LATEST`、`SELECTION` 逻辑（保留向后兼容，不删不改）
- `src/content/core.js` 中所有单问答相关逻辑（胶囊按钮 `createSaveButton`、`createQuickCopyHandler`、`includeQuestion` 开关逻辑、12 个导出按钮的精确 `textContent`）

### 2.2 架构分层与文件边界

```text
chrome-extension/
├── src/content/
│   ├── multi-qa-model.js          [新增] 多问答数据归并、懒提取、Markdown 组装、拆分导出 ZIP 生成
│   ├── multi-qa-picker.js         [新增] 独立 Shadow DOM 多问答选择器工作台（筛选/排序/定位/配置）
│   ├── bridge.js                  [极小改动 ≤10行] 新增 OPEN_MULTI_QA 命令与 dispose 清理
│   └── core.js                    [极小改动 ≤20行] showPreviewModal 支持 mode === 'multi-qa' 与 onBackToPicker
├── src/popup/
│   ├── popup.html                 [极小改动 ≤5行] 新增 #multi-qa-select 入口按钮
│   └── controller.js              [极小改动 ≤6行] 绑定 #multi-qa-select 触发 OPEN_MULTI_QA
├── manifest.json                  [极小改动 +2行] 注册 multi-qa-model.js 与 multi-qa-picker.js
└── tests/
    └── multi-qa.test.cjs          [新增] 多问答全链路单元测试与隔离回归测试
```

### 2.3 偏好存储隔离
- 单问答偏好继续使用 `chrome.storage.local` 的 `prefs`（`includeQuestion`、`questionStyle` 等），**绝不混用**。
- 多问答偏好使用完全独立的存储键 **`multiQaPrefs`**（`localStorage` 回退键为 `chatsavor_multiqa_prefs`），互不覆盖：
  ```js
  var MULTI_QA_DEFAULTS = {
    includeQuestions: true,   // 是否包含提问（多问答场景默认开启）
    qaStyle: 'callout',       // 'callout' | 'heading' | 'quote' | 'dialogue'
    numbering: true,          // 是否自动编号（提问 1 / Q1）
    includeToc: false,        // 是否在顶部生成问答目录
    cotMode: 'omit',          // 'omit' | 'details' | 'callout'
    includeCitations: true    // 是否汇总跨轮次引用脚注
  };
  ```

---

## 三、 产品交互与工作流设计

### 3.1 核心流程

```mermaid
flowchart LR
    A["Popup 点击「多问答选择导出」"] --> B["bridge.js 收到 OPEN_MULTI_QA"]
    B --> C["multi-qa-model.collectQAItems(adapter)<br/>轻量扫描归并 QAItem[]"]
    C --> D["multi-qa-picker.open(items)<br/>Shadow DOM 选择器工作台"]
    D -->|"勾选 / 搜索 / 排序 / 定位 / 排版配置"| D
    D -->|"点击「预览并导出」"| E["按需提取已选条目 Markdown + Thinking + Citations"]
    E --> F["composeMultiQAMarkdown(selected, opts)"]
    F --> G["core.showPreviewModal(md, { mode: 'multi-qa', onBackToPicker })"]
    G -->|"点击「← 重选问答」"| D
    G --> H["复用全套 12 项导出能力<br/>(MD/富文本/Obsidian/本地库/长图/PDF/Word/LaTeX/HTML/ZIP)"]
    D -->|"点击「拆分导出 ZIP」"| I["multi-qa-model.buildSplitZip(selected, opts)<br/>每组问答独立 .md + 索引目录"]
```

### 3.2 Popup 入口设计
- 在 `src/popup/popup.html` 的 `.action-grid` 中新增按钮（不删改现有 4 个按钮的 ID 与文案）：
  - ID：`multi-qa-select`
  - 文案：`多问答选择导出`
- 在 `src/popup/controller.js` 中点击后执行 `command('OPEN_MULTI_QA')` 并 `window.close()`（与 `#multi-select` 行为一致）。

### 3.3 多问答选择器工作台（`multi-qa-picker.js`）
采用独立 Shadow DOM 宿主元素 `.ai-saver-multiqa-host`（关闭时彻底移除，避免污染任何 DOM 提取），视觉风格与 `core.js` 的预览弹窗保持一致（支持浅色/深色自动跟随 `core.getPrefs().theme`）：

1. **顶部栏（Header）**：
   - 标题：`多问答选择与导出`
   - 统计胶囊：`已选 X / 共 Y 组问答`
   - 关闭按钮 `✕`（支持 `Esc` 关闭）

2. **工具栏（Toolbar）**：
   - **关键词搜索框**：实时按提问文本或回答摘要过滤列表（大小写不敏感）。
   - **快捷选择按钮组**：
     - `全选`（作用于当前可见列表，支持搜索后批量勾选）
     - `清空`（清空当前可见列表勾选）
     - `反选`
     - `最近 3 组`（快捷勾选最后 3 组问答，高频场景）
     - `恢复原序`（当用户调整过顺序时，一键按文档原序还原）

3. **问答清单区（List Body）**：
   每组问答渲染为一张紧凑卡片 `.mqa-item`：
   - 左侧：自定义复选框 + 序号徽章（`Q1`、`Q2`...，随当前顺序或原序清晰标示）
   - 中间：
     - **提问标题行**：显示提问首行摘要（最多 80 字）；若无前置提问（如 AI 开场白），显示斜体灰字 `（无前置提问）`
     - **回答摘要行**：显示回答前 110 字纯文本预览
     - **元信息标签**：约字数（如 `1.2k 字`）、若有思考过程显示 `含思考` 标签
   - 右侧操作按钮：
     - `↑` / `↓`：调整该组问答在导出文档中的顺序（仅修改内存列表顺序，不修改宿主页面 DOM）
     - `定位`：短暂隐藏/半透明或直接平滑滚动宿主页面到 `replyEl.scrollIntoView({ behavior: 'smooth', block: 'center' })` 并短暂高亮轮廓（1.2s 后自动清除），方便核对原文

4. **底部排版配置与导出栏（Footer）**：
   - **配置行（自动持久化到 `multiQaPrefs`）**：
     - 开关：`包含提问`（默认开）
     - 下拉：`样式`（`问题卡片` / `章节标题` / `极简引用` / `经典对话`）
     - 开关：`题号`（默认开）
     - 开关：`顶部目录`（默认关）
     - 下拉：`思考过程`（`隐藏思考` / `折叠思考` / `Obsidian Callout`）
   - **动作行**：
     - 次按钮：`拆分导出 ZIP`（已选 ≥ 1 组时可用，每组导出为单独 `.md` 文件打包下载）
     - 主按钮：`预览并导出 (已选 N 组)`（已选 0 组时 disabled；点击后隐藏 picker 并打开 `core.showPreviewModal`，保留 picker 状态以支持「← 重选问答」）

---

## 四、 核心模块详细设计

### Task M-01：`src/content/multi-qa-model.js`（数据模型、懒提取与排版组装）

暴露全局命名空间 `window.ChatSavorMultiQAModel`，纯 IIFE + `'use strict'`，零构建依赖。

#### 1. 问答对归并算法 `collectQAItems(adapter)`
输入：`adapter`（需具备 `getTurns` 或 `getResponses`）。
输出：`QAItem[]`：
```js
{
  id: 'qa-1',                  // 稳定会话内唯一 ID
  originalIndex: 0,            // 文档原序索引（从 0 开始）
  questionEl: Element | null,  // 配对的用户提问 DOM 元素
  replyEl: Element,            // AI 回复 DOM 元素
  questionPreview: string,     // 轻量纯文本摘要（≤ 120 字，不跑 Turndown）
  answerPreview: string,       // 轻量纯文本摘要（≤ 160 字，不跑 Turndown）
  charCount: number,           // 回答纯文本字符数估算
  hasQuestion: boolean,        // 是否存在配对提问
  selected: true,              // 默认全选（方便用户反选剔除不需要的）
  // 以下为懒提取缓存（打开选择器时为 null，点击预览/导出时按需填充）
  _extracted: null             // { questionMd, answerMd, thinking, citations }
}
```

**归并规则（确保覆盖所有平台边界）**：
1. 优先调用 `adapter.getTurns()` 获取文档序 `turns` 列表；若 `turns` 为空或无 `getTurns`，回退至 `adapter.getResponses().map(el => ({ role: 'assistant', element: el }))`。
2. 遍历 `turns`，维护 `currentUserEl = null`：
   - 遇到 `turn.role === 'user'`：更新 `currentUserEl = turn.element`。
   - 遇到 `turn.role === 'assistant'`：
     - 过滤空白节点（纯文本长度 === 0 跳过）。
     - 若 `currentUserEl` 存在，配对 `questionEl = currentUserEl`；否则若 `adapter.findQuestionElement` 存在，尝试兜底查找一次。
     - 创建 `QAItem` 推入结果集。
     - **注意**：如果同一问题后紧跟多个 assistant 块（如重试或分段输出），保持 `currentUserEl` 仍有效，这样每个 assistant 都能独立勾选且不会丢失问题上下文。
3. **性能优化（懒提取）**：
   - `collectQAItems` 阶段仅使用 `dom.text(el)`（或 `el.textContent`）做轻量截断摘要，**严禁调用 `extractMarkdown` / Turndown**，保证 50+ 轮长对话在 < 30ms 内打开选择器。

#### 2. 按需完整提取 `extractQAItem(adapter, item)`
- 若 `item._extracted` 已缓存，直接返回缓存。
- 提取提问：
  - 若 `item.questionEl` 存在：优先调用 `adapter.extractQuestion(item.questionEl)`；若适配器无该方法，调用 `window.ChatSavorCore.extractMarkdown(item.questionEl)` 兜底。
- 提取回答与思考过程：
  - 调用 `adapter.extractMarkdown(item.replyEl)` 得到 `{ markdown, thinking }`。
- 提取引用：
  - 若 `window.ChatSavorMarkdown && typeof window.ChatSavorMarkdown.collectCitations === 'function'`，调用 `collectCitations(item.replyEl)`。
- 缓存到 `item._extracted` 并返回。

#### 3. 多问答 Markdown 组装器 `composeMultiQAMarkdown(extractedItems, options)`
纯函数（极易做单元测试），输入提取后的数组 `[{ question, answer, thinking, citations }]` 与 `options`（`includeQuestions`, `qaStyle`, `numbering`, `includeToc`, `cotMode`, `includeCitations`）：

1. **跳过空项**：若某项 `answer.trim()` 和 `question.trim()` 均为空则跳过。
2. **跨轮次引用脚注汇总**（当 `options.includeCitations !== false`）：
   - 按选中顺序遍历所有项的 `citations`，按 `url` 全局去重分配连续编号 `[^1]`, `[^2]`, ...；
   - 在每条回答正文中将 `](url)` 替换为 `](url) [^n]`（仅替换首次或未标注处，避免重复标注）；
   - 文档末尾通过 `ChatSavorMarkdown.footnotes(allCitations)` 统一追加脚注区。
3. **单组问答排版模板**（第 `k` 组，序号从 `1` 开始；若 `options.numbering` 为 `false`，则省略数字序号）：
   - 思考过程组装：先用 `ChatSavorMarkdown.applyThinkingMode(answer, thinking, options.cotMode)` 生成 `answerBody`。
   - **当 `options.includeQuestions === false` 或该项无提问时**：
     - 若 `options.numbering` 为 `true` 且总组数 > 1：前置 `## 回答 {k}\n\n` + `answerBody`；
     - 否则直接输出 `answerBody`。
   - **当 `options.includeQuestions === true` 且存在提问时**，按 `options.qaStyle` 输出：
     - **`callout`（默认推荐）**：
       ```markdown
       > [!question] 提问 1
       > {toBlockquoteLines(question)}

       {answerBody}
       ```
       > 注：与单问答保持完全一致的 `[!question]` 语法，无需额外 `---` 紧跟卡片内，轮次之间统一用 `\n\n---\n\n` 分隔，视觉层次更清爽；且 `markdown.js`、`docx-builder.js`、`latex-builder.js`、`card-image.js`、`print.html` 全部原生识别！
     - **`heading`（章节标题式）**：
       ```markdown
       ## Q1：{提问单行摘要 ≤ 48字}

       ### 提问

       {question}

       ### 回答

       {answerBody}
       ```
     - **`quote`（极简引用式）**：
       ```markdown
       > **提问 1**：{单行或多行 quoted 提问}

       {answerBody}
       ```
     - **`dialogue`（经典对话式）**：
       ```markdown
       ## 👤 提问 1

       {question}

       ## 🤖 回答 1

       {answerBody}
       ```
4. **轮次分隔**：各组之间以 `\n\n---\n\n` 连接。
5. **顶部目录（当 `options.includeToc === true` 且选中组数 ≥ 2）**：
   - 在文档最顶部插入：
     ```markdown
     ## 目录

     1. {问题 1 摘要（或「回答 1」）}
     2. {问题 2 摘要（或「回答 2」）}

     ---

     ```

#### 4. 独立拆分打包 `buildSplitZip(extractedItems, options, pageMeta)`
- 复用 `window.ChatSavorZip.pack(...)`（零新增依赖）：
  - 将每组选中的问答分别调用 `composeMultiQAMarkdown([item], Object.assign({}, options, { includeToc: false, numbering: false }))` 生成独立 Markdown；
  - 若 `core.getPrefs().frontmatter` 为 `true` 且 `window.ChatSavorMeta` 可用，自动为每份 `.md` 附加 YAML Frontmatter；
  - 文件名规范：`01_{清理后的问题摘要}.md`、`02_{清理后的问题摘要}.md`（非法文件名字符替换为 `_`，长度截断 ≤ 40 字符，避免重名）；
  - 额外生成 `00_目录索引.md`（包含来源平台、时间与所有已选问答的相对链接清单）；
  - 打包为 `{baseFilename}_multi-qa_{N}items.zip` 并触发下载。

#### 5. 独立偏好读写（`loadPrefs` / `savePrefs`）
- 读写 `chrome.storage.local` 的 `multiQaPrefs` 键（JSON 序列化），无 `chrome.storage` 时回退到 `localStorage['chatsavor_multiqa_prefs']`。

---

### Task M-02：`src/content/multi-qa-picker.js`（独立 Shadow DOM 选择器）

暴露全局命名空间 `window.ChatSavorMultiQAPicker`：
- `open(adapter, preservedState)`：打开选择器工作台；若传入 `preservedState`（从预览弹窗点击「← 重选问答」回来时），恢复先前的条目顺序、勾选状态与搜索/排版配置。
- `close()`：关闭并彻底移除 `.ai-saver-multiqa-host`、解绑 `Escape` 键盘事件、清除任何页面高亮样式。
- `isOpen()`：返回布尔值。

**关键实现细节**：
1. **DOM 污染零风险**：
   - 选择器宿主元素 `.ai-saver-multiqa-host` 挂载于 `document.body || document.documentElement`；
   - 点击「预览并导出」或「拆分导出 ZIP」时，**先保存内存状态并关闭移除 `.ai-saver-multiqa-host`，再执行 `extractQAItem`**，确保提取过程与宿主页面完全干净。
2. **定位高亮零残留**：
   - 点击条目的「定位」按钮时，给目标 `replyEl` 临时添加 inline `outline`（记录原始 `outline` / `outlineOffset`），`scrollIntoView({ behavior: 'smooth', block: 'center' })`，1200ms 后自动还原；若期间调用 `close()` 也立即还原。
3. **重选状态保持**：
   - 点击「预览并导出」时，把当前 `{ items, prefs }` 保存在闭包中，构造 `onBackToPicker` 回调传给 `core.showPreviewModal`：
     ```js
     window.ChatSavorCore.showPreviewModal(markdown, {
       mode: 'multi-qa',
       turnsCount: selectedItems.length,
       onBackToPicker: function () {
         open(adapter, { items: currentItems, prefs: currentPrefs });
       }
     });
     ```

---

### Task M-03：极薄接入层（严格最小化修改）

#### 1. `chrome-extension/manifest.json`
在 `content_scripts[0].js` 中，紧跟 `"src/content/core.js"` 之后加入两行：
```json
        "src/content/core.js",
        "src/content/multi-qa-model.js",
        "src/content/multi-qa-picker.js",
        "src/content/platform-base.js",
```

#### 2. `chrome-extension/src/content/bridge.js`
- 在 `handle(command)` 中新增分支（约 6 行）：
  ```js
  if (command === 'OPEN_MULTI_QA') {
    if (!adapter) throw new Error('当前页面暂未识别到可选择的问答。');
    if (!window.ChatSavorMultiQAPicker) throw new Error('多问答模块尚未加载，请在扩展弹窗中点击“重连并显示按钮”。');
    var opened = window.ChatSavorMultiQAPicker.open(adapter);
    return { ok: true, multiQaOpen: true, count: opened.count, status: status() };
  }
  ```
- 在 `dispose()` 中新增 1 行清理：
  ```js
  if (window.ChatSavorMultiQAPicker && typeof window.ChatSavorMultiQAPicker.close === 'function') {
    window.ChatSavorMultiQAPicker.close();
  }
  ```
- **原有 `EXPORT_ALL`、`TOGGLE_SELECT_MODE`、`LATEST`、`SELECTION` 一行不改。**

#### 3. `chrome-extension/src/content/core.js`
在 `renderPreviewModal(markdown, options)` 中仅做 3 处极小增量（总计 ≤ 15 行，仅当 `options.mode === 'multi-qa'` 时生效）：
1. 排除单问答提问开关（第 284 行）：
   ```js
   var canToggleQuestion = !!question && options.mode !== 'conversation' && options.mode !== 'selection' && options.mode !== 'multi-qa';
   ```
2. 弹窗标题兼容 `'multi-qa'`（第 444 行）：
   ```js
   title.textContent = options.mode === 'multi-qa' ? '多问答预览与导出' : options.mode === 'conversation' ? '整场对话预览与导出' : options.mode === 'selection' ? '多选回复预览与导出' : 'AI 回复预览';
   ```
3. 仅当传入 `typeof options.onBackToPicker === 'function'` 时，在 `headerRight` 最前面插入一个返回重选按钮 `.back-picker-btn`（文案 `← 重选问答`），点击后先 `closeModal()` 再调用 `options.onBackToPicker()`。
   - **单问答调用时不会传 `onBackToPicker`，因此单问答弹窗 DOM 100% 保持原样！**

#### 4. `chrome-extension/src/popup/popup.html` & `src/popup/controller.js`
- `popup.html`：在 `.action-grid` 中新增 `<button id="multi-qa-select">多问答选择导出</button>`（不改变任何现有按钮的 ID 和顺序）。
- `controller.js`：绑定点击事件，调用 `command('OPEN_MULTI_QA')` 并在成功后 `window.close()`。

---

## 五、 自动化测试与验收标准

新增测试文件 `chrome-extension/tests/multi-qa.test.cjs`，必须完整覆盖以下场景：

1. **归并与边界测试（`multi-qa-model.js`）**：
   - 标准 3 轮问答（U1-A1, U2-A2, U3-A3）准确配对为 3 条 `QAItem`，顺序与原序一致；
   - 无前置提问的开场白（A0, U1-A1）：A0 标记 `hasQuestion: false`，U1-A1 正常配对；
   - 同问题连续两条回复（U1-A1a-A1b）：两条回答均不丢失，均可独立勾选并保留 U1 提问；
   - 空白回复节点自动跳过；
   - **懒提取验证**：调用 `collectQAItems(adapter)` 时，`adapter.extractMarkdown` 调用次数必须严格为 `0`。
2. **多问答 Markdown 组装测试**：
   - 4 种样式（`callout` / `heading` / `quote` / `dialogue`）输出格式精确匹配规范；
   - `numbering: true / false` 切换正确；
   - `includeQuestions: false` 时仅输出回答，不带提问块；
   - `includeToc: true` 时在顶部生成编号目录；
   - `cotMode: 'details' / 'callout' / 'omit'` 对多条问答的思考过程统一生效；
   - 跨轮次引用链接全局去重编号并追加脚注；
   - **渲染链路集成验证**：`callout` 模式输出的多问答 Markdown 经过 `ChatSavorMarkdown.render()` 后，生成对应数量的 `.cs-question-block` 卡片，且每张卡片的 `.cs-question-label` 正确显示 `提问 1`、`提问 2`。
3. **拆分导出 ZIP 测试**：
   - 选中 2 组问答调用 `buildSplitZip`，解压后验证包含 `00_目录索引.md` 及 2 个独立 `.md` 文件，内容与编号正确。
4. **选择器 UI 与桥接测试（`multi-qa-picker.js` + `bridge.js`）**：
   - `ChatSavorBridge.handle('OPEN_MULTI_QA')` 弹出 `.ai-saver-multiqa-host` 并列出所有问答项；
   - 全选、清空、反选、最近 3 组、关键词搜索过滤、上移/下移排序、恢复原序均按预期工作；
   - 点击「预览并导出」后关闭选择器，打开 `core.showPreviewModal`（标题为 `多问答预览与导出`，不显示单问答「包含提问」开关，且渲染 `← 重选问答` 按钮）；
   - 点击 `← 重选问答` 后重新打开选择器，**先前的勾选与排序状态完整保留**；
   - `Esc` 关闭与 `bridge.dispose()` 均彻底清理 `.ai-saver-multiqa-host`。
5. **隔离性回归测试（硬性验收）**：
   - 修改多问答偏好 `multiQaPrefs` **绝不**影响单问答的 `prefs.includeQuestion` / `prefs.questionStyle`；
   - 单问答 `showPreviewModal(answer, { question: 'Q' })` 不渲染 `← 重选问答` 按钮，行为与改造前 100% 一致；
   - 运行全量测试 `npm --prefix chrome-extension test`：**原有 248 项测试 + 新增多问答测试 100% 全部通过，0 失败、0 跳过**。
