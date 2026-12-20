# ChatSavor v2.6.0 分发工坊、记忆闭环与工程补全方案

> **版本定位**：承接 v2.5.0（commit `78a4128`，520/520 测试通过），补齐「多平台内容分发（知乎/掘金/CSDN/X Thread）」「个人学习记忆闭环（Anki 闪卡 + 离线周报/月报）」以及「v2.5.0 UI 集成回归测试」，保持 100% 本地离线、零构建、零外部网络请求。

---

## 一、核心交付模块

### 1. 多平台内容分发工坊（`src/lib/social-formatter.js`）
- **知乎 / 掘金 / CSDN 排版适配**：
  - 知乎：行间公式兼容与外链文末脚注整理；
  - 掘金：保留标准 Markdown 与 Frontmatter 友好的 `theme` 元数据；
  - CSDN：一级标题平滑降级、规范代码块语言标记、外链脚注整理。
- **X / Twitter Thread 自动拆条器（`splitThread`）**：
  - 支持加权字符计算（中文/全角记 2，ASCII 记 1，URL 固定记 23，上限默认 280）；
  - 优先按段落 / 句末标点 / 换行切分，尽量不撕裂围栏代码块；
  - 自动附加 `1/N` 序号并输出每条长度统计。

### 2. Anki 闪卡导出（`src/lib/anki-builder.js`）
- `convertMathForAnki()`：将正文 `$...$` → `\(...\)`、`$$...$$` → `\[...\]`（跳过代码块）；
- `buildFromQaPairs()` & `buildFromHighlights()`：输出标准 Anki 可导入 `.tsv`（安全转义制表符与换行），支持 `basic` 问答卡与 `cloze` 完形填空卡，附带平台与来源标签。

### 3. 个人 AI 学习周报 / 月报（`src/lib/digest-report.js`）
- 基于本地 `history-db` 记录列表纯离线聚合最近 N 天（默认 7/30 天）的：
  - 总对话数、总字数、星标数；
  - 平台分布占比；
  - 高频主题词（中文二元/英文词停用词过滤）；
  - 常用代码语言分布；
  - 精选星标/高亮摘要；
- `formatDigestMarkdown()` 一键渲染结构化复盘报告。

### 4. 测试与发版对齐
- 新增 `tests/v25-ui-integration.test.cjs`：验证 `core.js` 的 `policyRules`、工作台 `工程文档` / `导出变更 .patch` / `脱敏审计 .md` 与弹窗 `report.health`；
- 新增 `tests/v26-social-anki-digest.test.cjs`：覆盖知乎/掘金/CSDN 适配、X Thread 280 加权拆条、Anki TSV/公式/Cloze 转义与离线学习周报聚合；
- 全量 `npm test` 零回归，`check:version` 对齐 `2.6.0`，输出 `dist/ChatSavor-v2.6.0-{chrome,edge,firefox}.zip`。
