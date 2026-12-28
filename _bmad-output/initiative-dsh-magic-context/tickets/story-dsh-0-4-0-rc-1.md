---
id: 46
type: story
title: "适配 DSH 0.4.0-rc.1"
parent: initiative-dsh-magic-context
covers: [package.json, package-lock.json, src/index.ts, src/dsh/seams.ts, src/client/index.js, tests/, scripts/dsh-doctor.mjs, vitest.config.ts, PARITY.md, README.md, README.zh-CN.md, CHANGELOG.md, CONTRIBUTING.md, docs/dsh-plugin-settings-ui-contract.md, docs/configuration.md, _bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t46-0-4-0-rc-1/]
after: []
refined: false
hitl: true
risk: medium
---

# 适配 DSH 0.4.0-rc.1

## Description

让 `@elvisw/dsh-magic-context` 在 DSH `0.4.0-rc.1` 上通过宿主版本门槛并正常运行。0.4 宿主移除了 `agent/request-error` 瀑布，插件的溢出应急回收与配额观测要迁到 `agent/request-finish`，并继续监听旧事件以支持旧宿主；客户端的远程命名空间注入要同时声明 `remote:<name>` 与 `remote.<name>` 两种关联服务键；测试夹具从宿主已移除的 `ctx.agentLoop.create` 迁到 `ctx.agents.create`；`engines.dsh` 追加精确 `0.4.0-rc.1` 并保留旧声明。计划须经用户批准后才实施；验收由代理在隔离 Windows Web 宿主上完成一次；完成后创建本地提交，不发布、不推送。

## Requirements

- **版本声明:** `package.json` 与 `package-lock.json` 根包的 `engines.dsh` 应追加精确 `0.4.0-rc.1`。
- **旧声明保留:** `engines.dsh` 应保留 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.3.0-rc.2` 与 `0.3.0-rc.3`。
- **版本门槛:** 当宿主版本为 `0.4.0-rc.1` 时，宿主应通过版本门槛安装本地候选包。
- **插件加载:** 当隔离 Windows DSH Web `0.4.0-rc.1` 加载已安装的插件包时，浏览器应显示 Magic Context 胶囊。
- **dsh 开发依赖:** `package.json` 与 `package-lock.json` 应把全部 `@deepseek-ai/dsh-*` devDependencies 精确钉到 `0.4.0-rc.1`。
- **cordis 依赖:** `package.json` 与 `package-lock.json` 应把 `@deepseek-ai/cordis` devDependency 精确钉到 `4.3.0`。
- **schemastery 依赖:** `package.json` 与 `package-lock.json` 应把 `@deepseek-ai/schemastery` devDependency 精确钉到 `3.21.0`。
- **夹具创建:** 测试夹具应通过 `ctx.agents.create({ sessionId, agentOptions, meta })` 创建 Agent。
- **夹具取用:** 测试夹具应从 `handle.agent` 取用 Agent。
- **夹具释放:** 测试夹具应在用例结束时释放 Agent 或其所属 Context。
- **类型检查:** `npm run typecheck` 应退出 0。
- **全量测试:** `npm test` 应全部通过。
- **i18n 检查:** `npm run check:i18n` 应退出 0。
- **构建:** `npm run build` 应退出 0。
- **溢出回收:** 当 0.4 宿主的模型请求以 `CONTEXT_WINDOW_EXCEEDED` 失败时，插件应在 `agent/request-finish` 上执行应急回收。
- **溢出重试:** 当应急回收使会话表面产生进展时，插件应返回 `{ kind: 'retry' }`。
- **成功不重试:** 当 0.4 宿主的一次模型请求成功结束时，插件应保持该请求的结果不变。
- **旧事件兼容:** 当宿主仍派发 `agent/request-error` 时，插件应在该事件上执行同一溢出回收路径。
- **新关联键:** 客户端应通过 `remote:<name>` 关联服务键注入 `models`、`session` 与 `credentials` 远程命名空间。
- **旧关联键:** 客户端应同时保留 `remote.<name>` 关联服务键。
- **会话回复:** 当在隔离 Windows DSH Web `0.4.0-rc.1` 上新建会话并发送消息时，宿主应显示一轮回环模型回复。
- **设置区块:** 当打开 Settings 并选择 Magic Context 时，设置页应显示 Magic Context 区块。
- **模型目录:** 当隔离宿主的浏览器会话加载模型目录时，浏览器网络记录应包含状态 200 的 `POST /api/models/catalog`。
- **客户端字节:** 隔离 gate 应断言浏览器收到的 Magic Context 客户端字节与本地候选 tarball 的 `package/lib/client.js` 一致。
- **隔离边界:** 当运行宿主 gate 时，`DSH_HOME`、用户目录、npm/pnpm 写目标与插件 `dataDir` 应全部位于隔离根内。
- **文档同步:** 双语 README、CONTRIBUTING、CHANGELOG、`docs/dsh-plugin-settings-ui-contract.md` 与 `docs/configuration.md` 应记录 `0.4.0-rc.1` 的隔离 Windows `web` profile 验证结果。
- **证据边界:** 文档应保留旧宿主版本的既有验证声明。
- **压缩范围结论:** 在未核对 0.4 宿主源码前，文档不应把 `0.4.0-rc.1` 写入设置页契约 §5 或 `docs/configuration.md` 的压缩接管范围结论。
- **计划关卡:** 若用户尚未批准计划，代理不应修改产品文件。
- **交付边界:** 完成后代理应创建本地提交。
- **不发布:** 代理不应执行 npm publish、git push 或打 tag。
- **失败记录:** 若任一 Verification 检查失败，隔离 gate 应记录首个失败点。
- **失败表述:** 若任一 Verification 检查失败，结果报告不应把安装成功写成运行通过。

## Invariants & Boundaries

- Binding invariants: `INV-4`（证据边界诚实）
- Must not change: 原始历史保留、原文可核对、引用与配对稳定（`INV-1`～`INV-3`）；被测业务断言；插件数据 schema、配置键与 `cordis.patch.yml` 行结构；日常 `web` profile 与会话数据；除两处宿主契约迁移外的 `src/` 行为。
- 范围外: 发布 npm、推送 Git、打 tag；Android 真机验收；宿主 `0.3.0-rc.5` 声明。

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| 版本声明、旧声明保留 | 仓库清单 | `engines.dsh` 含精确 `0.4.0-rc.1` 与旧五条 | 读取 `package.json` 与 `package-lock.json` |
| dsh 开发依赖、cordis 依赖、schemastery 依赖 | 仓库清单 | `@deepseek-ai/dsh-*` 全为精确 `0.4.0-rc.1`；cordis `4.3.0`；schemastery `3.21.0` | 读取清单 |
| 夹具创建、夹具取用、夹具释放 | `tests/` | 无 `ctx.agentLoop.create` 调用；夹具用 `ctx.agents.create` 与 `handle.agent` 并释放 | grep 与 `npm test` |
| 类型检查、全量测试、i18n 检查、构建 | 0.4 依赖下的仓库 | 四条命令退出 0，全量用例通过 | 四条 npm 命令 |
| 溢出回收、溢出重试、成功不重试 | 0.4 依赖下的集成用例 | `CONTEXT_WINDOW_EXCEEDED` 触发回收并返回 `{ kind: 'retry' }`；成功请求不重试 | `npm test` 中驱动真实 Agent 的用例 |
| 旧事件兼容 | 源码与单测 | 仍监听 `agent/request-error` 并走同一回收路径 | 源码检查与单测 |
| 新关联键、旧关联键 | 客户端注入 | 两种键都声明；同名命名空间重复注入时目录只绑定一次 | `tests/client-pure.spec.ts` |
| 版本门槛、插件加载 | 本地候选 tarball 与隔离宿主内安装后的包清单 | 宿主 `0.4.0-rc.1` 接受并安装；安装后的 `package.json` 与候选 `package/package.json` 一致；Magic Context 胶囊可见 | gate 脚本断言宿主版本、manifest 一致性与胶囊 |
| 会话回复、设置区块、模型目录、客户端字节 | 隔离 Windows DSH Web `0.4.0-rc.1` + 本地候选 | 回环回复可见、设置区块可见、`/api/models/catalog` 返回 200、浏览器字节与候选一致 | 隔离 gate 脚本与证据 JSON |
| 隔离边界 | gate 运行环境与插件配置 | `DSH_HOME`、用户目录、npm/pnpm 写目标与插件 `dataDir` 都在隔离根内；Node 满足宿主 `engines.node` | gate 脚本逐项断言并写入证据 JSON |
| 文档同步、证据边界、压缩范围结论 | 文档 diff | 只把 `0.4.0-rc.1` 标为 Windows `web` 已验证；旧版本声明未被扩大；契约 Status 与 §7 记录 T46 证据；§5 与配置文档未无依据扩展到 0.4 | 文档 diff 复核与结果报告审计 |
| 计划关卡、交付边界、不发布 | 实施开始前与交付结束时 | 计划批准前无产品文件改动；结束时只有本地提交，无 npm publish、远端推送或 tag | 计划与报告复核，`git status`、`git log`、`git tag` |
| 失败记录、失败表述 | 任一检查失败 | 报告写出首个失败点，不写运行通过 | 结果报告复核 |

Verify: 在全新隔离根的 Windows DSH Web `0.4.0-rc.1` 上安装本地候选 tarball；gate 断言宿主版本为 `0.4.0-rc.1`、Node 满足宿主 `engines.node`（`^24.22.3 || >=26.13.1`）、安装后的 `package.json` 与候选 tarball 的 `package/package.json` 一致、Magic Context 已加载；新建会话完成一轮回环模型回复，再打开 Settings → Magic Context；证据 JSON 记录回环回复、设置区块可见、状态 200 的 `POST /api/models/catalog`、浏览器客户端字节与候选 tarball 的 `package/lib/client.js` 一致，以及 `DSH_HOME`、用户目录、npm/pnpm 写目标与插件 `dataDir` 都在隔离根内；本次只运行这一次最终宿主 gate，失败时记录首个失败点且不写运行通过；gate 只使用隔离根，不改写日常 `web` profile 与会话数据。

## References

- parent — _bmad-output/initiative-dsh-magic-context/initiative-dsh-magic-context.md, Invariants / Boundaries / Done when
- T44 兼容票 — _bmad-output/initiative-dsh-magic-context/tickets/story-support-dsh-0-3-0-rc-3.md, Description / Notes
- T45 兼容票 — _bmad-output/initiative-dsh-magic-context/tickets/story-dsh-0-3-0-rc-2-dsh-go.md, Description / Notes
- contract — docs/dsh-plugin-settings-ui-contract.md, Status / §3 / §5 / §6 / §7
- 宿主升级指南 — `@deepseek-ai/dsh@0.4.0-rc.1` 包内 `docs/upgrade-guide/v0.4.0-alpha.2/agent-loop-create/guide.md`（`ctx.agentLoop.create` 改为 `ctx.agents.create`）
- 宿主升级指南 — `@deepseek-ai/dsh@0.4.0-rc.1` 包内 `docs/upgrade-guide/v0.3.0-rc.4/agent-request-finish-event/guide.md`（`agent/request-error` 改为 `agent/request-finish`）
- 宿主升级指南 — `@deepseek-ai/dsh@0.4.0-rc.1` 包内 `docs/upgrade-guide/v0.4.0-alpha.1/cordis-associate-colon/guide.md`（关联服务键改用 `:`）
- 宿主类型 — `@deepseek-ai/dsh-agent@0.4.0-rc.1` 的 `lib/types/index.d.ts`（`AgentRegistry.create` 与 `AgentHandle`）；`@deepseek-ai/dsh-agent-loop@0.4.0-rc.1` 的 README 与 `lib/types/index.d.ts`（`agents` 配置废弃）

## Notes

- 预取证（2026-12-27）：在临时副本把 `@deepseek-ai/*` devDependencies 切到 `0.4.0-rc.1`（cordis `4.3.0`、schemastery `3.21.0`）并重装，typecheck、`check:i18n`、build 通过；全量 85 文件 / 1066 用例中 1044 通过，22 例失败全部是 `TypeError: ctx.agentLoop.create is not a function`，分布在 historian-terminal、journal、maintenance-wiring、memory-promotion、memory-tool-bridge、phase1、phase2、poc 八个 spec。仓库产品代码未改动。
- 夹具迁移依据：`v0.4.0-alpha.2/agent-loop-create` 写明 `ctx.agentLoop.create()` 改为 `ctx.agents.create({ sessionId, agentOptions, meta })`，经 `handle.agent` 取用、`handle.dispose()` 释放；`dsh-agent-loop@0.4.0-rc.1` 的 README 与类型声明把 `agents` 配置标为废弃。`0.4.0-rc.1` 在升级指南目录中没有新增条目。
- 溢出回收迁移依据（评审后补，2026-12-27）：`v0.3.0-rc.4/agent-request-finish-event` 写明 `agent/request-error` 已随 `RequestErrorAction` 一起移除，改为每次模型请求后都派发的 `agent/request-finish` 瀑布；载荷 `failure` 改为 `reason`（失败时 `reason.kind` 为 `error` 或 `aborted`，详情在 `reason.failure`），`provider` 改为 `config`；监听方必须先按 `reason.kind` 过滤，否则会把成功的请求无限重发。插件 `src/index.ts:506` 与 `src/dsh/seams.ts:44` 监听的是旧事件，在 0.4 上不会被调用；类型检查查不出这一点，所以预取证没有暴露。
- 关联服务键迁移依据（评审后补，2026-12-27）：`v0.4.0-alpha.1/cordis-associate-colon` 写明关联服务键改用 `:`（`remote:<namespace>`），属性访问仍是 `ctx.remote.<namespace>`；0.4 的 cordis 仍静默把 `.` 规范化为 `:`，该兼容层会在后续破坏性发布移除。插件客户端 `src/client/index.js` 的三处 `ctx.inject(['remote', 'remote.models' | 'remote.session' | 'remote.credentials'])` 用的是旧键；旧宿主不认 `:` 键，所以迁移要两种键并存。
- 已核对不适用的 0.4 条目：`ctx.timer`（未使用）、`ctx.on` 布尔 `prepend`（未使用）、`declare module '@deepseek-ai/dsh-llm'`（未使用）、`SessionPersistence`（未实现）、`/client/directories`（未使用）。
- npm 上没有稳定版 `0.4.0`；本票目标是 `next` 标签的 `0.4.0-rc.1`。宿主 `latest` 仍是 `0.3.0-rc.5`，插件未声明它，不在本票范围。
- Risk: medium — 兼容声明、开发依赖、测试夹具与两处宿主契约都要跟进新宿主，适配不完整会让 DSH `0.4.0-rc.1` 上的安装或运行失败；本票不发布且以一次隔离宿主 gate 收口，故为中风险。
- 独立评审（2026-12-27，`deepseek-v4.1-flash` 只读）：结论 NEEDS CHANGES。已采纳：Requirements 补齐开发依赖与夹具迁移并拆成原子条款、文档同步与证据边界入需求、计划关卡与交付边界入需求、Verification 补宿主版本、Node 范围、安装 manifest 一致性与插件 `dataDir`、References 补 T45 并修正升级指南归属、补风险理由。未按原建议采纳的一条：评审建议「测试暴露不兼容时停在首个失败点、不改 `src/`」；核对升级指南后确认两处 `src/` 改动是 0.4 的既定迁移，因此改为把这两处写入需求与 `covers`，其余 `src/` 改动仍须停下报告。
- Assumption: `src/` 改动仅限 `agent/request-finish` 迁移与客户端关联服务键两处；若实施中出现这两处之外的 `src/` 改动需求，代理应停在首个失败点并向用户报告。
- Assumption: 文档只把 `0.4.0-rc.1` 写成「Windows `web` profile 已验证」，旧版本不带新的验证声明；设置页契约 §5 与 `docs/configuration.md` 的压缩接管范围结论在未核对 0.4 宿主源码前不改。
- Assumption: 关联服务键的双键方案若在计划审批时被用户否决，则先从本票移除对应两条需求再实施。
- initiative 的「宿主兼容与发布」能力行在 T46 完成后补记 `0.4.0-rc.1`（先写 `.memlog.md` 再由 SPEC 更新，不手改）。
