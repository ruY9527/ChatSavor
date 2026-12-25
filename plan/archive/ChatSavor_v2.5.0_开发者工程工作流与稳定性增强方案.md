# ChatSavor v2.5.0 开发者工程工作流与稳定性增强方案

> **版本定位**：承接 v2.4.0（515/515 测试通过），践行「半步 D（稳定性与诊断底座）+ 主航道 B（开发者工程 Hub）」，在不破坏既有零构建、100% 离线、零外部请求原则的前提下，将 AI 编程对话直接转化为可回流仓库的工程资产。

---

## 一、核心模块与交付范围

### 1. 稳定性与诊断底座（D）
- 新增 `chrome-extension/src/lib/platform-health.js`：
  - 纯本地采集当前页面适配器健康度快照（适配器名称、匹配模式、候选消息数、代码块/公式/表格/引用计数、状态评级 `healthy` / `degraded` / `empty` 与可操作建议）；
  - **严格匿名脱敏**：仅输出统计数字、标签名与截断域名，绝不采集聊天正文、用户输入或完整 URL 查询参数。

### 2. 开发者工程 Hub（B）
- 新增 `chrome-extension/src/lib/dev-hub.js`：
  - **多轮代码演进合并**：按出现顺序提取围栏代码块并推断文件名（支持 `title="..."`、`lang:path`、首行注释），按文件聚合历史版本，默认输出每个文件的最新版本并保留修订次数与目录树预览（`buildProjectTree()`）；
  - **纯本地统一 Diff（`.patch`）**：对同一文件的相邻或首尾版本生成标准 unified diff（`unifiedDiff()`），无需任何第三方依赖；
  - **工程文档一键模板**：
    - `ADR.md`（架构决策记录）
    - `ISSUE.md`（问题复现与根因排查）
    - `PR_SUMMARY.md`（变更摘要与测试清单）
    - `CONTEXT.md`（面向 Cursor / Claude Code / Codex 的精简上下文包）
  - **Token 构成分析**：按 `prose` / `code` / `math` / `cot` / `question` 分类估算 Token 占用与占比（中文约 1.5 char/token，英文/符号约 4 char/token），帮助用户识别冗余轮次。

### 3. 测试与发版门禁
- 新增专项回归测试 `chrome-extension/tests/v25-dev-hub-and-health.test.cjs`；
- 升级版本号至 `v2.5.0`，同步 `README.md`、`USER_USE.md`、`docs/index.html`，通过 `npm run check:version`；
- 运行全量 `npm test` 零回归，构建 `dist/ChatSavor-v2.5.0-{chrome,edge,firefox}.zip`。
