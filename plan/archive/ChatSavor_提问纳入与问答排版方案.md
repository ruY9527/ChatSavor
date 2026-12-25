# ChatSavor 单条回复「包含用户提问」功能与问答排版方案

> **文档定位**：本规范为 ChatSavor 浏览器扩展新增**「包含用户提问（Include Question）」**能力的完整产品设计、技术架构与编码执行方案。
>
> **核心价值**：目前「导出整场对话」与「多选导出」已包含用户与 AI 轮次，但最高频的**单条回复导出**（每条 AI 回复末尾的 `导出 / 预览` / `复制 MD` 胶囊，以及 Popup 的 `转换最新回复`）仅提取 AI 回复本身。当用户将回答沉淀到 Obsidian / Notion、生成分享长图卡片、导出 PDF / Word / LaTeX 或在本地历史中回溯时，缺少“当时问了什么”往往导致上下文割裂。本方案通过一个**可随时勾选的选项**，将对应的用户提问以精致、统一且兼容多格式的问答布局纳入预览与全部导出链路。

---

## 零、 工程红线与 207 项现有单测零回归契约（执行前必读）

仓库当前共有 **207 项自动化测试**（执行命令：`npm --prefix chrome-extension test`）。实施本方案时必须严格遵守以下红线：

1. **零构建（Zero-Build）MV3 纯净架构**：
   - 所有脚本保持原生 JS IIFE + `'use strict'`，不引入外部 CSS / 字体 / 构建打包工具。
   - 严禁修改或重新生成 `src/lib/katex.js`。
2. **默认关闭以保障 100% 向后兼容**：
   - 新增偏好项 `includeQuestion` 默认值**必须为 `false`**，`questionStyle` 默认值为 `'callout'`。
   - 当 `showPreviewModal(markdown, options)` 未传入 `options.question`（或为空字符串）时，弹窗不渲染「包含提问」开关，DOM 结构与行为与改造前 100% 一致。
3. **既有 DOM / 文案 / ID 契约不可破坏**：
   - 严禁修改任何现有按钮的精确 `textContent`（`'复制 Markdown'`、`'复制富文本'`、`'发送到 Obsidian'`、`'保存到本地库'`、`'复制长图'`、`'下载长图'`、`'复制 LaTeX'`、`'.md'`、`'.pdf'`、`'.docx'`、`'.tex'`、`'.html'`、`'.zip (离线含图)'`）。
   - 严禁删改 `options.html`、`popup.html`、`print.html` 中任何现有元素 ID、`.print-frame` 骨架及 `@media print` 核心规则。
4. **安全清洗零妥协（XSS 防护）**：
   - `markdown.js` 的 `sanitizeHtml` 属性白名单不得放宽；提问卡片的语义化 HTML 仅使用标准 `div` / `span` 与 `class` 属性（已在白名单中），绝不注入内联事件或不受信任的 `style`。

---

## 一、 产品交互与配置流转设计

### 1.1 适用范围与边界

| 入口场景 | 是否接入「包含提问」 | 说明 |
| --- | :---: | --- |
| 网页内嵌胶囊 `导出 / 预览` | **支持** | 自动配对当前 AI 回复对应的用户提问，传入预览弹窗；可在弹窗内一键实时开关 |
| 网页内嵌胶囊 `复制 MD` | **支持** | 读取当前 `prefs.includeQuestion` 与 `prefs.questionStyle`，开启时自动附带用户提问再复制 |
| Popup `转换最新回复` (`LATEST`) | **支持** | 为最新一条 AI 回复配对用户提问并传入预览弹窗 |
| Popup `导出整场对话` (`EXPORT_ALL`) | 不叠加 | 本身已按完整轮次输出 `User / Assistant`，弹窗不展示单条提问开关 |
| Popup `多选回复导出` (`TOGGLE_SELECT_MODE`) | 不叠加 | 用户已自主勾选所需轮次，弹窗不展示单条提问开关 |
| Popup `转换选中内容` (`SELECTION`) | 不叠加 | 任意划词片段无明确单轮配对关系，不展示开关 |

### 1.2 配置项定义（Single Source of Truth）

在 `chrome.storage.local` 的 `prefs` 对象中新增 2 个字段（同步扩展 `core.js` 的 `PREFS_DEFAULTS` 与 `cachedPrefs`，以及 `options.js` 的读写逻辑）：

| 字段名 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `includeQuestion` | `boolean` | `false` | 单条回复预览与导出时，是否默认包含对应的用户提问 |
| `questionStyle` | `'callout' \| 'heading' \| 'quote'` | `'callout'` | 提问块在 Markdown 与导出文档中的排版样式 |

- **跨上下文实时同步**：通过既有的 `chrome.storage.local` + `chrome.storage.onChanged` 机制同步（`localStorage` 仅做同源回退与兼容镜像，键名 `chatsavor_includeQuestion`、`chatsavor_questionStyle`）。

### 1.3 三大交互触点

1. **预览与导出工作台弹窗（`core.js` `.tabs-controls`）**：
   - 当且仅当**非 `conversation` / `selection` 模式**且 `options.question` 非空时，在 `.tabs-controls` 中渲染一个与 `.frontmatter-toggle` 视觉完全一致的开关组件 `.question-toggle`：
     - 控件结构：`<label class="question-toggle"><input type="checkbox"><span class="switch-slider" aria-hidden="true"></span><span>包含提问</span></label>`
     - 位置建议：放在 `CoT` 下拉框之后、`Frontmatter` 开关之前（从左到右：`[CoT 策略]` · `[包含提问]` · `[Frontmatter]`）。
   - **实时反馈**：勾选/取消勾选后立即持久化 `prefs.includeQuestion`，并同步刷新：
     - 预览区（`.preview`）
     - Markdown 编辑区（`.raw-md-editor` 的 `.value` 与 `.textContent`）
     - 顶部字数统计（`.doc-stats`）
     - 公式标签页与公式列表（`rebuildFormulas(markdown)`，因为提问本身也可能包含 LaTeX 公式！）
2. **全局设置页（`options.html` / `options.js`）**：
   - 在「Markdown、思维链与本地知识库」分组内，紧随「默认 CoT 思考过程策略」之后新增两行：
     - **默认包含用户提问**（Switch 开关 `#includeQuestion`）：说明“单条回复预览、快捷复制与导出时，自动附带对应的用户提问”。
     - **提问排版样式**（Select 下拉 `#questionStyle`）：
       - `callout` — 问题卡片（Obsidian Callout，推荐）
       - `heading` — 章节标题（## 提问 / ## 回答）
       - `quote` — 极简引用（> **提问**：...）
3. **网页内嵌快捷 `复制 MD` 按钮**：
   - 点击时读取 `includeQuestionEnabled()` 与 `savedQuestionStyle()`，若开启且存在配对提问，则先通过 `applyQuestionMode(...)` 拼接提问，再按 `frontmatterEnabled()` 叠加 Frontmatter，最后写入剪贴板并记录本地历史。

---

## 二、 分模块详细实施规范（Task Q-01 ～ Task Q-06）

---

### Task Q-01：多平台用户提问精准配对与噪音清洗提取

**涉及文件**：
- [platform-base.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platform-base.js)
- [chatgpt.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platforms/chatgpt.js)
- [doubao.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platforms/doubao.js)
- [bridge.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/bridge.js)

#### 1. 先修复 `getTurns()` 的用户节点嵌套重复隐患
目前 `platform-base.js` 与 `chatgpt.js` 的 `getTurns()` 仅用 `Set` 对元素引用去重，未对 `userSelector` 命中的嵌套节点做 `removeNested` 过滤（例如 Gemini 的 `user-query, .query-content` 或 ChatGPT 的 `[data-turn="user"]` 与内部 `[data-message-author-role="user"]` 会同时命中，导致同一条提问出现两次）。

**改进方案**：
- 在 `platform-base.js` 的 `getTurns()` 中：
  1. 对 `queryAll(dom, userSelector)` 命中的元素过滤掉不可见节点、命中 `excludedSelector` 的节点，以及**包含任意 assistant 回复节点**的过宽容器；
  2. 对用户节点列表调用 `removeNested(deduplicate(userEls))`；
  3. 再与 `getResponses()` 合并并按 `dom.compare` 文档序排序。
- 在 `chatgpt.js` 的 `getTurns()` 中做同等嵌套去重（保留外层或唯一有效用户消息容器，排除 `EXCLUDED_SELECTOR` 与包含 assistant 的容器）。

#### 2. 新增 `findQuestionForReply(replyEl)` 与 `extractQuestion(userEl)`
在 `platform-base.js`（以及独立适配器 `chatgpt.js`）上实现并暴露：

1. **配对算法 `findQuestionElement(replyEl)`**：
   - 支持平台配置可选覆写 `config.findQuestion(replyEl, ctx)`。
   - 默认逻辑：
     1. 获取文档序排序后的 `turns = getTurns()`；
     2. 在 `turns` 中定位 `replyEl` 的索引 `idx`（优先精确相等 `t.element === replyEl`，其次包含关系 `dom.contains(t.element, replyEl) || dom.contains(replyEl, t.element)`）；
     3. 若找到 `idx`：从 `idx - 1` 向前遍历，返回遇到的**第一个 `role === 'user'`** 的 `element`（自然兼容连续/拆分/重新生成的 assistant 回复块；若之前没有任何 user 轮次，如开场欢迎语，则返回 `null`）；
     4. 兜底分支（若 `replyEl` 因 DOM 动态替换未命中 `turns`）：在所有 `role === 'user'` 的 turn 中，取最后一个满足 `dom.compare(userTurn.element, replyEl) < 0` 的节点。

2. **提问内容提取 `extractQuestion(userEl)`**：
   - 支持平台配置可选覆写 `config.extractQuestion(userEl, ctx)`。
   - 默认逻辑：
     1. 若 `!userEl`，返回 `''`；
     2. 克隆节点 `clone = dom ? dom.clone(userEl) : userEl.cloneNode(true)`；
     3. 清除常见平台噪音元素：
        - `.ai-saver-host, .ai-saver-modal-host, .ai-saver-select-host, .ai-saver-select-mark`
        - `button, [role="button"], .sr-only, [aria-hidden="true"]`
        - `h4[data-conversation-role], h5[data-conversation-role]`（ChatGPT 朗读标签 `"You said:"`）
        - `[data-message-actions], [data-message-content-controls], [data-foundation-type*="action-bar"], [class*="message-action-bar"]`
     4. 调用 `core.extractMarkdown(clone)`（完整保留用户提问中的多行段落、代码块、行内代码、列表与 LaTeX 公式！）；若结果为空再回退至 `(clone.textContent || '').trim()`；
     5. 将连续 3 个以上换行规范化为 `\n\n` 并 `.trim()`。

3. **全链路透传 `question`**：
   - `adapter` 新增暴露方法 `getQuestionForReply(replyEl)`（返回提取清洗后的提问 Markdown 字符串，无则返回 `''`）。
   - `platform-base.js` 的 `inject(el)` 点击回调：提取 `result` 与 `thinking` 后，同步调用 `getQuestionForReply(el)`，将 `{ thinking, question }` 传入 `core.showPreviewModal(result.markdown, modalOptions)`；同时向 `core.injectButtonAfter(el, onClick, { getQuestion: () => getQuestionForReply(el) })` 传入获取提问的回调以供快捷 `复制 MD` 使用。
   - `chatgpt.js` 的 `injectButton(el)` 与 `doubao.js` 的 `mountButton(el, onClick)`：同步透传 `question`（并确保 `doubao.js` 挂载的胶囊按钮也支持快捷复制或复用统一的 `quickCopyHandler`）。
   - `bridge.js` 的 `LATEST` 分支：当 `fromReply === true` 且 `adapter.getQuestionForReply` 存在时，同步提取 `question` 并传给 `showPreviewModal`。

---

### Task Q-02：Markdown 组装、可逆剥离与智能标题清洗

**涉及文件**：
- [markdown.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/markdown.js)
- [metadata.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/metadata.js)

#### 1. 三种标准 Markdown 排版格式（`applyQuestionMode`）
在 `markdown.js` 中新增纯函数 `applyQuestionMode(markdown, question, enabled, style)` 与 `stripQuestionBlock(markdown)` 并挂载到 `window.ChatSavorMarkdown`：

- 当 `!enabled || !question || !String(question).trim()` 时，直接原样返回 `markdown`。
- 辅助函数 `toBlockquoteLines(text)`：将多行文本按 `\n` 拆分，非空行前置 `> `，空行写为 `>`，确保包含空行、列表或代码块的提问严格维持在**同一个 `blockquote`** 内不断裂！

三种样式的输出规范：

1. **`callout`（问题卡片，默认推荐）**：
   ```markdown
   > [!question] 提问
   > {逐行 quoted 的用户提问内容}

   ---

   {CoT 思考过程（若有） + AI 回复正文}
   ```
   - 兼容 Obsidian 原生 `[!question]` Callout，兼容 GitHub / Typora / Notion 标准引用，且可被 ChatSavor 渲染管线精准识别为专属提问卡片！

2. **`heading`（章节标题式）**：
   ```markdown
   ## 提问

   {用户提问内容}

   ---

   ## 回答

   {CoT 思考过程（若有） + AI 回复正文}
   ```
   - 适合长文档大纲归档（Word 目录 / LaTeX `\subsection` / Notion TOC）。

3. **`quote`（极简引用式）**：
   - 若提问为单行：
     ```markdown
     > **提问**：{单行提问}

     {CoT 思考过程（若有） + AI 回复正文}
     ```
   - 若提问为多行：
     ```markdown
     > **提问**：
     > {逐行 quoted 的用户提问内容}

     {CoT 思考过程（若有） + AI 回复正文}
     ```

#### 2. 可逆剥离函数 `stripQuestionBlock(markdown)`
用于在用户手动编辑了 `textarea` 后再次切换「包含提问」或「CoT」时，安全剥离顶部已生成的提问块而不误伤正文：
- 剥离 `callout` 模式：`^> \[!question\] 提问\s*\n(?:>[^\n]*\n?)+\s*(?:---\s*\n)?`
- 剥离 `heading` 模式：`^## 提问\s*\n[\s\S]*?\n---\s*\n+## 回答\s*\n+`
- 剥离 `quote` 模式：`^> \*\*提问\*\*：[^\n]*\n(?:>[^\n]*\n?)*\s*`
- 清理剥离后残留的前导空白行。

#### 3. 与 `CoT 思考过程` 的组合顺序（固定不变）
```text
[用户提问块 (if includeQuestion)]
        ↓
[CoT 思考过程块 (if thinking && cotMode !== 'omit')]
        ↓
[AI 回复正文]
```
阅读顺序严格遵循人类认知流：**问什么 → 怎么想 → 答什么**。

#### 4. `metadata.js` 智能标题与文件名清洗
当网页 `<title>` 为通用标题（如 `ChatGPT` / `新对话`）时，`firstMeaningfulLine(markdown)` 会从内容首行提取标题。需优化如下：
- 跳过纯结构语法行：`[!question]` 标记行（如 `> [!question] 提问`）、`## 提问`、`## 回答`、`---`、`> [!abstract]- 思考过程`、`<details>`。
- 若首行以 `**提问**：` 开头，去掉该前缀后取实际提问文本。
- **效果**：当开启「包含提问」时，无标题对话将自动以**用户提问的首句**命名文件（例如 `2026-11-29_ChatGPT_解释一下Transformer多头注意力机制.md`），显著优于“好的当然可以”之类的 AI 开场白！

---

### Task Q-03：预览与导出工作台弹窗交互升级

**涉及文件**：
- [core.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/core.js)

#### 1. 状态与合成模型
在 `renderPreviewModal(markdown, options)` 中：
- 读取 `var question = (options.question || '').trim();`
- 判定是否为单条可开关模式：`var canToggleQuestion = !!question && options.mode !== 'conversation' && options.mode !== 'selection';`
- 初始化：`var includeQuestion = canToggleQuestion && includeQuestionEnabled();`、`var questionStyle = savedQuestionStyle();`
- 合成函数 `effectiveMd()`：
  ```js
  var effectiveMd = function() {
    if (userEdited) return baseMarkdown;
    var mdApi = window.ChatSavorMarkdown;
    var withCot = (thinking && mdApi && typeof mdApi.applyThinkingMode === 'function')
      ? mdApi.applyThinkingMode(baseMarkdown, thinking, thinkingMode)
      : baseMarkdown;
    return (canToggleQuestion && includeQuestion && mdApi && typeof mdApi.applyQuestionMode === 'function')
      ? mdApi.applyQuestionMode(withCot, question, true, questionStyle)
      : withCot;
  };
  ```
- **统一刷新函数 `syncRenderedContent()`**：
  - 每次切换 `includeQuestion` 或 `cotMode` 时：
    1. 若当前 `mdDiv.value` 已被编辑，先按顺序剥离顶部提问块（`stripQuestionBlock`）和思考块（`stripThinkingBlock`），还原出最新的正文 `baseMarkdown`；
    2. 重置 `userEdited = false`；
    3. 重新计算 `markdown = effectiveMd()`；
    4. 同步更新 `previewDiv.innerHTML`、`mdDiv.value`、`mdDiv.textContent`、`docStats.textContent`、`rebuildFormulas(markdown)`，以及对超长提问卡片绑定折叠交互。

#### 2. `.tabs-controls` 开关控件布局
- 复用 `.frontmatter-toggle` 的 Switch 视觉规范，新增 `.question-toggle` 类（同样式，可与 `.frontmatter-toggle` 共享 CSS 规则）：
  ```css
  .question-toggle, .frontmatter-toggle { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--cs-text-secondary); cursor: pointer; }
  .question-toggle input, .frontmatter-toggle input { position: absolute; opacity: 0; width: 0; height: 0; }
  .question-toggle input:checked + .switch-slider, .frontmatter-toggle input:checked + .switch-slider { background: var(--cs-accent); }
  .question-toggle input:checked + .switch-slider:before, .frontmatter-toggle input:checked + .switch-slider:before { transform: translateX(13px); }
  ```
- 当 `canToggleQuestion` 为 `true` 时，将 `.question-toggle` 插入到 `.tabs-controls` 中（位于 `cotSelect` 之后、`fmLabel` 之前）。

#### 3. 超长提问的弹窗预览折叠优化（仅影响弹窗阅读，绝不截断导出）
- 如果用户的提问非常长（例如粘贴了大段报错日志或文章），在 `.preview` 渲染完成后检查 `.cs-question-block .cs-question-body`：
  - 若其文本长度 > 360 字或 `scrollHeight > 200`（在真实浏览器布局下）：
    - 默认给 `.cs-question-block` 添加 `.is-collapsed` 类（`.cs-question-body` 限高 `160px` + 底部柔和渐变遮罩）；
    - 在卡片底部渲染一个轻量按钮 `.cs-question-expand-btn`（`展开完整提问` / `收起提问`），点击切换展开态。
  - **关键保障**：折叠仅作用于预览弹窗 DOM，所有导出（Markdown / 长图 / PDF / Word / LaTeX / HTML / 复制）始终输出完整提问内容！

---

### Task Q-04：全端视觉与版式布局深度适配（核心体验）

为了让「包含提问」在**每一种预览与导出媒介**下都具备出版级美感，需对以下 6 个渲染/导出端做精细化布局设计：

#### 1. `markdown.js`：语义化提问卡片升级（`render()` 管线）
在 `markdown.js` 的 `sanitizeHtml` / `render()` 中，新增安全后处理 `enhanceQuestionCallouts(root)`：
- 扫描所有 `blockquote`，检查其首个 `<p>` 的文本是否以 `[!question]` 开头（如 `[!question] 提问` 或 `[!question]`）：
  - 若匹配：
    1. 去掉首行 `[!question]` 及紧随的标题文字（默认标题为 `提问`），若首 `<p>` 之后还有 `<br>` + 剩余内容，保留剩余内容为首段；若首 `<p>` 清空则移除该 `<p>`；
    2. 将该 `blockquote` 转换为语义卡片容器：
       ```html
       <div class="cs-question-block">
         <div class="cs-question-header">
           <span class="cs-question-badge">Q</span>
           <span class="cs-question-label">提问</span>
         </div>
         <div class="cs-question-body">
           <!-- 原 blockquote 内清洗后的全部子节点（支持段落、列表、代码块、公式） -->
         </div>
       </div>
       ```
    3. 若卡片紧邻的下一个兄弟元素是 `<hr>`，给该 `<hr>` 添加 `.cs-qa-divider` 类，便于在卡片和 PDF 中做更精致的间距控制（或隐藏多余横线，改由卡片外边距自然分隔）。
- **设计优势**：
  - Markdown 源码保持 100% 纯净的 `> [!question] 提问`，零污染；
  - 预览弹窗、长图卡片、PDF 打印页、单文件 HTML 全部共享同一套语义 DOM，只需各自配好主题 CSS 即可呈现极佳视觉效果！

#### 2. 预览弹窗（`core.js` Shadow DOM CSS — 浅色 & 深色双主题）
```css
.preview .cs-question-block {
  margin: 0 0 18px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--cs-accent-soft);
  border: 1px solid rgba(79, 70, 229, 0.16);
  border-left: 3.5px solid var(--cs-accent);
  position: relative;
}
.modal.dark .preview .cs-question-block {
  background: rgba(99, 102, 241, 0.12);
  border-color: rgba(129, 140, 248, 0.22);
  border-left-color: var(--cs-accent);
}
.preview .cs-question-header {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--cs-accent);
}
.preview .cs-question-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: var(--cs-accent);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
  flex: none;
}
.preview .cs-question-body {
  font-size: 14px;
  line-height: 1.7;
  color: var(--cs-text);
}
.preview .cs-question-body > *:first-child { margin-top: 0; }
.preview .cs-question-body > *:last-child { margin-bottom: 0; }
.preview .cs-question-block.is-collapsed .cs-question-body {
  max-height: 160px;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(180deg, #000 68%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 68%, transparent 100%);
}
.preview .cs-question-expand-btn {
  margin-top: 8px;
  padding: 3px 10px;
  border: 1px solid var(--cs-border);
  border-radius: 999px;
  background: var(--cs-bg);
  color: var(--cs-accent);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
.preview hr.cs-qa-divider {
  border: none;
  border-top: 1px dashed var(--cs-border);
  margin: 14px 0 18px;
}
```

#### 3. 长图分享卡片（`card-image.js` — 三套主题专属视觉）
在 `THEMES` 中为三套主题补充提问卡片色板令牌（`qBg`、`qBorder`）：

| 主题 | `qBg`（提问卡片底色） | `qBorder`（提问卡片边框） | 视觉质感 |
| --- | --- | --- | --- |
| `light`（极简白） | `#f5f7ff` | `#dde3ff` | 清爽靛蓝微光问答卡片 |
| `dark`（深邃夜） | `#1e293b` | `#334155` | 沉稳岩灰高对比提问区 |
| `paper`（学术暖纸） | `#f4efe4` | `#e2d9c5` | 温润纸感文献批注卡 |

- 在 `cardCss()` 中添加 `.cs-question-block`、`.cs-question-header`、`.cs-question-badge`、`.cs-question-body`、`hr.cs-qa-divider` 样式，使其在长图顶部形成极具设计感的「Q 提问卡 → A 回答区」排版层次。
- `buildCardSlicesDom` 中 `.cs-question-block` 作为顶层块级节点参与高度测量与 `computeSlices` 切分，短提问天然完整保留在首张卡片顶部，绝不拦腰截断。

#### 4. PDF 打印工作台（`print.html`）
在 `print.html` 中为屏幕预览与 `@media print` 同步定义高可读、低耗墨的提问卡片样式：
- `#content .cs-question-block`：`margin: 0 0 14px; padding: 11px 15px; background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3.5px solid #4f46e5; border-radius: 0 8px 8px 0;`
- `#content .cs-question-header`：`display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 12px; font-weight: 700; color: #4f46e5;`
- `#content .cs-question-badge`：`display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 4px; background: #4f46e5; color: #fff; font-size: 10.5px; font-weight: 700;`
- `#content .cs-question-body > *:first-child { margin-top: 0; } #content .cs-question-body > *:last-child { margin-bottom: 0; }`
- `#content hr.cs-qa-divider`：`border: 0; border-top: 1px dashed #cbd5e1; margin: 12px 0 16px;`
- `@media print` 中：保留 `-webkit-print-color-adjust: exact`，不强行给超长提问加 `break-inside: avoid` 导致大段留白，仅对 `.cs-question-header` 加 `break-after: avoid`（避免“提问”标签孤悬页尾）。

#### 5. 单文件 HTML（`core.js` `singleFileHtml`）
同步补充 `.cs-question-block`、`.cs-question-header`、`.cs-question-badge`、`.cs-question-body`、`hr.cs-qa-divider` 的浅色与 `@media (prefers-color-scheme: dark)` 样式。

#### 6. Word `.docx`（`docx-builder.js`）与 LaTeX `.tex`（`latex-builder.js`）
- **`docx-builder.js`**：
  - 在解析 `blockquote` 块时，检测首行是否匹配 `/^\[!question\](?:\s*(.*))?$/i`：
    - 剥离 `[!question]` 原始标记，首段输出加粗靛蓝标签（如 `Q · 提问`，`w:color w:val="4F46E5"`）；
    - 为提问块段落应用浅灰蓝底纹（`w:shd w:val="clear" w:fill="F1F5F9"`）与左侧靛蓝边框（`w:left w:val="single" w:sz="18" w:space="8" w:color="4F46E5"`），避免导出 Word 后出现丑陋的原始 `[!question]` 字符串！
- **`latex-builder.js`**：
  - 在 `compileToken` 处理 `blockquote` 时，检测是否以 `[!question]` 开头：
    - 清理 `[!question]` 及标题前缀，输出优雅的 `\begin{quote}\textbf{提问：}\par ... \end{quote}`，避免 `[!question]` 原文泄露到论文/讲义中。

---

### Task Q-05：Options 设置页接入

**涉及文件**：
- [options.html](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/options/options.html)
- [options.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/options/options.js)

1. 在 `options.html` 的「Markdown、思维链与本地知识库」分组内新增：
   - `#includeQuestion`（`<input type="checkbox">` 开关）
   - `#questionStyle`（`<select>`：`callout` / `heading` / `quote`）
2. 在 `options.js` 中：
   - `loadPrefs()` 读取 `prefs.includeQuestion`（默认 `false`）与 `prefs.questionStyle`（默认 `'callout'`）；
   - 点击 `#save` 时将其写入 `prefs` 并同步镜像到 `localStorage`（`chatsavor_includeQuestion`、`chatsavor_questionStyle`）。

---

### Task Q-06：自动化测试覆盖与全量回归验证

**新增测试文件**：`chrome-extension/tests/include-question.test.cjs`

必须覆盖以下测试场景：
1. **配对与去重**：
   - 多轮对话中，点击第 N 条 AI 回复时准确配对到第 N 条用户提问（不串台）；
   - Gemini / ChatGPT 存在嵌套用户 DOM 时，`getTurns()` 正确去重不重复产生用户 turn；
   - 连续两条 AI 回复均能回溯配对到最近的同一条用户提问；
   - 首条欢迎语（无前置用户提问）返回空字符串，弹窗不渲染 `.question-toggle`；
   - 提问中的按钮/操作栏/ChatGPT `h5[data-conversation-role]` 噪音被清洗，代码块与公式完整保留。
2. **Markdown 组装、剥离与多样式**：
   - `applyQuestionMode` 正确生成 `callout`、`heading`、`quote` 三种格式；
   - 多行含空行的提问在 `callout` / `quote` 中不会断块；
   - `stripQuestionBlock` 可逆剥离三种格式且不破坏正文；
   - 与 `CoT 思考过程` 同时启用时顺序严格为 `提问 -> 思考过程 -> AI 正文`。
3. **弹窗实时交互与编辑保护**：
   - 传入 `options.question` 时渲染 `.question-toggle`，未传入时不渲染；
   - 勾选/取消勾选即时更新 `.preview`、`.raw-md-editor`、`.doc-stats`、公式计数，并持久化到 `chrome.storage.local`；
   - 用户手动编辑正文后切换 `包含提问` 或 `CoT` 开关，正文编辑完整保留、不重复包裹提问块；
   - `EXPORT_ALL` / `selection` 模式下不渲染 `.question-toggle`。
4. **快捷复制与 `LATEST`**：
   - `includeQuestion = true` 时，点击回复胶囊 `复制 MD` 自动包含提问；
   - Popup 触发 `LATEST` 时向弹窗透传 `question`。
5. **全端排版与元数据**：
   - `metadata.getPageMeta` 在通用网页标题下跳过 `[!question] 提问` 与 `## 提问`，提取真实提问首句作为文件名；
   - `ChatSavorMarkdown.render()` 将 `> [!question] 提问` 升级为 `.cs-question-block` 语义卡片且通过 XSS 清洗；
   - `ChatSavorCardImage.buildCardSlicesDom()` 在三套主题下输出含 `.cs-question-block` 的有效 XHTML；
   - `ChatSavorDocx.build()` 正确处理 `[!question]` 块且不残留 `[!question]` 原始语法；
   - `ChatSavorLatex.build()` 正确处理 `[!question]` 块且不残留 `[!question]` 原始语法；
   - `options.html` / `options.js` 正确加载与保存 `#includeQuestion` 与 `#questionStyle`。

**验收命令**：
```bash
npm --prefix chrome-extension test
```
要求：既有 207 项测试 + 本次新增测试 **100% 全部通过（0 fail）**。
