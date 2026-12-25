# ChatSavor Chrome Side Panel 伴随式知识篮与多模型横向对比方案

> **文档定位**：本方案为 ChatSavor 下一阶段核心特性——**Chrome Side Panel 伴随式知识篮（Knowledge Basket）** 与 **多模型横向对比评测（Multi-Model Compare）** 的详细产品与技术设计规范。
>
> **核心原则**：100% 本地离线、零构建、零外部请求、不侵入原网页布局、与现有 15 平台适配器 / Chat Minimap / 划词高亮 / 导出与脱敏管线无缝复用。

---

## 一、痛点与产品目标

### 1. 真实痛点
1. **多标签页割裂**：用户常常同时在 ChatGPT、Claude、DeepSeek、Gemini、Perplexity 打开同一个问题进行横向对比，目前只能在每个标签页分别导出，再手工拼接整理。
2. **「事后导出」打断心流**：深度调研时往往需要边浏览边收集多个对话里的精华片段，传统弹窗是一次性操作，缺少常驻侧边栏的「暂存篮」。
3. **缺少结构化对比视角**：多个模型的回答动辄数千字，肉眼切标签页对比效率极低，缺乏字数/代码/公式/引用指标对照、个人打分贴标签、以及一键生成横向评测报告的能力。

### 2. 产品目标
将 ChatSavor 从「单页提取工具」升级为 **「伴随式跨标签页 AI 知识工作台」**：
- **常驻侧边栏**：利用 Chrome MV3 `sidePanel` API，在右侧常驻打开知识篮，切换标签页时篮子内容始终保持同步。
- **随手收集**：在任意受支持 AI 页面的回复胶囊、划词高亮条、Chat Minimap、右键菜单或侧边栏顶栏，一键将回复或片段收入当前知识篮。
- **横向对比与评审**：自动提取各模型回复的结构指标，支持打分（1–5 星）、贴结论标签、写评审备注、宽屏双栏对照及纯本地共识/差异词高亮。
- **一键成稿**：将篮中多模型回答一键合成为结构化「多模型横向评测报告」或「跨对话专题合集」，直接复用 Markdown / Word(`.docx`) / PDF / 单文件 HTML / 幻灯片 / 长图 / 直写本地 Vault 全部导出能力。

---

## 二、核心功能与交互设计

### 1. 多入口随手入篮（5 条采集链路）
| 入口 | 适用场景 | 入篮内容 (`captureType`) |
|---|---|---|
| **AI 回复胶囊「🧺 收入篮子」** | 看到某条好回答顺手收藏 | 整条 AI 回复 + 自动配对的用户提问 (`reply`) |
| **划词高亮悬浮条「🧺 入篮」** | 只要回复中的关键几句话 | 选中文本 + 上下文出处 (`selection`) |
| **Chat Minimap 底栏「收入篮子」** | 大纲中勾选多轮批量收集 | 选中的多条 Q&A 逐条入篮 (`reply`) |
| **Side Panel 顶栏「＋ 抓取当前页」** | 不找页内按钮，在侧栏直接采 | 一键抓取当前激活标签页的「最新回复」或「当前选区」 |
| **浏览器右键菜单** | 任意网页/非预设站点兜底 | 右键「将选中内容收入 ChatSavor 知识篮」(`selection`) |

- **防重复保护**：同一篮子内按 `sourceUrl + 内容指纹(hash)` 去重；重复点击时轻提示「该内容已在当前篮子中」，不产生脏副本。
- **自动提取元信息**：入篮时自动记录来源平台（如 ChatGPT / Claude / DeepSeek）、模型提示（若页面可识别）、对话标题、原对话链接、对应用户提问、思考过程（可选）、引用来源与结构化指标。

### 2. Side Panel 伴随式知识篮界面（`src/sidepanel/`）
针对侧边栏常见宽度（`340px – 560px`）做窄屏优先排版，自动同步全局浅色/深色主题与中英双语（`i18n`）：

1. **顶部工作栏**
   - **篮子选择器**：支持创建多个专题篮子（如「React 状态管理对比」「论文综述素材」），支持新建 / 重命名 / 清空 / 删除，最多保留 20 个篮子。
   - **视图模式切换**：
     - **对比模式（Compare）**：面向「同一问题问多个模型」的横向评测场景；
     - **合集模式（Collection）**：面向「多平台多主题调研素材」的线性整理场景。
   - **主采集按钮**：`＋ 抓取当前页最新回复`（旁附下拉：抓取当前选区 / 抓取当前页高亮精华）。

2. **多模型横向对比视图（Compare View）**
   - **评测基准提问框（Benchmark Prompt）**：自动取首个入篮条目的 `question`（可手动编辑补充），作为横向对比的共同问题。
   - **客观指标总览表（Metrics Matrix）**：自动统计并横排展示每个入篮模型的：
     - 字符数 / 段落数
     - 代码块数 / 数学公式数 / 表格数 / 引用链接数
     - 个人评分（`★ 1–5`）与结论标签（`🏆 最佳` / `🎯 准确` / `💡 有创意` / `✂️ 精炼` / `⚠️ 有幻觉`）
   - **模型卡片流（窄屏默认）**：
     - 每张卡片展示平台徽章（差异化主题色）、来源跳转链接、评分与标签、可折叠的 Markdown 渲染预览、个人评审短评输入框、排序（上移/下移）与移出按钮。
   - **双模型并排精读（宽屏 / 独立对比页）**：
     - 当侧边栏拉宽至 `>= 540px` 或点击「放大对比」在新标签页打开时，支持任选 2 个模型左右分栏并排对照；
     - 提供 **100% 本地「共识 / 独有要点」关键词高亮开关**（基于现有中文二元分词 + 英文词干提取高频术语，区分所有模型均提及的共识项与单个模型独有论点，零外部 API）。

3. **合集整理视图（Collection View）**
   - 支持自由调整条目顺序、按平台筛选、为条目添加自定义小节标题与批注，快速拼装成一篇专题综述。

4. **底栏一键导出与入库**
   - 勾选「导出前应用隐私脱敏」（自动继承全局 `redaction` 偏好，复用 `ChatSavorRedactor`）；
   - 一键输出为：
     - **复制对比报告 Markdown**
     - **下载 `.md` / `.docx` / `.html` / `.slides.html`**
     - **打印 / 导出 PDF**（走 `CHATSAVOR_OPEN_PRINT`）
     - **生成横向对比长图**（复用 `ChatSavorCardImage`）
     - **直写本地知识库（Obsidian / Logseq Vault）**（走 `CHATSAVOR_SAVE_TO_VAULT`）
     - 同时自动写入离线历史知识库（`ChatSavorHistoryDB`），便于日后全文检索。

---

## 三、报告生成规范（`src/lib/compare-report-builder.js`）

对比模式下生成的标准化 Markdown 报告结构如下（可直接无损转 Word / PDF / 幻灯片 / 长图）：

```markdown
# 多模型横向对比报告：{{basketName}}

> 生成时间：{{datetime}} · 参评模型：ChatGPT、Claude、DeepSeek（共 3 份）

## 评测基准问题
> {{topicPrompt}}

## 综合指标与评分总览

| 模型/平台 | 评分 | 标签 | 字数 | 代码块 | 公式 | 表格 | 引用 | 核心点评 |
|---|---:|---|---:|---:|---:|---:|---:|---|
| ChatGPT | ★★★★★ | 🏆 最佳 | 1,842 | 2 | 0 | 1 | 3 | 结构最清晰 |
| Claude | ★★★★☆ | 💡 有创意 | 2,105 | 3 | 0 | 0 | 0 | 代码边界更严谨 |
| DeepSeek | ★★★★☆ | ✂️ 精炼 | 1,290 | 1 | 2 | 1 | 0 | 推导简洁 |

## 综合结论
{{overallConclusion}}

---

## 各模型详细回答

### 1. ChatGPT（★★★★★ · 🏆 最佳）
- **来源**：[原始对话](...)
- **评审备注**：结构最清晰

{{markdown_1}}

---

### 2. Claude（★★★★☆ · 💡 有创意）
...
```

- **表格安全转义**：所有写入总览表的单元格内容自动转义 `|` 与换行符，确保在 Obsidian / Typora / Word / PDF 中表格绝不错位。
- **可选精简项**：支持勾选「仅导出指标总表 + 评审结论（不含完整原文）」或「包含各模型思考过程（CoT）」。

---

## 四、技术架构与数据流

### 1. 权限与 Manifest 变更（`chrome-extension/manifest.json`）
- `permissions` 新增 `"sidePanel"`；
- 新增顶级字段：
  ```json
  "side_panel": {
    "default_path": "src/sidepanel/sidepanel.html"
  }
  ```
- `commands` 新增快捷键：
  ```json
  "open-sidepanel": {
    "suggested_key": { "default": "Alt+Shift+B" },
    "description": "打开 ChatSavor 伴随式知识篮侧边栏"
  }
  ```
- **兼容性策略**：默认保持点击扩展图标打开原有 Popup（在 Popup 顶部新增「打开侧边栏知识篮」高亮按钮），同时在 Options 设置页提供「点击扩展图标直接打开侧边栏」可选开关（通过 `chrome.sidePanel.setPanelBehavior` 切换），绝不破坏老用户肌肉记忆。

### 2. 跨上下文状态存储（`src/lib/basket-store.js`）
- **为什么选 `chrome.storage.local` 作为同步总线**：Content Script 运行在各 AI 网站源下，无法直接访问扩展域的 IndexedDB；将知识篮元数据与条目统一由 `background.js` 经 `chrome.storage.local`（键 `chatsavor_baskets_v1`）持久化后：
  - 任意标签页点击「收入篮子」→ 发送 `CHATSAVOR_BASKET_ADD` 到 `background.js` → 写入 `chrome.storage.local`；
  - Side Panel 监听 `chrome.storage.onChanged` → **0 延迟实时刷新界面**并弹出徽标动效；
  - 即使 Side Panel 尚未打开，用户也能持续收集，打开时全部内容已在篮中。
- **容量与性能保护**：
  - 单条 `markdown` 上限 100,000 字符（超出友好截断提示）；
  - 单个篮子上限 30 条，全局上限 20 个篮子 / 总计 150 条；
  - `manifest.json` 无需 `unlimitedStorage`，在 10MB `storage.local` 配额内绰绰有余，写入失败时捕获 `chrome.runtime.lastError` 并优雅提示。

### 3. 新增与改动文件清单

| 文件路径 | 类型 | 职责说明 |
|---|---|---|
| `chrome-extension/src/lib/basket-store.js` | **新增** | 知识篮数据模型、CRUD、去重、指标提取器（字数/代码/公式/表格/引用）、配额保护。暴露 `ChatSavorBasketStore`（兼容 Window 与 Service Worker `globalThis`）。 |
| `chrome-extension/src/lib/compare-report-builder.js` | **新增** | 多模型对比指标矩阵生成、纯本地共识/独有关键词分析、对比报告与合集 Markdown 组装（含脱敏与表格转义）。暴露 `ChatSavorCompareReport`。 |
| `chrome-extension/src/sidepanel/sidepanel.html` | **新增** | Side Panel 伴随式知识篮页面结构（复用现有离线 lib：`marked.js`、`katex.js`、`syntax-highlight.js`、`docx-builder.js`、`slides-builder.js`、`card-image.js`、`redactor.js`、`history-db.js`、`i18n.js`）。 |
| `chrome-extension/src/sidepanel/sidepanel.css` | **新增** | 窄屏优先响应式样式、浅/深色主题变量、平台色标、双栏对比布局。 |
| `chrome-extension/src/sidepanel/sidepanel.js` | **新增** | 侧边栏交互控制器：篮子管理、实时同步、主动抓取当前标签页、打分/标签/备注编辑、双栏对比与全格式导出调度。 |
| `chrome-extension/manifest.json` | 修改 | 注册 `sidePanel` 权限、`side_panel.default_path` 与 `open-sidepanel` 快捷键。 |
| `chrome-extension/src/background.js` | 修改 | 导入 `basket-store.js`；处理 `CHATSAVOR_BASKET_ADD` / `CHATSAVOR_OPEN_SIDEPANEL`；响应 `open-sidepanel` 快捷键与新增「收入知识篮」右键菜单。 |
| `chrome-extension/src/content/bridge.js` | 修改 | 新增 `CAPTURE_LATEST_FOR_BASKET` / `CAPTURE_SELECTION_FOR_BASKET` 命令（返回结构化 `{ markdown, question, title, platform, sourceUrl, thinking, citations }` 而非直接弹预览窗）。 |
| `chrome-extension/src/content/core.js`、`highlighter.js`、`chat-minimap.js` | 修改 | 分别在回复胶囊、划词工具条、Minimap 底栏增加「🧺 收入篮子」轻入口。 |
| `chrome-extension/src/popup/popup.html` & `controller.js` | 修改 | 新增「打开侧边栏知识篮」快捷入口按钮（并显示当前篮子条目数徽标）。 |
| `chrome-extension/src/options/options.html` & `options.js` | 修改 | 新增「点击图标直接打开 Side Panel」可选偏好开关。 |
| `chrome-extension/_locales/{zh_CN,en}/messages.json` | 修改 | 补齐侧边栏、对比模式、评分标签、报告标题的中英双语词条。 |
| `chrome-extension/tests/sidepanel-basket.test.cjs` | **新增** | JSDOM 单元测试与集成回归测试。 |

---

## 五、分阶段实施计划

建议拆分为 **3 个可独立验收的里程碑** 依次推进：

1. **阶段 1：数据底座与采集通道**
   - 实现 `basket-store.js`（CRUD、去重、结构指标提取、配额保护）；
   - 打通 `manifest.json`、`background.js`、`bridge.js` 的跨标签页采集与右键/快捷键通道；
   - 编写并跑通存储层与采集指令测试。
2. **阶段 2：Side Panel 工作台与多模型对比引擎**
   - 实现 `compare-report-builder.js`（指标矩阵、共识/差异词提取、报告与合集组装）；
   - 实现 `src/sidepanel/` 三件套（篮子管理、对比/合集双视图、打分贴标签、宽屏双栏对比、全格式导出与脱敏联动）；
   - 在 Popup 与 Options 接入打开入口与行为开关。
3. **阶段 3：页内入口联动与全量回归验收**
   - 在 `core.js`（回复胶囊）、`highlighter.js`（划词条）、`chat-minimap.js`（大纲底栏）接入「🧺 收入篮子」；
   - 补齐双语词条与完整 `tests/sidepanel-basket.test.cjs`；
   - 运行 `cd chrome-extension && npm test` 确保原有 491 项 + 新增测试 100% 通过。

---

## 六、验收与测试清单（`tests/sidepanel-basket.test.cjs`）

1. **存储与去重**：新建/切换/重命名/删除篮子；同 URL + 同正文重复入篮自动去重；超过数量上限时按预期拦截或提示。
2. **结构指标提取**：准确统计包含多段代码、行内/块级公式、GFM 表格、引用链接的 Markdown 指标，且不被代码块内伪公式/伪表格干扰。
3. **共识/差异分析**：输入 3 份不同模型的回答，验证共同高频词与单模型独有术语识别准确，无正则灾难回溯。
4. **对比报告生成与脱敏**：生成的 Markdown 报告包含基准提问、完整对齐的指标总表（含 `|` 转义）、评分星级与各模型正文；开启隐私脱敏后 API Key / 邮箱 / 手机号被彻底脱敏。
5. **Side Panel 交互与降级**：在 JSDOM 中模拟 `sidepanel.js` 加载、切换对比/合集模式、打分、添加批注、触发导出；在无 `chrome.sidePanel` API 的旧浏览器环境中优雅降级不报错。
6. **全量回归**：`cd chrome-extension && npm test` 0 失败、0 跳过。
