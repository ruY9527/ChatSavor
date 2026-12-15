# ChatSavor 页内悬浮「对话导航大纲（Chat Minimap）」设计方案

> **文档定位**：本方案为 ChatSavor 下一阶段核心高频功能设计规范，旨在将 ChatSavor 从「事后低频导出工具」升级为「**每场长对话都会用到的高频阅读与知识定位伴侣**」，并打通「浏览 → 标记 → 一键导出」的最短路径。
>
> **核心原则**：100% 本地离线、零构建、零外部请求、Shadow DOM 完全样式隔离、绝不污染提取结果、默认极轻不打扰。

---

## 一、产品背景与核心价值

### 1. 用户真实痛点
1. **长对话迷航**：在 ChatGPT、DeepSeek、Claude、豆包、Gemini 等平台聊到 10–30 轮（尤其是 Deep Research 或代码调试）时，页面高达数万字，回看某轮提问、某段代码或某张表格只能反复滚轮盲找。
2. **导出路径割裂**：目前想导出某 2–3 轮关键回答，需要先去弹窗或快捷键进入「多问答工作台」，再在一堆预览项里重新找刚才看到的是哪几轮。
3. **关键结论难标记**：一场 20 轮的对话里，通常只有 3–4 轮真正有价值，缺少轻量级的页内“星标/书签”手段，刷新页面后又要重新翻找。

### 2. 核心设计目标
- **高频刚需**：只要当前对话达到一定轮次（默认 `>= 3` 轮），右侧边缘自动浮现极简刻度导航条；短对话不出现，零视觉干扰。
- **一眼定位**：悬停即看各轮提问摘要与结构特征（代码 / 公式 / 表格 / 图片 / 思考链），点击平滑跳转并短暂高亮目标轮次。
- **读写一体**：在大纲内即可完成 **搜索、筛选、星标、勾选、一键复制/预览/入库**，把阅读导航与多问答导出自然融合。

---

## 二、交互形态与视觉设计（三态模型）

所有 UI 均挂载在独立封闭的 Shadow DOM 宿主 `<div class="ai-saver-minimap-host">` 中，完全免疫宿主页面 CSS 干扰，也绝不改变原页面布局。

### 状态 1：极简刻度条态（Rail Mode — 默认态）
- **形态**：贴靠视口右侧边缘（默认垂直居中，支持上下拖拽停靠位置），宽度仅 `16px–20px`，背景半透明极淡磨砂，不遮挡正文。
- **视觉元素**：
  - 每一轮问答渲染为一条 `8px × 3px` 的圆角短刻度线（当前视口正在阅读的轮次拉长至 `14px` 并高亮主题色）；
  - 被用户「星标」的轮次显示为金色小圆点/刻度；
  - 含新内容（上次导出后新增，联动 `incremental-tracker.js`）的轮次带微弱绿色提示点；
  - 顶部带极小展开图标与轮次计数徽标（如 `12`）。
- **交互**：
  - **鼠标悬停某条刻度**：左侧即时浮现轻量 Tooltip，显示 `#05 提问摘要（约 40 字） + [代码] [公式]`；
  - **直接点击刻度**：平滑滚动定位到该轮次；
  - **点击顶部展开按钮 / 悬停刻度条 > 250ms（可选配置）/ 快捷键 `Alt+Shift+O`**：切换至「展开大纲态」。

### 状态 2：展开大纲态（Drawer Mode）
- **形态**：宽度 `280px`、最大高度 `72vh` 的悬浮圆角卡片（跟随 `ChatSavorPrefs.theme` 自动适配浅色 / 深色模式），固定在右侧边缘（可一键图钉固定或点击外部自动收起回刻度态）。
- **信息架构（上 / 中 / 下三段式）**：
  1. **顶部工具栏**：
     - 标题 `对话大纲 · N 轮` + 一键收起按钮 + 图钉固定按钮；
     - 实时关键词搜索框（支持搜提问与回复预览文本，高亮命中词）；
     - 一行横向筛选芯片：`全部`、`★ 星标`、`代码`、`公式`、`表格`、`仅新增`（联动增量游标）。
  2. **中部大纲列表（可滚动）**：
     - 每条卡片包含：
       - 左侧：勾选框（悬停或进入多选后常显）+ 轮次编号 `#01`；
       - 中间：用户提问摘要（最多 2 行，无提问时回退显示 AI 回复首句）+ 底部微标签（字数如 `1.2k`、结构图标 `</>` `∑` `▦` `🖼`）；
       - 右侧：星标按钮 `☆ / ★` + 展开子标题按钮 `▸`（当该回复含 `>= 2` 个 `H2/H3` 标题时显示，点击可展开回复内部章节列表，直接跳到 Deep Research 长报告的具体小节）。
     - 当前阅读中的轮次左侧带 3px 主题色高亮竖条，列表自动保持当前项在可见区。
  3. **底部快捷操作栏**：
     - 未勾选时：显示「顶部」「底部」「全选导出」「打开完整多问答工作台」；
     - 勾选 `>= 1` 轮时自动切换为「多选直出态」。

### 状态 3：大纲内多选直出态（Inline Batch Mode）
- 支持直接点击复选框勾选，或按住 `Shift` 点击连续区间选择；
- 底部浮现紧凑操作条：`已选 K 轮` + **「预览合并」** / **「复制 MD」** / **「存本地库」** / **「取消」**；
- 复用现有 `ChatSavorMultiQAModel` 提取、组合、脱敏与本地库写入链路，零重复逻辑。

### 侧边栏智能避让机制（关键细节）
- Claude 的 Artifact 侧栏、Gemini 的 Canvas 面板、ChatGPT 的 Canvas/Sources 侧栏均位于页面右侧；
- Minimap 在挂载与 `ResizeObserver` / 定时同步时检测右侧固定侧栏占位（如 `aside`, `[data-testid="artifact-panel"]`, `immersive-panel` 等可见且贴右边界宽度 `> 200px`），自动将自身 `right` 偏移避让到侧栏左侧，或自动收起为右上角紧凑悬浮胶囊，绝不与原页面交互按钮重叠。

---

## 三、核心功能分级（P0 / P1 / P2）

| 优先级 | 模块 | 功能说明 |
|---|---|---|
| **P0** | 实时大纲与刻度条 | 自动发现当前对话全部 Q&A 轮次，支持刻度态 / 展开态双视图、上下拖拽停靠与位置记忆 |
| **P0** | 阅读位置实时追踪 | 基于 `IntersectionObserver` 高亮当前阅读轮次，点击大纲项 `scrollIntoView({ behavior: 'smooth', block: 'start' })` 并对目标元素施加 1.2s 脉冲高亮边框 |
| **P0** | 关键词搜索与结构筛选 | 实时按关键词、星标、含代码/公式/表格过滤大纲项 |
| **P0** | 本地轮次星标 | 按对话 URL 哈希 + 轮次指纹本地持久化星标状态，刷新页面自动恢复（绝不存储对话原文） |
| **P0** | 开关与快捷键 | 支持快捷键 `Alt+Shift+O`、Popup 快捷开关、Options 偏好配置（启用开关 / 自动显示阈值轮次） |
| **P1** | 大纲内多选直出 | 支持勾选 + `Shift` 连选，直接触发预览合并、复制 Markdown（含脱敏）、直写本地 Vault |
| **P1** | 回复内章节子大纲 | 针对单条长回复（如 Deep Research 报告）解析其内部 `h2, h3` 节点，支持二级展开与精准小节跳转 |
| **P1** | 增量「仅新增」联动 | 复用 `ChatSavorIncremental`，在刻度条与大纲中直观标记上次导出后的新增轮次 |
| **P2** | 虚拟滚动补全提示 | 检测到虚拟滚动长对话时，在大纲顶部提供「扫描隐藏历史轮次」按钮，按需调用 `scroll-collector.js` |

---

## 四、技术架构与现有代码集成方案

### 1. 新增文件
| 文件路径 | 职责 |
|---|---|
| `chrome-extension/src/content/chat-minimap.js` | Minimap 核心 UI（Shadow DOM 渲染、三态切换、搜索/筛选/星标/勾选、IntersectionObserver 追踪、侧栏避让、拖拽停靠）。暴露 `window.ChatSavorMinimap`。 |
| `chrome-extension/src/lib/minimap-store.js` | 轻量状态持久化模块（仅存 `urlHash -> { starred: [turnHash], dockTop, pinned }` 到 `chrome.storage.local` 的 `minimapState` 键，LRU 上限 200 条对话，零正文存储）。暴露 `window.ChatSavorMinimapStore`。 |
| `chrome-extension/tests/chat-minimap.test.cjs` | 完整 JSDOM 单元测试与集成回归测试。 |

### 2. 复用与改造现有模块
1. **数据采集直接复用 `ChatSavorMultiQAModel`**（[multi-qa-model.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/multi-qa-model.js)）
   - 复用 `buildQAItems(adapter)` 获取有序问答列表（含 `id`, `userEl`, `assistantEl`, `questionSummary`, `answerSummary`, `hasCode`, `hasMath`, `hasImage`, `hasTable`, `charCount`）；
   - 新增轻量辅助方法 `extractHeadings(assistantEl)`，读取回复内可见 `h2, h3`（限前 20 个，返回 `{ level, text, element }`）用于二级子大纲；
   - 大纲内一键导出直接复用 `extractQAItem` + `composeMultiQAMarkdown` + `ChatSavorCore.applyRedaction` + `ChatSavorCore.showPreviewModal`。
2. **宿主隔离与防污染（强制要求）**
   - [dom.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/dom.js)：将 `.ai-saver-minimap-host` 加入 `OWN_UI`；
   - [platform-base.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platform-base.js)：将 `.ai-saver-minimap-host` 加入 `DEFAULT_EXCLUDED_SELECTOR`；
   - [deepseek.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platforms/deepseek.js) / [yuanbao.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platforms/yuanbao.js) / [kimi.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/platforms/kimi.js)：同步排除 `.ai-saver-minimap-host`，确保 Minimap 任何文本绝不混入提取结果或触发扫描误判。
3. **跨源偏好配置**（[prefs-store.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/prefs-store.js)）
   - 在 `DEFAULTS` 新增 3 个配置项：
     ```js
     minimapEnabled: true,          // 总开关
     minimapMinTurns: 3,            // 达到多少轮自动显示刻度条（设为 1 表示始终显示）
     minimapDefaultExpanded: false, // 是否默认展开
     ```
   - 在 `options.html` / `options.js` 的「界面与交互」区增加对应开关与阈值设置；监听 `chrome.storage.onChanged` 实时生效，无需刷新聊天页。
4. **生命周期与消息桥接**
   - [manifest.json](file:///d:/coding/github_self/ChatSavor/chrome-extension/manifest.json)：
     - 在 `content_scripts[0].js` 中按顺序注入 `src/lib/minimap-store.js` 和 `src/content/chat-minimap.js`（位于 `multi-qa-model.js` 之后、`platform-base.js` 之前）；
     - 在 `commands` 中新增 `toggle-minimap`（建议快捷键 `Alt+Shift+O`）。
   - [bridge.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/content/bridge.js)：
     - `register(adapter)` 时通知 `ChatSavorMinimap.attach(adapter)`；
     - 支持 `TOGGLE_MINIMAP` 指令（供 Popup 按钮与全局快捷键调用）；
     - `dispose()` / 切出激活路由（如 `x.com/home`）时自动卸载 Minimap，避免残留。
   - [popup/popup.html](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/popup/popup.html) & [controller.js](file:///d:/coding/github_self/ChatSavor/chrome-extension/src/popup/controller.js)：新增「展开/收起对话大纲」快捷按钮。

### 3. 核心数据流与性能控制

```mermaid
flowchart LR
  A["活跃平台 Adapter<br/>(getTurns / getResponses)"] --> B["ChatSavorMinimap<br/>节流同步 (800ms)"]
  B --> C["ChatSavorMultiQAModel<br/>buildQAItems() + extractHeadings()"]
  C --> D["增量对比 items 指纹<br/>无变化则跳过重绘"]
  D --> E["Shadow DOM 渲染<br/>Rail 刻度条 / Drawer 大纲"]
  E --> F["IntersectionObserver<br/>实时更新当前阅读轮次"]
  E --> G["用户点击导出/复制"]
  G --> H["applyRedaction() →<br/>Preview / Copy / Vault"]
```

- **零卡顿保障**：
  - 流式输出期间，每 800ms 最多做一次轻量增量 diff（仅比较 `items.length` 与末轮摘要/特征变化），避免高频 DOM 抖动导致大纲闪烁或丢失滚动位置；
  - `IntersectionObserver` 仅观测每个轮次的主容器节点，并采用 `rootMargin: '-15% 0px -65% 0px'` 精准判定“当前正在读哪一轮”，避免监听高频率 `scroll` 事件；
  - 大纲卡片 DOM 节点复用（按 `item.id` diff 更新状态类，不整表 `innerHTML = ''` 重建），百轮长对话依然流畅。

---

## 五、隐私与安全边界

1. **只存哈希，不存正文**：`minimap-store.js` 持久化星标状态时，Key 为 `djb2(origin + pathname)`，Value 仅存轮次短指纹数组（如 `["u:a3f91c:42"]`），不写入任何提问或回复原文。
2. **全量脱敏一致**：从大纲直接触发「复制 MD」「存本地库」「拆分 ZIP」时，必须走 `ChatSavorCore.applyRedaction()`，与弹窗导出保持一致的隐私保护。
3. **严格 XSS 防护**：大纲内所有提问摘要、子标题、搜索高亮均使用 `textContent` 与安全的 DOM 节点切分构建，严禁对页面提取文本使用 `innerHTML`。
4. **打印/截图纯净**：在 Shadow DOM 宿主样式中加入 `@media print { :host { display: none !important; } }`，防止用户直接用浏览器打印原页面时把悬浮大纲印出来。

---

## 六、边界场景与防坑清单

| 场景 | 预期行为 |
|---|---|
| 新对话 / 仅 1–2 轮对话 | 小于 `minimapMinTurns`（默认 3）时默认隐藏，不打扰短对话；用户按 `Alt+Shift+O` 或从 Popup 手动呼出时强制显示。 |
| 非对话页（如 `x.com/home`、ChatGPT 设置页） | Adapter `isActiveRoute()` 为 `false` 或 `items.length === 0` 时自动隐藏并清理 Observer。 |
| SPA 切换对话（ChatGPT/Claude/Gemini 侧栏切换历史） | 监听 `location.href` 变化，立即清空选中态与搜索词，重新加载新对话的星标状态并重建大纲。 |
| 窄屏窗口（`window.innerWidth < 900`） | 自动隐藏刻度条或仅保留角落极小触发点，避免遮挡正文阅读区。 |
| 右侧存在 Artifact / Canvas / Sources 面板 | 动态检测可见右侧面板宽度，自动左移避让或退化为右上角折叠入口。 |
| 目标轮次被原页面动态卸载（虚拟滚动） | 点击跳转时检查 `element.isConnected`；若已脱离 DOM，友好提示并引导点击「扫描历史轮次」。 |
| 扩展热重载 / 重新连接 | `ChatSavorMinimap.dispose()` 彻底移除旧宿主节点、断开 `IntersectionObserver` 与 `ResizeObserver`、解绑事件监听，杜绝双大纲叠层。 |

---

## 七、分阶段实施与验收计划

### Phase 1：MVP 核心闭环（预计 1–2 天）
- 实现 `src/lib/minimap-store.js` 与 `src/content/chat-minimap.js`；
- 完成「极简刻度条态 + 展开大纲态」、平滑定位 + 目标闪烁高亮、`IntersectionObserver` 实时追踪、搜索与结构芯片筛选、本地星标持久化；
- 完成 `dom.js` / `platform-base.js` 隔离排除、`prefs-store.js` 配置接入、`bridge.js` 挂载与 SPA 路由切换清理。

### Phase 2：导出联动与深阅读增强（预计 1 天）
- 接入大纲内多选（含 `Shift` 连选）与快捷操作条（预览合并 / 复制 MD / 存本地库，全程走脱敏）；
- 实现单条长回复内部 `H2/H3` 二级子大纲展开与小节跳转；
- 接入 `ChatSavorIncremental` 标记「NEW 新增轮次」；
- 完善右侧 Artifact/Canvas 面板自动避让、拖拽停靠位置记忆与中英双语 i18n 文案。

### Phase 3：测试与发布验收
- 新增 `tests/chat-minimap.test.cjs`，重点覆盖：
  1. 轮次少于阈值自动隐藏、达到阈值自动挂载；
  2. 点击大纲项定位并高亮目标、展开回复子标题跳转；
  3. 搜索过滤、结构筛选芯片（代码/公式/表格）、星标持久化与刷新恢复；
  4. 大纲多选导出走脱敏管线；
  5. `.ai-saver-minimap-host` 完全被 `ChatSavorDOM` 与 Markdown 提取排除；
  6. SPA 路由切换与热重载无重复宿主、无内存泄漏。
- 全量 `npm test` 0 失败，手工在 ChatGPT / DeepSeek / Claude / 豆包 / Gemini 实测通过。
