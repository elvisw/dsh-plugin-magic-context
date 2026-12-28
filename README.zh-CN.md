# Magic Context for DeepSeek Harness — elvisw fork

[![CI](https://github.com/elvisw/dsh-plugin-magic-context/actions/workflows/ci.yml/badge.svg)](https://github.com/elvisw/dsh-plugin-magic-context/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@elvisw/dsh-magic-context)](https://www.npmjs.com/package/@elvisw/dsh-magic-context)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D22.19-brightgreen.svg)](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/package.json)

> [English](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/README.md) | **简体中文**

这是 [Magic Context](https://github.com/cortexkit/magic-context/) 在 DeepSeek Harness 上的移植。

插件会记住项目里的事实，供后续会话使用。它也会摘要旧对话，把工具输出换成占位符来腾出上下文；
模型需要时还能取回原文。

## 安装

插件运行需要 Node ≥ 22.19；DSH `0.3.0-rc.2`、`0.3.0-rc.3` 与 `0.4.0-rc.1` 宿主本身需要 Node
`^24.22.3` 或 `>=26.13.1`。`engines.dsh` 接受 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)
`0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.3.0-rc.2`、`0.3.0-rc.3` 和 `0.4.0-rc.1`。
`0.3.0-rc.2`、`0.3.0-rc.3` 与 `0.4.0-rc.1` 只在 Windows 的 `web` profile 上验证过；旧版本条目继续保留声明。
设置页和遥测徽标需要 Web 或桌面界面；dsh-go 用户见 [Android](#android)。

```bash
dsh plugin --profile web add @elvisw/dsh-magic-context
```

桌面应用用自带的 CLI，并指定 `--profile desktop`。使用自定义 profile 时换成对应的名字。
包内已有构建产物；安装后重启 profile，开了热重载（HMR）则不用重启。

包名里的 `@elvisw/` 不能省。npm 上无 scope 的 `dsh-magic-context` 是另一套实现。

**从旧包迁移？** 如果同一 profile 装了本 fork 的旧包 `@elvisw/dsh-plugin-magic-context`（0.12.x）
或上游移植版 `dsh-plugin-magic-context`，先卸载再安装。它们共用加载 ID `magic-context-dsh`，
同时安装可能导致设置页消失。[迁移指南](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/independent-package-release.md#用户迁移)
列出了两种卸载命令。从 0.12.x 升级时，安装后先按指南修改 profile 补丁里的包名，再打开设置页。
改名不会移动已有记忆、日志或数据目录。

## 装完会看到什么

- 输入框旁的徽标显示上下文用量。支持 `settings.section` 的宿主会在**设置 → Magic Context**提供配置页。
- 项目记忆默认开启。摘要任务（historian）会整理旧对话，并把提炼出的项目事实留给后续会话。
- 插件为工具结果打 `§N§` 标签，模型把用完的输出排入回收队列。日常使用中，插件等上下文占用达到
  执行阈值（默认 65%）后才把排队的输出换成占位符，因为改写消息会让提示词缓存前缀失效。
  结果放得久不会单独触发回收。

达到 `policy.forceThreshold`（默认 85%）时，插件也可以主动回收。它从最新结果开始保留，预算为上下文
窗口的 5%（下限 8k、上限 64k token），至少保留最新八条（`protectedToolResults` 默认值）。不知道窗口
大小时只按条数保留。回收时先处理其他工具，再处理 `edit` / `write` / `apply_patch` / `grep` / `glob`，
最后才是 `read` / `todowrite` / `task`；同组先回收旧结果。如果提供商拒绝过长的请求，插件可先发布
已就绪的摘要，再按相同顺序回收；只有改动了请求内容才会重试一次。什么情况下跳过强制回收，见
[配置参考](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/configuration.md)；模型收到的回收提醒见
[PARITY.md](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/PARITY.md#a-aligned-effective-behavior)。

## 常用操作

- **记一条项目事实。** 直接说「记一下，`main` 的 CI 通过后才打发布标签」，模型会调用 `ctx_memory`。
  记忆按 Git 仓库隔离；不在 Git 仓库时按目录区分。
- **手动压缩旧对话。** 输入 `/ctx-wrapup 20`，保留最新 20 条。
- **提前执行已排队的回收。** 输入 `/ctx-flush`，再发送下一条消息。

## 命令与工具

需要用工具时，直接告诉模型要做什么。斜杠命令由你输入。

| 工具 | 作用 |
|---|---|
| `ctx_reduce` | 按范围或列表把带标签的工具输出排入回收队列。 |
| `ctx_expand` | 按 `tag`、`message`（会话日志事件序号）或 `start`/`end` 取回原文。恢复的工具输出会作为新结果返回，原占位符留在原处。 |
| `ctx_memory` | 记忆读写：`list` / `search` / `get` / `write` / `update` / `archive` / `merge`，另有 `review_global` 与 `promote` |

| 命令 | 作用 |
|---|---|
| `/ctx-status` | 压力、决策、回收台账、压缩段、基线、策略 |
| `/ctx-flush` | 把已排队的回收标记为下一次消息强制落地；不跑 historian，不调模型 |
| `/ctx-recomp` | 重跑 historian，原地替换存储里的摘要 |
| `/ctx-wrapup` | 为下一次 pre-step 排队一次手动压缩，保留最新 N 条（默认 20） |
| `/ctx-profile` | 用户画像候选的确认、拒绝、退休 |
| `/ctx-global` | 全域成员管理与候选审批 |

本插件未移植两条上游命令：`/ctx-dream` 依赖整套 dreamer 任务；`/ctx-embed` 在上游为会话历史、
记忆和 Git 提交建索引，本插件只为记忆建向量索引。详见
[命令对照](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/PARITY.md#command-surface-upstream-commands-checked-at-v04959)。

## 设置

打开**设置 → Magic Context**。页面文字跟随宿主的中英文设置。

![设置页上半部](https://raw.githubusercontent.com/elvisw/dsh-plugin-magic-context/main/docs/img/settings-page-v2-top.zh.png)

![设置页下半部](https://raw.githubusercontent.com/elvisw/dsh-plugin-magic-context/main/docs/img/settings-page-v2-bottom.zh.png)

- **摘要模型。** 可指定提供商和模型，也可留空跟随当前会话。推理强度从宿主模型列表里选。
- **向量检索。** 默认用本地 MiniLM（384 维）。要用硅基流动等 OpenAI 兼容 API，先选预设，
  再加载模型列表、测试连接。密钥存入宿主凭据库，页面只显示是否已配置。
- **压缩接管。** 默认关闭，仅适用于 flat/headless 宿主。开启前先看[配置步骤](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/configuration.md)。
- **项目记忆。** 如需关闭，在 profile 补丁的现有插件配置中把 `memory.enabled` 设为 `false`。
  `config:` 会替换整个配置块，省略的键（例如 `registerCompactionEngine`）也会被覆盖掉。

**遥测徽标。** 输入框旁的胶囊显示上下文用量、摘要状态（`H`）和待回收条数（`Q<n>`）。
点开可看 token 构成和操作记录；缺失数据以 `—` 显示。按 Esc 关闭，焦点回到徽标。

## Android

插件从 0.18.0 起提供原生面板，已在 **Android dsh-go 1.1.0**
（[源码](https://github.com/ccch1mneyyy/dsh-Go)、[发布版](https://github.com/ccch1mneyyy/dsh-Go/releases)）
上验证。请选**手机本机引擎**。

在「插件市场 → 适配 DSH Go」搜索 `@elvisw/dsh-magic-context`。市场要等目录更新的 PR 合并，
版本可能落后于 npm。找不到所需版本时，在 App 的本机终端安装，然后重启引擎：

```bash
dsh plugin --profile web add @elvisw/dsh-magic-context
```

默认安装 npm 上的 `latest`。在包名后加 `@<version>` 可固定版本，用
`npm view @elvisw/dsh-magic-context dist-tags.latest` 可查当前版本。

**建议在网页版配置魔法上下文。** 如果插件装在手机本机引擎里，在 dsh-go 打开
**设置 → 界面 → 打开网页版**，再到 DSH 网页版的**设置 → Magic Context**。
摘要模型和验证模型可以直接从当前引擎的模型列表里选，不用像原生设置页那样手填 ID。
保存后可以切回原生界面，不必更改默认界面。原生选模型的需求见
[dsh-go #1648](https://github.com/ccch1mneyyy/dsh-Go/issues/1648)。

选用本地 MiniLM 后，原生表单仍会显示仅供远程模式使用的字段。dsh-go 1.1.0 的原生密钥输入框
不可用（[dsh-go #1493](https://github.com/ccch1mneyyy/dsh-Go/issues/1493)），需要远程向量时请
在 Web 或桌面设置页录入密钥。本地 MiniLM 不需要密钥。

- **输入框状态条。** 和桌面胶囊同源的摘要，比如 `上下文 62% · 待回收 3`。生成回复时让位给宿主。
- **上下文面板。** 从对话打开时严格按那个会话取数，从「全部功能」打开时标成全局视图。
  缺失值显示 `—`，不写成 0。手机端不重新统计 token。
- **向量检索面板。** 显示 provider、模型、探测维度、覆盖率、重建进度。可以加载模型 ID、
  测试连接、确认后开始重建、暂停继续。打开面板或保存配置都不会自动探测或重建。

![本会话上下文](https://raw.githubusercontent.com/elvisw/dsh-plugin-magic-context/main/docs/img/dsh-go-context.zh.png)
![向量重建进度](https://raw.githubusercontent.com/elvisw/dsh-plugin-magic-context/main/docs/img/dsh-go-embedding.zh.png)

[Android 验收报告](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/_bmad-output/initiative-dsh-magic-context/acceptance-android-dsh-go-2026-11-18-t25-local-vector/acceptance-report.md)
记录了 0.18.0 上的本地向量索引、混合检索与语义检索，以及引擎重启后的持久化验证。
该次验收未覆盖手机英文界面、iOS、长历史吞吐、真实服务商流量或中文关键词检索。

## 它访问什么

dsh-go 插件市场根据静态扫描的四项标记，把本插件评为 `high risk`。

**`native-code`（high）：在本机做语义检索。** 包内的 `vendor/onnx/ort-wasm-simd-threaded.wasm`
用来运行 MiniLM。没有这个 WebAssembly 文件，随包提供的本地模型就无法生成向量。有了本地推理，
语义检索无需把记忆文本发给向量服务，也不需要 API 密钥。安装时无需原生编译。

**`shell`（medium）：识别项目，提醒跨仓库操作。** `git rev-list --max-parents=0 HEAD` 为项目记忆
提供仓库身份，让同一仓库的不同检出目录能找到同一份记忆。`git rev-parse --show-toplevel`
用来确定仓库根目录；会话看起来在操作另一个仓库时，插件据此记一条提醒。两条命令均为只读，
超时为 3 秒。没有 Git 时，记忆按目录区分，跨仓库检查不报告结果。扫描器还会匹配 SQLite 和正则表达式的
`.exec()`，这些调用不会启动子进程。

**`network`（low）：下载模型、连接宿主界面，以及可选的远程向量。** 本地检索需要 MiniLM 模型文件。
首次使用时，插件从 Hugging Face 或镜像下载并校验 SHA-256，缓存后可离线使用。Web 界面通过宿主
的同源路由读取上下文用量、操作向量面板。选用远程向量时，加载模型、测试连接或开始重建会访问配置的端点。
开始重建启用远程索引和检索后，记忆和查询文本可能发送到该端点。

**`filesystem`（medium）：重启后仍能读到记忆和运行状态。** 项目记忆保存在 `memories.db`，摘要和回收队列
保存在插件的运行库中。日志供排障时查阅，模型缓存用来避免重复下载。这些文件默认写在工作区外的
`~/.local/share/cortexkit/magic-context-dsh-poc/`，可通过 `dataDir` 改路径。

扫描命中和误报见 [`@elvisw/dsh-magic-context@0.18.0` 的扫描复核](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/_bmad-output/initiative-dsh-magic-context/acceptance-readme-rewrite-2026-11-19/acceptance-report.md#33-the-four-risk-flags--evidencemarket-risk-scanjson)。

## 已知限制

- historian 的触发和预算按字符数除以 4 估算，不是真 tokenizer。检索向量那条路用的是真 tokenizer。
- 摘要的四档详略在一次调用内全部产出，上游是跨调用累积。
- 中文关键词检索很弱。FTS5 的 `porter unicode61` 不切分中文，整段连续汉字算一个 token，
  所以中文查询基本只能靠向量通道。这是上游既有行为。
- `review_global` 的审批卡必须由 agent 在轮内触发。headless 没有应答器时会明确拒绝，不改任何状态。
- journal 如果在挂载时是关闭的，运行中再打开需要重启。

## 排障

要看持久化日志，可查数据目录里的 `journal` 表或 `activity.log`（超过 5 MiB 自动轮转）。
日志记计数、标签号、token 估算、原因和耗时，不记录消息正文。

以下诊断命令在本仓库的检出目录运行：

```sh
npm run doctor         # 只读健康报告
node scripts/mc-report.mjs --days 7 [--json]   # journal 复盘
node scripts/mc-acceptance.mjs [--hours 72]    # 语料库验收，失败退出 1
```

## 文档

**当前维护的**

- [配置参考](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/configuration.md)——全部配置键、默认值和远程向量细节
- [架构与内部结构](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/architecture.md)——目录、双库、存储与检索、组件地图、journal 事件类型
- [术语表](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/glossary.md)——README 里出现过的内部词
- [设置界面契约](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-settings-ui-contract.md)——设置页的宿主接缝与文案规则（英文）
- [运维手册](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-operations-runbook-2026-10-10.md)——日常检查、阈值、故障处置
- [升级跟随](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-upgrade-followup.md)——重新对齐流程
- [独立包名与发布](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/independent-package-release.md)——包身份、迁移、发布流程
- [PARITY.md](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/PARITY.md)——与上游适配器的逐条对齐

**历史资料**

以下只作溯源保留，不是当前保证。每份文件开头都有自己的状态说明和证据基线。

- [记忆写契约](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-memory-write-contract.md)
- [记忆提升契约](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-memory-promotion-contract.md)
- [记忆验收](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-memory-acceptance.md)
- [配置界面契约](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-config-ui-contract.md)
- [主界面遥测契约](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-ui-telemetry-contract.md)
- [hooks 覆盖](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-hooks-coverage-2026-10-08.md)
- [移植可行性](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-port-feasibility-2026-10-06.md)
- [平台接管与全域](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-platform-takeover-and-global-domains-2026-10-09.md)
- [dreamer 向量决策](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-dreamer-vector-decision-2026-10-08.md)
- [记忆机制清单](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/memory-mechanisms-inventory-2026-10-09.md)
- [上游源码分析](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/upstream-source-analysis-2026-10-09.md)
- [全域来源调查](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/global-domain-source-finding-2026-10-10.md)
- [记忆架构挑战](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/memory-architecture-challenge-2026-10-10.md)
- [域命名决定](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/domain-naming-work-global-2026-10-25.md)
- [测试设计审计](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-plugin-test-design-audit-2026-10-07.md)
- [surface 写审计](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/dsh-surface-write-audit-2026-10-09.md)
- [本地向量运行时审计](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/docs/local-embedding-runtime-audit-2026-10-15.md)

## 参与

- [CONTRIBUTING.md](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/CONTRIBUTING.md)：环境、代码约定、PR 流程
- [SECURITY.md](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/SECURITY.md)：安全问题走私密通道

## 出处与许可

本仓库 fork 自 DSH 移植版
[`wk544863858/dsh-plugin-magic-context`](https://github.com/wk544863858/dsh-plugin-magic-context)
（上游 npm 0.11.2，MIT，Copyright (c) 2026 wukai）。移植代码最初取自 Magic Context v0.46.0
（MIT，Copyright (c) 2025 Ufuk Altinok）。本 fork 的修改同样采用 MIT，Copyright (c) 2026 elvisw。

[更新日志](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/CHANGELOG.md)记录了 fork 以来
的改动，包括 `0.12.0` 对输出恢复行为的不兼容变更。`PARITY.md` 的行为对照基于 Magic Context
v0.49.30，命令对照基于 v0.49.59；两者的范围以各自表格为准。

上游版本和第三方署名见 [NOTICE](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/NOTICE)。

**合规与免责声明**

- **合法使用。** 使用本插件时，请遵守适用法律并尊重他人权利。
- **第三方服务。** 配合本插件使用的模型服务、向量服务和其他第三方应用，适用各自的服务条款和计费规则。
- **无担保，请备份数据。** 本插件按现状提供，不附带明示或默示担保。插件会改写对话历史、丢弃工具输出，
  并将记忆保存在本地 SQLite 文件中。请备份需要保留的数据。数据丢失、服务费用及其他损失的责任限制，
  见 MIT [LICENSE](https://github.com/elvisw/dsh-plugin-magic-context/blob/main/LICENSE)。

以上说明不构成法律意见。软件许可及免责条款以许可证原文为准。
