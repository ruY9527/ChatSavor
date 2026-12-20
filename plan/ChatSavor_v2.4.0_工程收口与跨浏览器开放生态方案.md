# ChatSavor v2.4.0 工程收口与跨浏览器开放生态方案

> **版本定位**：承接 v2.3.0（507/507 测试通过），完成文档与官网收口、浏览器能力抽象与三端打包、离线 `.chatsavor.json` 开放生态包、团队脱敏合规审计及重型导出器按需注入基础设施，为 v3.0.0 本地 LLM 辅助整理与全平台正式发布铺路。
>
> **核心铁律**：100% 本地离线、零构建、零外部网络请求、向后兼容 v2.x 全部 IndexedDB 历史与偏好数据。

---

## 一、里程碑与范围

### M1｜工程收口与版本一致性
- 扩展 `chrome-extension/scripts/sync-version.cjs`，`--check` 同步校验 `package.json`、`manifest.json`、`src/content/bridge.js`、`README.md` 嵌入块与 `USER_USE.md` 一致性，并检测 `docs/index.html` 版本号。
- 更新 `USER_USE.md`、`README.md`、`docs/index.html`，补齐 Chat Minimap、划词高亮批注与精华导出、Side Panel 伴随式知识篮与多模型对比、微信公众号无损排版复制、原生可编辑 `.pptx`、跨平台上下文接力及 v2.4.0 新能力。
- 修复 `chrome-extension/manifest.json` 缩进瑕疵。

### M2｜跨浏览器能力抽象与多端打包
- 新增 `chrome-extension/src/lib/browser-compat.js`：
  - 统一 `chrome` / `browser` 命名空间探测（`getRuntimeApi()`、`detectBrowser()`）；
  - 能力检测：`hasSidePanel()`、`hasFileSystemAccess()`、`hasDownloads()`、`hasClipboardImage()`；
  - 安全封装 `openSidePanel(tabId)`、`fallbackDownload(blobOrBytes, filename, mime)`；
  - 在无 `File System Access API` 的环境（如 Firefox）自动给出明确降级策略。
- 扩展 `chrome-extension/scripts/pack-release.cjs` 支持 `--target=chrome|edge|firefox|all`：
  - `chrome` / `edge`：输出标准 MV3 包；
  - `firefox`：自动应用 MV3 manifest patch（`background.scripts` 兼容声明、`browser_specific_settings.gecko`、`sidebar_action` 替代 `side_panel`），保证三端均可直接加载/提交。
- 新增 `chrome-extension/src/lib/lazy-loader.js` 与 `background.js` `CHATSAVOR_INJECT_MODULES` 按需注入通道，为重型导出器提供白名单校验、幂等去重与降级兜底。

### M3｜离线开放生态包与团队脱敏合规审计
- 新增 `chrome-extension/src/lib/eco-pack.js`（`.chatsavor.json` 声明式开放生态包）：
  - 支持 `siteRules`（站点适配规则）、`templates`（文件名 / Frontmatter 模板）、`cardThemes`（长图视觉主题）、`redactionRules`（团队脱敏正则规则）四类声明式内容；
  - 严格 Schema 校验：拒绝任意非 JSON / 可执行字段、校验 CSS 选择器与颜色/字体安全、限制规则数量与正则长度（防 ReDoS）；
  - 内置 4 套开箱即用精选预设包：学术论文归档、程序员代码笔记、产品调研对比、微信公众号长文。
- 增强 `chrome-extension/src/lib/redactor.js`：
  - 支持合并团队合规规则清单（安全编译校验，失败跳过不中断）；
  - 新增 `buildAuditSummary(report)` 生成《脱敏审计摘要》（仅包含规则名、类型、命中次数与时间戳，绝不包含原始敏感文本）。
- 在设置中心（`src/options/options.html` + `options.js`）接入 `.chatsavor.json` 生态包导入/导出与精选预设一键应用。

### M4｜质量门禁与发布
- 新增专项回归测试：
  - `tests/v24-browser-compat-and-pack.test.cjs`
  - `tests/v24-eco-pack-and-audit.test.cjs`
- 全量 `npm test` 零回归、`npm run check:version` 通过、`npm run pack:release -- --target=all` 生成 Chrome / Edge / Firefox 三端发布包。

---

## 二、明确排除项（留至 v3.0.0）
- 本地 LLM（Ollama / LM Studio / Chrome Prompt API）摘要、标签与智能标题生成；
- 强制性的远程市场或任何遥测/登录系统。
