# ChatSavor

AI 对话内容提取与转换工具 Chrome 扩展插件（Manifest V3，零构建，100% 本地离线运行）。

把 ChatGPT、Claude、DeepSeek、NotebookLM、Open WebUI 等 15 个 AI 平台的回复，高保真导出为 Markdown / Word(.docx) / PDF / LaTeX(.tex) / 单文件 HTML / 离线含图 ZIP / EPUB 3.0 / 原生可编辑 PowerPoint(.pptx) / 离线幻灯片 / Logseq 大纲 / 公众号无损排版 / 知乎·掘金·CSDN 分发与 X Thread / Anki `.tsv` / 离线学习周报·月报 / 工程文档（`ADR`/`ISSUE`/`PR_SUMMARY`/`CONTEXT`）与 `.patch` Diff / 结构化 JSON / 高清长图卡片，内置 Chat Minimap、划词高亮精华、Side Panel 伴随式知识篮与多模型横向对比、每日回顾、跨平台上下文接力、离线 `.chatsavor.json` 生态包、团队脱敏合规审计及 Chrome / Edge / Firefox 三端发布打包。

单条回复与最新回复支持可选的 **「包含提问（Include Question）」**：自动配对用户提问，以问题卡片、章节标题或极简引用呈现，完整保留问答上下文；默认关闭。多问答工作台支持逐条勾选、元信息筛选、Shift 区间选择与批量直写本地库。

当前版本：**v3.15.0** · 测试基线：**609/609 通过**（0 fail / 0 skipped）

---

## 项目结构

```
ChatSavor/
├── README.md                 # 项目说明（含完整使用指南）
├── USER_USE.md               # 详细使用指南（独立文件，内容同步嵌入 README）
├── .gitignore                # Git 忽略配置
├── plan/                     # 重构、BUG 修复与功能升级执行规范
│   ├── ChatSavor重构与功能扩展计划.md
│   ├── ChatSavor_BUG修复清单.md
│   ├── ChatSavor_豆包修复与PDF水印方案.md
│   ├── ChatSavor_PDF排版与ChatGPT图表交互修复方案.md
│   ├── ChatSavor_学术公式与离线长图导出升级方案.md
│   ├── ChatSavor_长图卡片清晰度与比例修复方案.md
│   ├── ChatSavor_全局UI视觉与交互体验升级方案.md
│   ├── ChatSavor_Word导出图片公式与排版深度修复方案.md
│   ├── ChatSavor_提问纳入与问答排版方案.md
│   ├── ChatSavor_六大能力扩展与生态升级方案.md
│   ├── ChatSavor_v2.1.0_质感跃升与工作流闭环方案.md
│   ├── ChatSavor_v2.2.0_智能知识库与平台深化方案.md
│   ├── ChatSavor_v2.4.0_工程收口与跨浏览器开放生态方案.md
│   ├── ChatSavor_v2.5.0_开发者工程工作流与稳定性增强方案.md
│   ├── ChatSavor_v2.6.0_分发工坊与记忆闭环方案.md
│   └── ChatSavor_v3.0.0_跨浏览器与全生态工作台方案.md
├── chrome-extension/         # Chrome 扩展主目录
│   ├── manifest.json         # MV3 配置（15 平台匹配 + 命令/右键菜单 + 中英 i18n + 可选外链图权限）
│   ├── _locales/             # 中英双语资源（zh_CN / en）
│   ├── package.json          # NPM 脚本与开发依赖
│   ├── scripts/              # 版本同步 / 公式库打包 / 商店发布包打包脚本（pack-release.cjs）
│   ├── assets/               # 扩展图标（16/48/128 PNG + SVG 源）
│   ├── tests/                # node:test + jsdom 回归测试（609 项）
│   └── src/
│       ├── background.js     # Service Worker（打印页、外链图抓取、本地库写盘、标签页恢复、快捷键与右键菜单）
│       ├── connection.js     # 多 Frame 探测与连接逻辑
│       ├── content/          # 内容脚本（平台基类、桥接、Markdown 引擎、偏好存储、导出调度、通用扫描器）
│       │   ├── prefs-store.js           # 跨源偏好缓存与同步
│       │   ├── export-runner.js         # HTML / PDF / DOCX / Blob 导出调度
│       │   ├── scroll-collector.js      # 虚拟滚动长对话分段采集助手
│       │   ├── chat-minimap.js          # 页内悬浮对话导航大纲
│       │   ├── highlighter.js           # 划词高亮批注与精华导出
│       │   ├── handoff-receiver.js      # 跨平台上下文接力接收预填
│       │   ├── structured-extractor.js  # 代码块 / 表格提取与 JSON-L 导出
│       │   ├── rule-picker.js           # 可视化站点规则拾取器
│       │   └── platforms/               # 15 个平台专用适配器（含 NotebookLM / Open WebUI）
│       ├── lib/              # 离线库（zip / omml / docx-builder / pptx-builder / wechat-formatter / latex-builder / card-image / epub-builder / slides-builder / handoff-builder / basket-store / compare-report-builder / minimap-store / highlight-store / history-db / local-search / research-enhancer / logseq-builder / redactor / eco-pack / browser-compat / lazy-loader / dev-hub / social-formatter / anki-builder / digest-report / platform-health / template-engine / export-presets / syntax-highlight / incremental-tracker / i18n / katex / marked / turndown / pdf / fs-vault）
│       ├── sidepanel/        # 伴随式知识篮与多模型横向对比侧边栏
│       ├── popup/            # 扩展弹窗（状态灯 + 快捷操作 + 匿名健康诊断 + 规则拾取）
│       ├── options/          # 设置、模板、多本地库、生态包（.chatsavor.json）与离线知识库
│       └── export/           # 打印页与本地库授权写入页
```

## 目录说明

| 目录/文件 | 说明 |
|-----------|------|
| `plan/` | 产品需求、重构与修复执行规范 |
| `chrome-extension/` | Chrome 扩展全部代码 |
| `chrome-extension/src/content/` | Content Script，注入 AI 聊天页执行 |
| `chrome-extension/src/lib/` | 零依赖离线库，无构建工具直接引用 |
| `chrome-extension/src/popup/` | 工具栏弹窗 UI |
| `chrome-extension/src/options/` | 设置、模板、多本地库与离线知识库中心 |
| `chrome-extension/src/export/` | PDF 打印工作台与本地库授权页 |
| `chrome-extension/tests/` | JSDOM 真行为回归测试 |

## 核心特性

- **v3.15.0 新增：历史列表多维度排序与已选字数/阅读时长统计**：
  - 筛选栏新增 `#historySort`（最新优先 / 最早优先 / 字数最多 / 标题序）；
  - 合集栏实时显示 `已勾选 N 条 · X 字（约 Y 分钟）`，方便导出口播稿/EPUB/合集前评估体量。
- **v3.14.0 新增：Excel 友好 CSV 导出与一键反选**：
  - 合集操作栏新增 `#collectionCsv`（RFC 4180 转义 + UTF-8 BOM，Excel 双击打开无中文乱码）；
  - 新增 `#collectionInvert`（反选当前筛选结果），与「全选当前」「清空勾选」构成完整选择工具组。
- **v3.13.0 新增：JSONL 语料导出与批量移除标签**：
  - 合集操作栏新增 `#collectionJsonl`（导出 `.jsonl`，每行一条结构化记录，便于 RAG / 评测集 / 脚本处理）；
  - 新增 `#collectionRemoveTag`（基于内置 `openInlinePrompt`，无原生弹窗），支持批量移除指定标签。
- **v3.12.0 新增（600 项测试里程碑）：消化状态联动筛选与安全批量删除**：
  - `#ragReadStatusFilter` 切换时实时过滤主历史列表，总体掌握度徽章保持全量统计；
  - 合集栏新增 `#collectionDelete` 二段式安全确认按钮（无原生 `window.confirm()`），4 秒自动复原防误删。
- **v3.11.0 新增：单条可点击消化状态徽章、进度常显与批量加标签**：
  - 每条历史卡片展示可点击的 `.history-status-badge`（待读 → 消化中 → 已掌握循环切换），`renderHistory()` 自动刷新 `#readProgressBadge`；
  - 合集栏新增 `#collectionAddTag`（基于内置 `openInlinePrompt`，无原生弹窗），支持批量追加并去重合并标签。
- **v3.10.0 新增：知识库批量消化状态标记与合集 Anki/RIS 导出**：
  - 合集操作栏新增 `#collectionReadStatus` 下拉，可批量标记为「待读 / 消化中 / 已掌握」并实时刷新掌握度徽章；
  - 新增 `#collectionAnki`（合并导出单一 Anki `.tsv` 牌组）与 `#collectionRis`（跨记录去重导出单一 `.ris` 文献文件）。
- **v3.9.0 新增：知识库单条全格式再导出与批量全选**：
  - 单条记录 `再导出…` 下拉菜单补齐口播稿 `.md`、SRT 字幕、VTT 字幕、Anki 闪卡 `.tsv`、文献引用 `.ris`；
  - 合集操作栏新增「全选当前」按钮（`#collectionSelectAll`），一键勾选筛选结果并联动导出。
- **v3.8.0 新增：知识库合集口播稿、SRT/WebVTT 字幕与章节目录导出**：
  - `script-builder.js` 新增 `formatVttTime` 与 `toVttSubtitles`（标准 `WEBVTT` 格式）；
  - 设置页知识库 `#historyCollectionBar` 新增「按章节 `.md`」「口播稿 `.md`」「SRT 字幕」「VTT 字幕」四个一键导出按钮，直接打通 `chapter-splitter.js` 与 `script-builder.js` 全链路闭环。
- **v3.7.0 新增：口播稿/SRT 字幕导出与双向回链面板 UI**：
  - `src/lib/script-builder.js`：纯本地将多轮对话转换为双人口播稿（Markdown）与按语速生成时间轴的标准 `.srt` 字幕/提词文件
  - 设置中心知识库新增 **`回链总览`** 按钮，直接展示全部笔记的出链与反向引用汇总（闭环 v3.6.0 `buildBacklinksIndex`）
- **v3.6.0 新增：长对话话题自动分章与双向引用回链索引**：
  - `src/lib/chapter-splitter.js`：纯本地启发式检测显式话题切换词与词频相似度骤降，自动将长对话划分为带目录的逻辑章节
  - `knowledge-graph.js` 新增 `buildBacklinksIndex()`：扫描全部历史笔记中的 `[[...]]` 双链（跳过代码块），生成 `outgoing` 出链与 `incoming` 反向引用索引
- **v3.5.0 新增：对话演进时间线、消化状态筛选与规则分享 UI**：
  - `src/lib/timeline-diff.js`：按主题串联历史对话并计算相邻版本行级增删要点，生成演进时间线 Markdown
  - 设置中心知识库接入 `readStatus` 消化状态筛选（`待读` / `消化中` / `已掌握`）与 **`演进时间线`** 按钮
  - 设置中心生态包规则明细为自定义站点规则新增 **`分享`** 按钮，一键导出 `.chatsavor.json` 单条规则包
- **v3.4.0 新增：20 平台里程碑（纳米 AI 搜索）、品牌矢量 Logo 统一与规则热分享**：
  - 新增第 20 个平台专用适配器：**纳米 AI 搜索（`n.cn`）**（多模型聚合，完美搭配 Side Panel 横向对比）
  - 重绘 `chrome-extension/assets/icon.svg` 与 `docs/assets/icon.svg`，与新版 Nano Banana 图标视觉完全一致
  - `rule-picker.js` 新增 `exportRuleAsPack()`，可将单条站点规则一键导出为标准 `.chatsavor.json` 片段用于社区热分享
- **v3.3.0 新增：万能快捷键、Minimap 导出星标、纯本地 BM25 检索与 ima.copilot 适配（19 平台）**：
  - 自定义 `Alt+Shift+S` 快捷动作（`打开预览` / `直接纯净复制` / `静默写入本地库` / `收入知识篮`）
  - Chat Minimap 底栏直达 **`导出星标`** 按钮，一键触发 `EXPORT_STARRED`
  - `src/lib/local-rag.js`：纯本地 BM25 自然语言检索 + 命中片段高亮 + 知识消化进度（`unread` / `learning` / `mastered`），已接入设置中心知识库
  - 新增腾讯 **ima.copilot（`ima.qq.com`）** 专用适配器（18 → 19 平台）
- **v3.2.0 新增：黄金四件套高频实用增强**：
  - `src/lib/clean-copy.js`：**去水纯净复制**（自动剔除 AI 开头寒暄、结尾追问套话与多余空行，严格保护代码块）+ **Notion / 飞书文档 / 语雀** 笔记软件复制适配预设（已接入工作台）
  - **仅导出 Minimap 星标轮次**（`EXPORT_STARRED`）：边聊边标星，一键汇总导出精华稿
  - **一键抓取全部 AI 标签页进知识篮**（`CHATSAVOR_BASKET_CAPTURE_ALL`）：Side Panel 新增「抓全部」按钮，批量收集当前窗口所有受支持 AI 标签页最新回复
- **v3.1.0 新增：v3.0 全链路 UI 闭环、国内平台扩容（18 平台）与 E2E 冒烟骨架**：
  - 新增 3 个国内平台专用适配器：**秘塔 AI 搜索**（`metaso.cn`）、**文心一言**（`yiyan.baidu.com`）、**知乎直答**（`zhida.zhihu.com`），均含 `stopSelectors` 与最小夹具测试
  - `auto-rules.js` 接入设置中心（载入示例/启停/删除/试跑命中）与工作台命中提示；`scholar-tools.js` 接入工作台（公式预检、`.ris`）与 Side Panel（引用交叉核验）
  - `local-ai.js` 接入工作台（`AI 标题`，仅开启时显示且走脱敏）与 Side Panel（`AI 裁判`，不覆盖手写结论）；`knowledge-graph.js` 接入工作台 `双链建议` 与图谱平台筛选
  - 新增独立 Playwright 冒烟脚本 `chrome-extension/tests/e2e/smoke-playwright.cjs`（不拖慢 `npm test`）
- **v3.0.0 新增：本地智能引擎、离线知识网络、声明式自动化规则与学术核验工具**：
  - `src/lib/auto-rules.js`：纯声明式导出自动化规则引擎（`when/then`、`priority` 降序合并、OR 动作语义、历史记录试跑 `simulateRules`、与 `.chatsavor.json` 生态包互通，内置示例默认关闭）
  - `src/lib/knowledge-graph.js`：相关历史推荐（`findRelatedNotes`）、非破坏性双链建议（`suggestWikilinks`）、纯原生 SVG 离线知识图谱（`renderGraphSvg`，零第三方图库，已接入设置中心预览）
  - `src/lib/local-ai.js`：严格 Opt-In（默认关闭、零网络请求）本地 AI 引擎，适配本机 Ollama / LM Studio / Chrome Prompt API，仅允许 `127.0.0.1` / `localhost` / `[::1]`，断连超时静默降级；支持智能标题、三句话摘要+标签、TL;DR 行动项与多模型对比裁判
  - `src/lib/scholar-tools.js`：导出前公式预检器（`preflightMath`）、Zotero/EndNote 兼容 `.ris` / `CSL-JSON` 引用导出、多模型引用交叉核验矩阵（共识/孤立来源）
- **v2.8.0 新增：界面减负、生态包规则可视化管理与稳定性收口**：
  - Side Panel 窄栏导出区瘦身：主栏保留 4 个高频按钮（`复制报告` / `.md` / `长图` / `存本地库`），其余低频导出与分发收进「更多导出与分发 ▾」折叠区
  - 设置中心新增「已生效的生态包规则明细」面板，支持逐条查看与删除团队脱敏合规规则及自定义站点规则
  - 移除全部原生 `window.prompt()`（改用页内无阻塞输入条）、统一 6 个浮动宿主 `z-index` 层级、补齐 6 个平台适配器 `stopSelectors` 防提前注入
  - 新增 `www.qianwen.com` 真实 DOM 适配、一键「采样结构」诊断工具、新版 Nano Banana Logo 与弹窗 2×2 底部重排
- **v2.7.0 新增：全链路 UI 闭环、按需注入瘦身与真实点击门禁**：
  - 工作台紧邻公众号入口接入 `知乎 / 掘金 / CSDN / X Thread`；Thread 面板提供总条数、`weight/280` 徽标、超长代码块橙色提醒、单条与全部复制，Side Panel 同步提供分发入口
  - Anki Basic / Cloze `.tsv` 打通单条 / 整场 / 多问答筛选 / 划词高亮精华；设置中心新增 7/30 天周报与月报，Side Panel 新增本地「每日回顾」随机回顾、换一批、复制与入篮
  - `lazy-loader.js` + 后台白名单真正启用，11 个重型/低频导出器迁出常驻列表（当前 **55 个核心常驻脚本**），并发去重、成功缓存、失败重试与中文 `copyStatus` 降级提示
  - 多问答选中条目共含至少 2 段代码时支持「打包最新代码工程 (.zip)」；新增 `v27-ui-wiring.test.cjs` 真实 DOM 点击与 Blob 内容回归
- **v2.6.0：多平台分发、Anki 与离线学习报告基础库**：
  - `src/lib/social-formatter.js`：知乎 / 掘金 / CSDN 排版适配（外链脚注、标题降级、主题元数据）+ X / Twitter Thread 280 加权字符自动拆条与 `1/N` 编号
  - `src/lib/anki-builder.js`：将 Q&A 或划词高亮批注导出为 Anki 可导入 `.tsv`（Basic 问答卡 / Cloze 完形填空卡、LaTeX 定界符自动转换且跳过代码块）
  - `src/lib/digest-report.js`：基于本地历史记录纯离线聚合周报/月报（平台分布、高频主题词、常用代码语言、星标精选）
- **v2.5.0 新增：开发者工程 Hub & 平台适配匿名健康诊断（已接入 UI）**：
  - `src/lib/dev-hub.js`：接入工作台「代码」标签页——实时 **Token 构成徽标**、多轮代码演进合并与目录树、检测到修订变化时显示 **「导出变更 .patch」**、以及 **`CONTEXT.md` / `ADR.md` / `ISSUE.md` / `PR_SUMMARY.md`** 一键导出
  - `src/lib/platform-health.js`：接入弹窗「复制诊断」（`report.health`），输出匿名健康评级、统计数量与排查建议（零正文/URL 查询泄漏）
- **v2.4.0 新增：跨浏览器能力抽象与三端打包、离线 `.chatsavor.json` 生态包与脱敏合规审计（已接入 UI）**：
  - `src/lib/browser-compat.js` 统一封装 Chrome/Edge/Firefox 能力检测与 `File System Access API` 降级策略，`npm run pack:release -- --target=all` 一键输出 Chrome / Edge / Firefox 三端 MV3 发布包
  - `src/lib/eco-pack.js` 声明式 `.chatsavor.json` 离线生态包（站点规则 / 模板 / 主题 / 团队脱敏策略），严格 Schema 校验与防 ReDoS，内置 4 套开箱即用预设包；已接入设置中心导入/导出与一键应用
  - `src/lib/redactor.js` 的 `policyRules` 团队合规规则已接入 `core.js` 全导出链路；工作台新增 **「脱敏审计 .md」** 按钮（仅输出规则名与命中次数，零敏感原文泄漏）
  - `src/lib/lazy-loader.js` 与 `background.js` `CHATSAVOR_INJECT_MODULES` 白名单按需注入基础设施
- **v2.3.0 新增：公众号无损排版复制 & 原生可编辑 `.pptx` & 跨平台上下文接力**：
  - 微信公众号一键无损排版复制（3 套主题、全量 CSS 内联、代码高亮 token 内联、公式兼容、外链转文末脚注）
  - 纯本地原生可编辑 PowerPoint（`.pptx`，16:9 OOXML、封面/章节拆页/溢出续页、原生表格、代码块、图片嵌入、3 套主题）
  - 跨平台上下文接力（4 种打包策略、Token 估算、强制脱敏、一次性会话令牌跨标签页预填输入框、绝不自动发送、10 大平台适配）
- **页内对话导航大纲（Chat Minimap）& 划词高亮批注 & Side Panel 伴随式知识篮**：支持 Rail/Drawer/多选直出、三色划词高亮与精华导出、跨标签页多模型横向对比与专题合集
- **15 平台专用适配器**（含 NotebookLM、Open WebUI/LobeChat）+ Poe 内置通用规则 + 可视化自定义站点拾取器
- **离线代码语法高亮 & Mermaid/Canvas 保真**：零依赖多语言词法高亮（预览/长图/PDF/HTML/幻灯片）、Mermaid 源码/SVG 无损捕获、Claude Artifact / Gemini Canvas 侧边栏联动提取
- **工作台闭环与增量续导**：工作台就地切换导出预设与多本地库 Profile、胶囊快捷动作自定义、长对话增量续导（`仅新增` 芯片）、知识库行内编辑与多格式再导出
- **离线知识库 2.0**：本地中文二元分词 + 英文词干倒排索引、按代码语言/公式/图片多维筛选、Obsidian `[[双链]]` MOC 主题索引自动生成、重复快照一键清理与行级 Diff
- **Deep Research 增强 & Logseq 大纲导出**：一键插入自动目录（TOC）、BibTeX / APA / IEEE 学术引用导出、虚拟滚动分段采集助手、Logseq 原生块级缩进大纲（`.logseq.md`）
- **长图 & PDF 主题工坊**：自定义长图字体/字号/圆角/渐变与 JSON 主题包导入导出；PDF 打印页支持双栏学术排版、三档页边距与学术封面页
- **中英双语（i18n）与商店打包**：内置 `_locales/{zh_CN,en}` 双语界面与 `npm run pack:release` 一键纯净发布包
- **六种提取方式**：单条回复、最新回复、整场对话、页内多选、多问答批量、划词兜底（含右键菜单与全局快捷键）
- **提问与回答一起保存**：单条 / 最新回复可选包含对应用户提问，支持 `callout` / `heading` / `quote` 三种排版；实时开关、编辑保护与长提问预览折叠
- **高保真公式**：LaTeX 源码还原 + Word 原生可编辑公式（OMML）+ 单条复制
- **多格式导出**：`.md` / `.pdf`（矢量水印 + 三模式页脚 + 双栏学术封面）/ `.docx`（原生 OMML + 图片嵌入）/ `.pptx`（16:9 原生可编辑）/ `.tex`（Overleaf）/ `.html` / `.zip`（离线含图）/ `.epub`（EPUB 3.0）/ `.slides.html`（离线幻灯片）/ `.logseq.md`（块级大纲）/ `.patch`（统一 Diff）/ `CONTEXT/ADR/ISSUE/PR` 工程文档 / `.audit.md`（脱敏审计）/ `.json` / `.jsonl` / 微信公众号无损排版 / 3 主题高清长图
- **模板化知识库**：文件名与 Frontmatter 模板（Obsidian / Logseq / Hugo / 自定义）、Daily Note 追加、多本地库 Profile、三套导出预设
- **结构化提取**：代码块按语言推断文件名并整包 ZIP、表格导出 CSV / TSV，标签页实时计数
- **离线知识库**：IndexedDB 历史库（自动迁移与降级回退）、关键词 / 平台 / 星标 / 标签筛选、跨对话合集导出、全量备份恢复
- **隐私脱敏**：本地正则脱敏引擎，密钥 / 邮箱 / 手机号 / IP / 身份证 / 自定义词，可逆开关与命中徽标
- **现代 UI**：页内双联胶囊、两层导出工作台、浅/深色自适应、宽屏模式、快捷键
- **隐私安全**：全链路净化 XSS 与严格 XHTML 序列化、诊断脱敏、零外部请求

## 安装

1. 打开 `chrome://extensions/`，开启右上角 **开发者模式**；
2. 点击 **加载已解压的扩展程序**，选择 `chrome-extension` 文件夹；
3. 工具栏出现 ChatSavor 图标即可使用。

更新源码后，在 `chrome://extensions/` 点击扩展卡片的 **重新加载**。

## 开发

```bash
cd chrome-extension
npm ci
npm test                  # 609 项全量回归
npm run check:version     # 版本一致性校验（含 README / USER_USE / docs 官网）
npm run sync:version      # 同步版本号
npm run pack:release -- --target=all  # 生成 Chrome / Edge / Firefox 三端纯净发布包
npm run vendor:math       # 同步公式库
```

浏览器加载扩展不需要开发依赖。

也可在仓库根目录执行 `npm --prefix chrome-extension test`。除既有的 `include-question.test.cjs`（提问配对、三种排版、弹窗交互、各导出端与偏好读写）外，六大能力各有专项回归：`multi-qa-ext.test.cjs`（含图拆分 ZIP、批量写库、Shift 区间、筛选芯片）、`templates-and-vault.test.cjs`（文件名 / Frontmatter 模板、追加模式、多本地库、预设）、`structured-and-picker.test.cjs`（代码与表格提取、JSON / JSONL、规则拾取器）、`epub-slides-card.test.cjs`（EPUB 结构、离线幻灯片、长图比例预设）、`history-kb.test.cjs`（IndexedDB 历史库、合集导出、备份恢复）、`redactor-and-shortcuts.test.cjs`（脱敏引擎、可逆开关、快捷键与右键菜单）、`chat-minimap.test.cjs`（对话导航大纲）、`highlighter.test.cjs`（划词高亮批注与精华）、`sidepanel-basket.test.cjs`（知识篮与多模型对比）、`wechat-and-pptx.test.cjs`（公众号排版与原生 PPTX）、`handoff.test.cjs`（跨平台上下文接力）、`v24-browser-compat-and-pack.test.cjs`（跨浏览器兼容与三端打包）、`v24-eco-pack-and-audit.test.cjs`（生态包与脱敏审计）、`v25-dev-hub-and-health.test.cjs`（开发者工程 Hub 与匿名健康诊断）、`v27-ui-wiring.test.cjs`（分发 / Thread / Anki / 学习报告真实点击、懒加载与多问答代码工程）。

---

# 完整使用指南

> 以下内容与仓库根目录的 `USER_USE.md` 完全一致（同步嵌入）。

<!-- USER_USE_EMBED_START -->
# ChatSavor 使用指南（USER_USE.md）

> 适用版本：v3.15.0 · 零构建 Manifest V3 扩展 · 100% 本地离线运行，不依赖任何外部 CDN 或联网 API。

本指南覆盖从安装、日常使用到全部导出格式、多平台分发与 X Thread、Anki 闪卡、离线周报/月报与每日回顾、多问答工作台、Chat Minimap、划词高亮精华、Side Panel 伴随式知识篮与多模型横向对比、公众号无损排版、原生 PPTX、跨平台上下文接力、模板与本地库、离线生态包（`.chatsavor.json`）、隐私脱敏审计与故障排查的完整操作流程。

---

## 目录

1. [它是什么](#1-它是什么)
2. [安装与更新](#2-安装与更新)
3. [快速开始：3 步导出一条回复](#3-快速开始3-步导出一条回复)
4. [支持的平台](#4-支持的平台)
5. [六种内容提取方式](#5-六种内容提取方式)
6. [页内胶囊按钮](#6-页内胶囊按钮)
7. [预览与导出工作台](#7-预览与导出工作台)
8. [多问答工作台](#8-多问答工作台)
9. [全部导出格式详解](#9-全部导出格式详解)
10. [结构化提取：代码与表格](#10-结构化提取代码与表格)
11. [EPUB、离线幻灯片与长图卡片](#11-epub离线幻灯片与长图卡片)
12. [复制与知识库工作流](#12-复制与知识库工作流)
13. [设置中心（Options）](#13-设置中心options)
14. [模板、写入模式与多本地库](#14-模板写入模式与多本地库)
15. [导出预设](#15-导出预设)
16. [离线知识库与备份恢复](#16-离线知识库与备份恢复)
17. [隐私脱敏](#17-隐私脱敏)
18. [快捷键与交互](#18-快捷键与交互)
19. [隐私与安全](#19-隐私与安全)
20. [故障排查](#20-故障排查)
21. [开发者命令](#21-开发者命令)

---

## 1. 它是什么

ChatSavor 是一款把 AI 对话内容高质量导出为 Markdown、Word、PDF、LaTeX、离线网页、EPUB 电子书、离线幻灯片与高清长图的 Chrome 扩展。它解决四类痛点：

- **保真**：数学公式还原为可编辑的 LaTeX / Word 原生公式（OMML），表格、代码块、矢量图表、交互卡片都能结构化保留；
- **多格式**：一次点击可选 6 种文档格式 + 单文件离线 HTML + 离线含图 ZIP + EPUB 3.0 + 单文件幻灯片 + 3 主题高清长图；
- **可编程**：文件名与 Frontmatter 支持模板变量，本地库支持 Daily Note 追加与多库切换，导出预设一键切换整套排版；
- **离线**：所有转换、渲染、打包、公式转换、脱敏与历史检索均在本地完成，无外部网络请求。

---

## 2. 安装与更新

1. 打开 Chrome，访问 `chrome://extensions/`；
2. 开启右上角 **开发者模式**；
3. 点击 **加载已解压的扩展程序**，选择仓库中的 `chrome-extension` 文件夹；
4. 工具栏出现 ChatSavor 图标即安装成功。

**更新**：源码变动后，在 `chrome://extensions/` 点击 ChatSavor 卡片的 **重新加载**。自 2.0.4 起，扩展升级会自动重新连接已打开的受支持标签页，通常无需手动刷新网页。仅修改磁盘文件不会更新已在运行的页面脚本。

> 仓库中的 `.crx` 是独立安装包，不会随源码自动更新；测试最新修复请始终加载 `chrome-extension` 文件夹。

---

## 3. 快速开始：3 步导出一条回复

1. 打开任意受支持平台的对话页面（见下表），等待 AI 回复生成完毕；
2. 约 2–4 秒后，回复末尾出现**双联胶囊按钮**（`导出 / 预览` + `复制 MD`）：
   - 点 `复制 MD` → 一键把该条回复以 Markdown 复制到剪贴板，按偏好附带用户提问和 Frontmatter；
   - 点 `导出 / 预览` → 打开工作台，选择格式与主题；需要保留问题上下文时，勾选顶部的 `包含提问`（默认关闭）；
3. 在工作台底部选择导出格式，或复制 Markdown / 富文本。

---

## 4. 支持的平台

内置 **15 个专用适配器** + Poe 内置通用规则 + 可视化自定义站点拾取器：

| 类别 | 平台 |
|---|---|
| 海外 | ChatGPT（`chatgpt.com` / `chat.openai.com`，含新版列表布局）、Claude（含侧边栏 Artifact 联动提取）、Gemini（含 Canvas 侧边栏联动提取）、Google AI Studio、NotebookLM、Perplexity、Grok（`grok.com` 及 `x.com/i/grok` 的 SPA 路由）、Poe |
| 国内 / 自建 | DeepSeek、豆包、Kimi、腾讯元宝、智谱清言（ChatGLM）、通义千问（Tongyi）、Qwen、Open WebUI / LobeChat（零配置自动识别） |

其他站点有两条路可走：

- **可视化规则拾取器**（推荐）：弹窗点 `站点规则拾取`，在网页上点一下 AI 回复区域，再点提问区域或选择跳过，扩展自动生成语义化选择器并立即启用；
- **自定义站点规则**（JSON）：在设置中心手写 `hostPattern` 与 CSS 选择器，由通用扫描器识别。

---

## 5. 六种内容提取方式

| 方式 | 入口 | 适用场景 |
|---|---|---|
| 单条回复 | 回复末尾胶囊按钮 | 导出某一条回答，可选包含对应用户提问 |
| 最新回复 | 工具栏弹窗 `转换最新回复`，或快捷键 `Alt+Shift+S` | 快速抓取最后一条回答，可选包含对应用户提问 |
| 整场对话 | 弹窗 `导出整场对话` | 多轮问答一次性导出，自动标注 `👤 User` / `🤖 Assistant`，并把回答中的参考链接汇总为文末脚注 `[^n]` |
| 多选回复 | 弹窗 `多选回复导出` | 勾选若干条后按文档顺序合并；支持 `全选` / `仅选 AI 回复`，`Esc` 退出 |
| 多问答批量 | 弹窗 `多问答选择导出`，或快捷键 `Alt+Shift+M` | 逐条勾选、按元信息筛选、拆分导出 ZIP 或批量直写本地库（见第 8 节） |
| 划词转换 | 弹窗 `转换选中内容`，或右键菜单 `使用 ChatSavor 转换选中内容` | 页面未识别时的兜底方案 |

---

## 6. 页内胶囊按钮

- 浅色 / 深色双主题自动适配站点；
- `导出 / 预览`：打开工作台；
- `复制 MD`：一键复制 Markdown（成功后显示 `✓ 已复制`）；开启「默认包含用户提问」后，会按所选排版样式附带当前回复对应的提问，再按 Frontmatter 偏好添加元数据头；
- 流式生成时按钮会等文本稳定后出现，避免转换到半截内容；
- 页面重渲染把按钮移除后，下次扫描会自动补回，不会产生重复按钮。

---

## 7. 预览与导出工作台

点 `导出 / 预览` 打开弹窗：

- **顶栏**：标题（普通 / 整场对话 / 多选模式）、字符与轮次统计、隐私脱敏开关与命中徽标、多问答入口、宽屏切换、浅/深色主题切换、关闭；
- **标签页**：`预览` / `Markdown` / `公式 (N)` / `代码 (N)` / `表格 (N)`（后两个仅在内容存在时出现）；
  - `Markdown` 页可直接编辑源码（防抖实时刷新预览、公式、代码与表格列表）；
  - `公式` 页每条公式可单独复制纯 LaTeX（便于粘贴到 Notion 公式块）；
  - `代码` / `表格` 页见第 10 节；
- **思考过程**：若平台含 CoT 深度思考，可切换 `隐藏思考` / `折叠思考` / `Obsidian Callout` 三模式；
- **包含提问拨杆**：单条 / 最新回复成功配对到用户提问时显示，默认关闭；切换后同步更新预览、Markdown 源码、字符统计和公式列表，并保存默认偏好；
- **Frontmatter 拨杆**：控制 `.md` / ZIP / 本地库 / Obsidian 导出是否附带 YAML 元数据头；
- **两层底栏**：
  - 上层：复制 Markdown / 复制富文本 / 发送到 Obsidian / 保存到本地库 + 长图主题与比例胶囊（复制长图 / 下载长图）；
  - 下层：`导出文档` 分组的 6 个格式按钮：`.md` / `.pdf` / `.docx` / `.tex` / `.html` / `.zip (离线含图)`；
- **结构化数据与分发条**：底栏上方提供 `.json` / `.jsonl` / `.epub` / `.slides.html` / `.pptx` / `复制公众号`，以及紧邻公众号控件的 `知乎` / `掘金` / `CSDN` / `X Thread` 分发选择；
- **学术与记忆条**：支持 TOC、引用、Logseq、跨平台接力与 `Anki .tsv`（Basic / Cloze）。

### 7.1 包含用户提问（Include Question）

1. 从回复末尾的 `导出 / 预览` 或工具栏弹窗的 `转换最新回复` 打开工作台；
2. 勾选顶部的 `包含提问`，预览会把当前回答对应的用户提问放在最前面；若同时显示 CoT，阅读顺序固定为 **提问 → 思考过程 → AI 回答**；
3. 复制或选择任意导出格式，即可保存完整问答。此开关会保存为默认偏好，也影响后续的单条回复快捷 `复制 MD`。

在设置中心的「Markdown、思维链与本地知识库」分组中，可设置「默认包含用户提问」与「提问排版样式」，完成后点击 `保存偏好设置`：

| 样式 | Markdown 结构 | 适用场景 |
|---|---|---|
| `callout`（默认） | `> [!question] 提问` + 完整引用内容 + 分隔线 | Obsidian 问题卡片、分享长图和日常问答归档 |
| `heading` | `## 提问` + 提问正文 + 分隔线 + `## 回答` | 长文档、Word / LaTeX 章节整理 |
| `quote` | `> **提问**：…`，多行提问逐行引用 | 简洁笔记与标准 Markdown 引用 |

多行提问中的段落、空行、列表、代码块与公式会保留。手动编辑 Markdown 正文后再切换「包含提问」或 CoT，正文修改会保留，自动生成的提问块与思考块会重新组合，避免重复包裹。

`callout` 样式在预览中显示为带 **Q** 标识的问题卡片。提问超过 360 字符或卡片正文高度超过 200px 时，预览默认折叠，点击 `展开完整提问` / `收起提问` 可切换。折叠只影响弹窗阅读，复制与全部导出始终使用完整内容。

| 入口或情况 | 「包含提问」行为 |
|---|---|
| 单条回复预览 / 最新回复 | 自动配对当前回复之前最近的一条用户提问，显示开关 |
| 页内快捷 `复制 MD` | 按已保存的默认开关和排版样式附带提问 |
| 整场对话 / 多选导出 | 按原有轮次导出，不额外叠加单条提问块或显示开关 |
| 划词转换 | 无明确单轮问答配对，不显示开关 |
| 欢迎语或未识别到前置用户提问 | 不显示开关，直接导出回答 |

### 7.2 多平台分发、X Thread 与 Anki

- 选择 `知乎` / `掘金` / `CSDN` 后点击 `分发`，会按目标平台整理标题与外链并复制 Markdown，按钮短时显示 `✓ 已复制`；所有内容都重新经过当前 `effectiveMd()` 与脱敏规则。
- 选择 `X Thread` 后点击 `分发`，工作台显示 `共 N 条`、每条 `weight/280` 徽标、单条 `复制` 与 `复制全部`。代码块为保持完整可能超过 280 权重，此类条目显示橙色提醒，请拆分后再发布。
- `Anki .tsv` 支持 `Basic 问答卡` 与 `Cloze 填空卡`。单条回复配对到提问时生成 1 张卡；整场、多选与多问答按轮次生成。公式转换为 Anki 可识别的 `\(...\)` / `\[...\]`，代码块中的 `$VAR` 保持不变，TSV 内换行转为 `<br>`。
- 重型导出器首次点击时才通过本地扩展后台按需注入；若页面权限不足，会在工作台状态栏显示中文失败原因，不会静默卡死。Options 与 Side Panel 独立页直接加载所需本地库。

---

## 8. 多问答工作台

弹窗点 `多问答选择导出`（或按 `Alt+Shift+M`）打开全屏工作台，用于批量整理长对话：

- **列表**：每条问答一张卡片，显示序号 `Q<n>`、提问预览、回答摘要、字数，以及 `含思考` / `含公式` / `含代码` / `含图` 徽标；
- **筛选芯片**：`全部` / `已选` / `含思考` / `含公式` / `含代码`，每个芯片带实时计数，与搜索框是**交集**关系；
- **区间勾选**：先点一条，再按住 `Shift` 点另一条，即可选中（或取消）两者之间的全部可见条目——作用于当前筛选结果；
- **排版选项**：是否包含提问、问答样式（问题卡片 / 章节标题 / 引用 / 对话式）、是否编号、是否生成目录、CoT 模式、是否保留引用脚注，改动即时保存为多问答偏好（与单条偏好相互独立，互不覆盖）；
- **导出**：
  - `写入本地库`：按目录结构直接批量写入已授权的本地库（含图片，遵循第 14 节的写入模式）；
  - `拆分导出 ZIP`：每条问答一个 `.md` 文件，外加 `00_目录索引.md`；图片统一落在 `assets/`，同名引用自动去重，只下载一次；
  - `导出 Anki 闪卡 (.tsv)`：仅处理**当前勾选且可见/筛选后的条目**，可选 Basic / Cloze，自动附平台与 `multi-qa` 标签；
  - `打包最新代码工程 (.zip)`：选中条目共含至少 2 段代码块时出现，内含 `00_目录树与变更摘要.md`、`latest/` 每文件最新版及 `patches/` 演进补丁；
  - `预览合并导出`：把选中问答合并成一篇文档后进入常规工作台，可用全部导出格式。

未授予本地库权限时会自动打开授权页，授权后按提示完成写入。

---

## 9. 全部导出格式详解

| 格式 | 说明 |
|---|---|
| `.md` | 纯净 Markdown，可选 YAML Frontmatter（标题、平台、来源、导出时间、标签）；文件名默认 `YYYY-MM-DD_平台_标题.md`，可用模板自定义（见第 14 节） |
| `.pdf` | 扩展独立打印页：`@page { size: A4; margin: 0 }` + 多页重复 `thead/tfoot` 18mm 安全留白，彻底隐藏浏览器自带 `chrome-extension://…` 页脚；可选无页脚 / 来源与时间 / 自定义页脚；支持内联 SVG 矢量水印（无 / 全页斜向平铺 / 右下角标，可调文案与浓度）；自动等待外链图片加载解码后再唤起打印 |
| `.docx` | 零依赖原生 OOXML；多格式原生可编辑公式（`<m:oMath>` / `<m:oMathPara>`）；复杂公式（分式、上下标、根式、∑/∏ 大型运算符、矩阵）结构化；图片光栅化为高清 PNG 嵌入 `word/media/`，表格自适应 9026 dxa、`TableHeader` 表头、代码块底纹、有序/无序列表；含 SVG/WebP/外链图时自动走异步高清嵌入管线 |
| `.tex` | Overleaf 可用：`% !TEX program = xelatex` + `\documentclass[11pt,a4paper]{ctexart}`，自动转义特殊字符并**保留公式源码零破坏**；表格为 `booktabs` + `longtable` 跨页三线表；含非 ASCII 中文的代码块自动用 `verbatim` 环境 |
| `.html` | 单文件离线网页，完整内联排版样式，自动跟随系统浅/深色 |
| `.zip (离线含图)` | Markdown + `assets/` 目录下所有图片的离线归档包；Data URI 本地解码，外链图经后台抓取（失败保留原 URL 不中断），采用 UTF-8 文件名标志位打包，Windows / macOS 中文文件名不乱码 |
| `.epub` | EPUB 3.0 电子书：`mimetype` 首项 STORED 存储、`content.opf` 元数据（UUID / 标题 / 平台 / 语言）、`nav.xhtml` 目录、按分节或 `## ` 标题自动分章、严格 XHTML 章节序列化并剥离脚本 |
| `.slides.html` | 单文件离线幻灯片：自动封面（标题 / 平台 / 日期）+ 每节一页；键盘 `←` `→` `空格` 翻页、`O` 网格总览、`T` 主题切换、`F` 全屏，底部页码与进度条，16:9 自适应，零外部依赖 |
| `.json` / `.jsonl` | 结构化数据：统一 schema（版本 / 导出时间 / 平台 / 标题 / 来源 / 模式 / 每轮问答与引用），`.jsonl` 为每轮一行的流式格式，便于数据管道处理 |
| Anki `.tsv` | Basic / Cloze 闪卡，含 `#separator:tab`、`#html:true` 与标签列；支持单条、整场、多问答筛选结果与划词高亮（默认 Cloze，批注作为提示） |
| 分发 Markdown / X Thread | 知乎 / 掘金 / CSDN 目标排版一键复制；X Thread 按 280 权重拆条、编号、逐条或全部复制 |

开启「包含提问」后，各格式均保留完整问答。`callout` 问题卡片在预览、三主题长图、PDF 和单文件 HTML 中使用统一的 Q 标识与独立背景；Word 使用加粗标签、浅色底纹和左侧边框，LaTeX 使用带加粗「提问」标签的引用环境，两者均清除原始 `[!question]` 标记。PDF 中的长提问允许跨页排版。

网页标题为 `ChatGPT` / `新对话` 等通用名称时，开启「包含提问」可从实际提问首行提取标题与文件名，跳过提问卡片标记和「提问 / 回答」结构标题。

---

## 10. 结构化提取：代码与表格

工作台会根据正文自动生成 `代码 (N)` 与 `表格 (N)` 两个标签页：

- **代码页**：
  - 每个代码块显示语言、行数与推断出的文件名；
  - `复制代码` 复制单块，`下载单文件` 直接另存为该文件名；
  - 顶部 `打包全部代码 (.zip)` 把全部代码块打成 `<标题>_code.zip`，保留 `src/…` 一类子路径，重名自动加 `_2` 后缀；
  - 文件名推断顺序：围栏信息串（` ```js title="src/app.js" ` 或 ` ```python:utils/calc.py `）→ 首行注释（`// path`、`# path`、`/* path */`、`<!-- path -->`）→ `snippet_01.<扩展名>`；路径中的 `..` 与非法字符会被清洗。
- **表格页**：
  - 显示紧凑表格预览，跳过代码块内的假表格，正确处理转义的 `\|`；
  - `复制 TSV (Excel)` 可直接粘贴到 Excel / Numbers（单元格内制表符自动转空格）；
  - `下载 .csv` 输出带 UTF-8 BOM 的 RFC 4180 文件，Excel 打开不乱码。

编辑 Markdown 源码后，两个标签页的计数与内容会实时刷新；内容消失时标签页自动隐藏。

---

## 11. EPUB、离线幻灯片与长图卡片

### 11.1 EPUB 3.0

点结构化数据条的 `.epub`，生成可直接导入 Apple Books / Calibre / KOReader 的电子书。章节按 `---` 分隔线或 `## ` 二级标题自动切分，单条回复会合成一章；阅读样式为护眼衬线排版，脚本与内联事件会在序列化阶段被剔除。

### 11.2 离线幻灯片

点 `.slides.html` 生成单个 HTML 文件，双击即可演示，无需安装任何软件或联网。快捷键：`←` `→` `空格` 翻页，`O` 网格总览，`T` 明暗主题，`F` 全屏，`Esc` 退出总览。

### 11.3 长图卡片

在底栏的长图胶囊中选择主题：`极简白` / `深邃夜` / `学术暖纸`；旁边还有比例预设：

| 预设 | 宽度 | 适用 |
|---|---|---|
| `标准 760` | 760px | 通用长图、桌面阅读 |
| `手机 480` | 480px | 手机端分享，字距更紧凑 |
| `小红书 3:4` | 600px | 3:4 竖版，按约 800px 分片，适合笔记平台 |

- `复制长图`：生成 `ClipboardItem({ 'image/png': blob })` 写入剪贴板；
- `下载长图`：单张 `.png`；内容超出分片高度时按块级间隙智能切为多片并自动打包 `_cards.zip`；
- 分片底部自动显示 `1 / N` 页码，可关闭；设置中心可填署名，署名会出现在每张卡片的页脚；
- 开启「包含提问」并使用 `callout` 样式时，三套主题均有独立的问题卡片配色；提问卡片作为完整块参与分页，短提问保留在首张顶部，预览折叠不会截断长图中的提问；
- 严格 1:1 视口不变量（SVG `width/height/viewBox` 与 `canvas` 尺寸一致），2× Retina 高清，绝不纵向拉伸；无排版引擎时回退精确估算；外链图自动内联为 Base64，防止 `<foreignObject>` 丢图与画布污染。

---

## 12. 复制与知识库工作流

- **复制 Markdown** / **复制富文本**（HTML + 纯文本双通道）；当前浏览器不支持图片剪贴板时会提示改用“下载长图”；
- **Obsidian**：`发送到 Obsidian` 通过 `obsidian://` URI 一键入库，可配置 Vault 名与保存子目录；追加写入模式会自动带上 `append=true`；超长内容自动提示改用 `.md`；
- **Notion**：优先试“复制富文本”，或导入 `.md`；未识别公式时在“公式”页复制纯 LaTeX，粘贴到 Notion 行内公式（`Ctrl/Cmd+Shift+E`）或 `/math`；
- **Side Panel 分发**：导出区选择知乎 / 掘金 / CSDN 后点 `分发`，复用当前报告的脱敏结果；X Thread 在侧边栏内提供权重预览与逐条复制；
- **Side Panel 每日回顾**：默认折叠，展开后从本地 `highlight-store` 与 `history-db` 星标记录随机抽最多 3 条，可 `换一批`、`复制金句` 或 `加入当前知识篮`，没有定时器或网络上传；
- 公式优先从 KaTeX / MathJax 提取原始 TeX，保留上下标、反斜杠、多行与矩阵；不支持的命令显示源码与提示，不静默丢弃。

---

## 13. 设置中心（Options）

从弹窗齿轮按钮进入，或访问扩展详情的“扩展选项”：

| 分组 | 配置项 |
|---|---|
| Markdown / 知识库 | 默认 Frontmatter 开关、默认 CoT 策略（隐藏 / 折叠 / Callout）、默认包含用户提问（默认关闭）、提问排版样式（问题卡片 / 章节标题 / 极简引用）、Obsidian Vault 名与保存目录 |
| 文件名与元数据 | 文件名模板、Frontmatter 风格（Obsidian / Logseq / Hugo / 自定义模板）、自定义标签 |
| 本地库 | 写入模式（新建 / Daily Note 追加 / 指定文件追加）、Daily 子目录、追加文件名、文件夹绑定与解绑、多本地库 Profile 增删 |
| 导出预设 | 三套内置预设（Obsidian 归档 / 学术论文 / 社交分享）一键应用，可保存自定义预设 |
| 界面与 PDF | 默认弹窗主题（跟随系统 / 浅色 / 深色）、本地历史记录开关、PDF 页脚样式与自定义文字、PDF 水印样式与文字 |
| 隐私脱敏 | 脱敏开关、脱敏方式（占位符 / 掩码）、自定义敏感词 |
| 数据管理 | 自定义站点规则 JSON 编辑器（保存 / 导出 / 导入）、全量备份导出与导入 |
| 离线知识库 | 全部导出记录，关键词 / 平台 / 星标 / 标签筛选，批量勾选与跨对话合集导出；`生成周报 (7天)` / `生成月报 (30天)` 提供折叠预览、复制与 `.md` 下载 |

设置以 `chrome.storage.local` 为统一数据源，通过 `storage.onChanged` 同步到聊天标签页。点击 `保存偏好设置` 后，已打开的聊天页面无需刷新，后续打开的预览与快捷复制会使用最新偏好；工作台的「包含提问」「隐私脱敏」拨杆则实时保存。

---

## 14. 模板、写入模式与多本地库

### 14.1 文件名模板

在设置中心「文件名与元数据」填写模板，支持 `/` 分层子目录：

| 变量 | 含义 |
|---|---|
| `{{date}}` | `YYYY-MM-DD` |
| `{{year}}` `{{month}}` `{{day}}` | 年 / 月 / 日 |
| `{{time}}` | `HH-mm` |
| `{{datetime}}` | `YYYY-MM-DD HH:mm` |
| `{{platform}}` / `{{platformId}}` | 显示名 / 内部标识 |
| `{{title}}` | 清洗后的标题（≤60 字符） |
| `{{mode}}` | `single` / `conversation` / `multi-qa` / `selection` |

默认模板 `{{date}}_{{platform}}_{{title}}` 与旧版行为完全一致。模板无法使用 `eval` 或函数，纯字符串替换；路径中的 `..`、非法字符与空段会被清洗，例如 `../../etc/passwd` 只会落成 `etc/passwd.md`。

### 14.2 Frontmatter 风格

| 风格 | 输出形态 |
|---|---|
| `obsidian`（默认） | YAML 头 + `tags:` 列表，兼容 Obsidian / Dataview |
| `logseq` | `title:: ` / `platform:: ` / `tags:: a, b` 行式属性 |
| `hugo` | ISO 日期 + `draft: false` + `categories` / `tags`，可直接作为 Hugo 文章头 |
| `custom` | 使用自定义模板中的 `{{变量}}` 渲染 |

### 14.3 写入模式

| 模式 | 行为 |
|---|---|
| `新建文件`（默认） | 每次导出生成新文件，同名时按系统规则处理 |
| `Daily Note 追加` | 追加到 `Daily/YYYY-MM-DD.md`（子目录可配），不存在则新建 |
| `指定文件追加` | 追加到固定文件（默认 `AI-Inbox.md`） |

追加时会自动跳过重复的 YAML Frontmatter，段落之间用 `---` 分隔线隔开。权限已授予时全部静默完成，无需二次确认。

### 14.4 多本地库

设置中心可绑定多个本地库文件夹（Profile），每个带名称与默认子目录，可分别解绑或删除。默认库沿用旧的 `vaultRoot` 键，因此从旧版本升级不会丢失授权。

---

## 15. 导出预设

内置三套只读预设，一键切换整套排版与写入偏好：

| 预设 | 效果 |
|---|---|
| `Obsidian 归档` | Frontmatter 开 + 问题卡片 + 折叠思考 + 直写本地库 |
| `学术论文` | Frontmatter 关 + 章节标题 + 隐藏思考 + 学术暖纸长图 |
| `社交分享` | Frontmatter 关 + 问题卡片 + 隐藏思考 + 3:4 长图 |

在设置中心点选即应用并写入偏好；也可以把当前设置保存为自定义预设，随时切回。预设只会改动渲染与写入相关的键，不影响历史记录与站点规则。

---

## 16. 离线知识库与备份恢复

### 16.1 历史中心

所有导出记录默认归档在本地 IndexedDB（首次启动会把旧版 `chrome.storage.local` 记录平滑迁移，迁移只发生一次）。若浏览器禁用 IndexedDB，会自动降级回本地存储并保留最近 50 条，功能不中断。

历史中心支持：

- **关键词全文检索**：同时匹配标题、平台、正文与标签，多个关键词按 AND 组合；
- **平台筛选**与**仅看星标**开关；
- **标签过滤**与逐条标签编辑；
- 单条 `复制` / `下载 .md` / `二次预览` / `删除`，以及 `清空全部`；
- **批量勾选**后跨对话合集导出：`合并下载 .md` / `合并下载 .html` / `合并下载 .epub` / `打包拆分 .zip`（每条一个 `.md`，另加 `00_合集索引.md`）。合集按导出时间倒序，每条带平台、时间与来源链接。
- **学习周报 / 月报**：纯本地统计最近 7 / 30 天的归档数、字符数、星标数、平台分布、高频主题词、代码语言与星标精选；预览卡片可折叠，并支持复制 Markdown 与下载 `.md`。

### 16.2 备份与恢复

`导出全量备份 (.json)` 会把偏好、多问答偏好、站点规则、导出预设与全部历史打包成一个文件；导入时可选择：

- `导入备份（合并去重）`：按记录 ID 合并，已存在的记录不重复写入；
- `导入备份（覆盖）`：清空当前历史后按备份恢复。

非法 JSON 会被拒绝并提示，不会破坏现有数据。

---

## 17. 隐私脱敏

工作台顶栏的 `隐私脱敏` 拨杆在本地用正则完成脱敏，全程零联网：

| 规则 | 命中对象 | 占位符 |
|---|---|---|
| 密钥 | `sk-…`、`sk-ant-…`、`ghp_…`、`github_pat_…`、`AKIA…`、`xox?-…`、`AIza…`、JWT、`Bearer …`、`api_key=` / `password=` 赋值 | `[REDACTED_KEY]` |
| 邮箱 | 标准邮箱地址 | `[REDACTED_EMAIL]` |
| 手机号 | 中国大陆 11 位手机号（含 `+86` 前缀） | `[REDACTED_PHONE]` |
| IP | IPv4 地址（`v2.0.6` 这类版本号与普通日期不会误伤） | `[REDACTED_IP]` |
| 身份证 | 18 位身份证号 | `[REDACTED_ID]` |
| 自定义词 | 设置中心填写的项目代号、内网域名等 | `[REDACTED_CUSTOM]` |

要点：

- 开启后预览、复制、富文本、长图、PDF、Word、LaTeX、HTML、ZIP、EPUB、幻灯片、多平台分发、X Thread、Anki 与每日回顾复制全部使用脱敏文本，徽标显示 `已脱敏 N 处`；
- 代码块与行内代码默认保持原样，避免破坏示例代码；链接结构（`[文字](地址)`）不会被破坏；
- **完全可逆**：关掉拨杆立即恢复原文，Markdown 编辑区始终保留原始内容，手动修改不会因开关而丢失；
- 设置中心可切换 `掩码` 模式（`138****5678`、`zh***@example.com`），并维护自定义敏感词。

---

## 18. 快捷键与交互

| 操作 | 效果 |
|---|---|
| `Alt + Shift + S` | 转换当前对话的最新一条 AI 回复 |
| `Alt + Shift + M` | 打开多问答选择与导出工作台 |
| `Alt + Shift + O` | 展开 / 收起页内对话导航大纲（Chat Minimap） |
| `Alt + Shift + B` | 打开 Side Panel 伴随式知识篮侧边栏 |
| 右键菜单 `使用 ChatSavor 转换选中内容` | 对任意网页的选中文本执行划词转换 |
| `Esc`（工作台内） | 关闭预览弹窗 |
| `Ctrl/Cmd + Shift + C` | 工作台内一键复制 Markdown |
| `Esc`（多选模式） | 退出多选并还原页面元素样式 |
| `Shift + 点击`（多问答列表） | 区间勾选 |
| 胶囊 `复制 MD` | 单条回复一键复制 |

快捷键可在 `chrome://extensions/shortcuts` 中按需改键；与系统或其他扩展冲突时，Chrome 会保留最后一次成功的绑定。

---

## 19. 隐私与安全

- 所有渲染进 DOM 或导出为 HTML / Word / EPUB / 幻灯片的内容都经 `sanitizeHtml()` 净化或严格 XHTML 序列化；恶意 `<svg>`（含脚本 / 事件 / `javascript:` / 残缺 XML）会被剥离；
- 诊断信息严格脱敏：聊天正文与完整对话 URL 不会出现在检测结果、错误日志或后台报告中；快捷键与右键菜单的失败报告同样只保留来源域名；
- 文件名与子目录拼接统一过滤 `..` 与非法路径字符，写入前逐段校验；
- 模板引擎为纯字符串替换，不使用 `eval` / `new Function`；
- 零外部 CDN / 字体 / API 请求，全部转换、脱敏与历史检索在本地完成；
- 可选外链图抓取仅在用户主动导出离线含图包时按需授权 `http(s)` 权限，默认安装不请求该权限。

---

## 20. 故障排查

| 现象 | 处理 |
|---|---|
| 回复末尾没有按钮 | 等待 2–4 秒；确认当前域名在支持列表；点击弹窗 `重连并显示按钮`；检查站点访问权限 |
| 更新后按钮仍是旧版 | 在 `chrome://extensions/` 重新加载扩展；仍不行点弹窗 `重连并显示按钮` |
| 工作台没有「包含提问」开关 | 确认从单条 / 最新回复入口打开，且页面中存在可识别的前置用户提问；整场对话、多选和划词转换不显示此开关 |
| 快捷复制没有附带用户提问 | 该功能默认关闭；在工作台勾选「包含提问」，或在设置中心开启「默认包含用户提问」并保存，随后重新复制 |
| 长提问只显示了一部分 | 问题卡片预览默认折叠，点击「展开完整提问」即可阅读；复制与导出仍包含全文 |
| 公式显示为源码 | 该公式语法可能不受当前 KaTeX 支持，源码已保留；到“公式”页复制 LaTeX 手动粘贴 |
| Notion 公式未自动转换 | 使用“公式”页复制纯 LaTeX，粘贴到行内公式或 `/math` |
| PDF 底部出现扩展 URL 页脚 | 确认使用的是本扩展打印页（默认 `@page margin:0` 会隐藏浏览器页脚） |
| Word 图片显示为乱码 | 已修复：图片走异步 PNG 嵌入管线；确保更新到含该修复的版本 |
| 扩展弹窗显示“转换脚本加载不完整” | 点击 `重连并显示按钮`，或重新加载扩展 |
| 点击导出后提示“模块加载失败” | 确认扩展拥有当前站点访问权限，点击 `重连并显示按钮` 后重试；受限浏览器页面无法执行按需注入 |
| 快捷键无反应 | 到 `chrome://extensions/shortcuts` 确认绑定未被其他扩展占用；页面需先聚焦再按键 |
| 右键菜单没有条目 | 重新加载扩展；菜单在安装 / 更新时重建，未生效时重载一次即可 |
| 站点规则拾取后仍不识别 | 检查生成的选择器匹配数是否为 0；换点更靠内的回复容器重试，或在设置中心手写规则 |
| 多问答题库写不进去 | 先在设置中心绑定本地库文件夹；未授权时扩展会打开授权页，点一次授权按钮即可 |
| 追加模式没有新增内容 | 确认「写入模式」不是“新建文件”；Daily Note 追加会落在 `Daily/YYYY-MM-DD.md` |
| 历史记录为空 | 首次启动会自动迁移旧记录；若浏览器禁用了 IndexedDB 会降级为最近 50 条 |
| 仍无法定位 | 弹窗点 `复制诊断` 反馈（不含聊天正文与网址） |

---

## 21. 开发者命令

在 `chrome-extension` 目录：

```bash
npm ci                       # 安装开发依赖
npm test                     # 609 项全量单元测试（node --test + jsdom）
npm run check:version        # 校验 package/manifest/bridge/文档/官网版本一致
npm run sync:version         # 以 package.json 为准同步版本号
npm run pack:release -- --target=all  # 生成 Chrome / Edge / Firefox 三端纯净发布包
npm run vendor:math          # 同步打包 KaTeX 及许可证
```

浏览器加载扩展**不需要**这些开发依赖。当前测试基线为 **609/609 通过**（0 fail / 0 skipped）。在仓库根目录可执行 `npm --prefix chrome-extension test`；各阶段专项测试位于 `chrome-extension/tests/`：`multi-qa-ext.test.cjs`（多问答增强）、`templates-and-vault.test.cjs`（模板与本地库）、`structured-and-picker.test.cjs`（结构化提取与规则拾取）、`epub-slides-card.test.cjs`（EPUB / 幻灯片 / 长图）、`history-kb.test.cjs`（离线知识库）、`redactor-and-shortcuts.test.cjs`（脱敏与快捷键）、`v27-ui-wiring.test.cjs`（真实 DOM 点击、分发 / Thread / Anki / 报告预览、懒加载幂等与失败降级）。

---

> 本使用指南同时嵌入在项目根目录 `README.md` 中，二者内容保持一致。
<!-- USER_USE_EMBED_END -->

---

## 图标说明

`chrome-extension/assets/` 目录提供 `icon16.png`、`icon48.png`、`icon128.png` 及矢量源 `icon.svg`。
