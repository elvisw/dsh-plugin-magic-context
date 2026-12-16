---
title: "适配 DSH 0.3.0-rc.3"
ticket: 44
created: '2026-12-16'
status: done
baseline_revision: '1e41757fcc90bd4b93fc7da08ca70eca2fb4b70b'
route: full
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: []
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

让 `@elvisw/dsh-magic-context` 能在 DSH `0.3.0-rc.3` 上通过版本门槛并正常使用，覆盖 Web 客户端模型目录迁移、宿主 0.3 测试夹具与依赖更新，以及在隔离 Windows Web 宿主上的单次验收。

## Boundaries & Constraints

**Always:** `engines.dsh` 只追加精确 `0.3.0-rc.3`，保留已有三条旧版本；客户端模型目录优先使用 `remote.models.catalog()`，保留 `remote.session.modelCatalog()` 回退；测试夹具的更新不改变插件运行时语义；宿主验收在全新隔离根内完成，固定 `DSH_HOME`、用户目录与 npm/pnpm 写目标并逐项断言；文档只把 `0.3.0-rc.3` 写成「Windows `web` profile 已验证」，旧版本不带新的验证声明；不打印或持久化凭据。

**Never:** 不删除旧 `engines.dsh` 条目，不放宽为 `^0.3.0`；不改插件数据 schema、配置键或 `cordis.patch.yml` 行结构；不修改日常 `web` profile 与会话数据；不推送、不打 tag、不发布 npm；不向 GitHub 写入开发计划或承诺；不提交截图；不把本地模拟模型与单元测试说成真实模型验收。

| 输入 | 预期 | 未达到时 |
|---|---|---|
| `package.json` | `engines.dsh` 为旧三项加精确 `0.3.0-rc.3`；devDependencies 为 `0.3.0-rc.3` 系列 | 停止，不自行收窄或改动兼容范围 |
| 全量测试 | 类型检查、全量测试、i18n、构建均通过 | 记录失败点，不将测试夹具失败写成兼容通过 |
| 隔离宿主验收 | Windows DSH Web `0.3.0-rc.3` 安装本地候选、真实会话、设置页、新目录 RPC、客户端字节均通过 | 记录首个失败点，不把安装成功写成运行通过 |

</frozen-after-approval>

## Code Map

- `package.json` / `package-lock.json`：`engines.dsh` 追加精确 `0.3.0-rc.3`，保留旧三项；`engines.node` 暂保留 `>=22.19`（插件代码兼容旧宿主，0.3 宿主自身 Node 要求另在文档说明）。devDependencies 对齐 `0.3.0-rc.3`，按 `CONTRIBUTING.md` 用精确版本（不用 `^`）：`@deepseek-ai/cordis` `4.2.1`、`@deepseek-ai/schemastery` `3.20.1`，并补齐直接测试依赖 `dsh-agent-loop-testkit`、`dsh-session-store`、`dsh-session-data`、`dsh-tool-registry-native`、`dsh-commands` 等。
- `.github/workflows/ci.yml` 与 `.github/workflows/release.yml`：0.3 宿主 Node 范围为 `^24.22.3 || >=26.13.1`；CI 改为支持范围内的 Node 24.22.3 与 26.x（不再以 Node 22 跑 0.3 依赖），发布工作流对齐到满足下限的显式版本并同步注释。
- `src/client/index.js`：模型目录请求抽象为 `remote.models.catalog()` 优先、`remote.session.modelCatalog()` 回退。`apply()` 采用两个分离的 `ctx.inject`：`['remote', 'remote.models']` 回调只在已注入的 `models` 命名空间上调用 `catalog()`；`['remote', 'remote.session']` 回调只在已注入的旧命名空间上检查并调用旧方法，避免访问未注入代理属性。`createModelCatalog().attach()` 幂等、优先新命名空间且能释放旧订阅/effect；旧宿主没有 `remote.models` 时只走旧回调。`tests/client-pure.spec.ts` 覆盖新路径、旧回退、错误、空目录、重复 attach/晚到命名空间和 Cordis 注入路径。
- `tests/`：优先保留同步 detached 会话夹具（只用 `Context + MemorySessionDataService + ArraySessionData(log, ctx.sessionData) + Session.fromData`），只在需要 Store 生命周期、`ctx.sessions` 或 `requestContext` 状态定义时改用 `createLiveSession` 异步夹具；所有挂载 `AgentLoop` 的 boot 夹具先挂 `MemorySessionDataService`。补齐 `tests/helpers/tools.ts` 以 `defineTool` 的 `output.schema`/`render` 替换宿主已移除的 `defineContentToolFixture`；工具测试挂根 `NativeToolRegistry`，工具列举用 `ctx.tools.getAll()`；命令测试改用 `createLiveSession`。涉及相关 spec 全部迁移，不改被测业务断言。
- 文档：`README.md` / `README.zh-CN.md` 的版本、Node 徽章与 Node 要求范围；`CHANGELOG.md` 未发布条目；`docs/dsh-plugin-settings-ui-contract.md` 的 Status/host baseline 行及 RPC/回退/证据基线相关段落（§3、§5、§6、§7 中现行描述）；`CONTRIBUTING.md` 的环境与 Node/CI 描述；`docs/configuration.md` 中现行基线引用（历史研究文档保持原样）；`vitest.config.ts` 旧基线注释在顺带确认时更新。README/CHANGELOG 只声明 `0.3.0-rc.3` 已在 Windows `web` profile 验证，不把旧宿主回退测试写成重新实测。
- `_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t44-0-3-0-rc-3/`：隔离 gate 脚本、证据与验收报告；复用 T42 的隔离启动与回环模拟响应思路，宿主改为全局安装的 `@deepseek-ai/dsh@0.3.0-rc.3`，更新版本断言、Node 版本断言（满足 `^24.22.3 || >=26.13.1`）、PROFILE/环境变量（`T42_*` → `T44_*`）和 0.3 Web 实际选择器。

## Tasks & Acceptance

- [x] 核对并更新 `package.json`、`package-lock.json`（旧三版保留、追加精确 `0.3.0-rc.3`；devDependencies 精确对齐 0.3.0-rc.3 并补齐直接测试依赖）与 CI/release 的 Node 版本矩阵；核对 devDependencies 安装后宿主 0.3 的直接/传递 peer 解析无误。
- [x] 修改 `src/client/index.js` 的模型目录注入与回退：两个独立 `ctx.inject` 只访问各自已注入命名空间；`attach` 幂等、优先 `remote.models.catalog()`、可回退 `remote.session.modelCatalog()` 并正确释放订阅；更新 `tests/client-pure.spec.ts` 覆盖新路径、旧回退、错误、空目录、重复/晚到注入，并补一个最小 Cordis 注入路径用例（不访问未注入命名空间）。
- [x] 迁移 `tests/` 夹具与直接依赖到 0.3 API：保留同步 detached 夹具的地方不改成异步；补 `MemorySessionDataService` 给 `AgentLoop` 夹具、补 `NativeToolRegistry` 根工具注册、`ctx.tools.getAll()`、`tests/helpers/tools.ts` 替换 `defineContentToolFixture`、live session 测试用 `createLiveSession`；不改变业务断言。跑通 `npm run typecheck`、`npm test`、`npm run check:i18n`、`npm run build`。
- [x] 在 `_bmad-output/.../acceptance-windows-dsh-t44-0-3-0-rc-3/` 写隔离 gate：新试验根安装 `@deepseek-ai/dsh@0.3.0-rc.3` 与本地 `npm pack` 候选，断言 Node 版本、DSH_HOME/用户目录/npm 与 pnpm 写目标在根内；用真实 DSH Web 打开会话并完成一轮回环模型对话；打开设置页验证 Magic Context 区块可见；在本次浏览器会话中观察并断言成功的 `POST /api/models/catalog` 请求（不要求点击设置页后才触发，避免 60s 目录缓存造成的波动）；断言浏览器收到的客户端字节与本地候选一致；保存证据并写报告。只跑一次最终宿主 gate。
- [x] 更新双语 README 的版本/Node 说明、当前设置页契约相关段落、`CONTRIBUTING.md` 与 `docs/configuration.md` 的现行基线描述、`CHANGELOG.md` 未发布条目；确认不夸大旧版本验证范围。
- [x] **在最终打包/gate 之前**做独立只读 diff review（`deepseek-v4.1-flash`）核对兼容回退、Cordis 注入、测试夹具迁移与隔离边界；只修复阻断问题，再统一 build/test 并冻结产品字节。最终 gate 后只允许文档/报告审计与收尾，不改产品字节；提交前运行 `git diff --check` 并同步计划与验收报告。

**Acceptance Criteria**

- 给定 `package.json`，`engines.dsh` 同时包含 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5` 与精确 `0.3.0-rc.3`；旧声明未被删除；测试开发依赖均为精确版本。
- 给定测试桩和最小 Cordis 注入路径，客户端模型目录优先使用 `remote.models.catalog()` 并解析返回分组；仅暴露 `remote.session.modelCatalog()` 时回退；两者皆缺时不抛错且保持 plain text；类型检查、全量测试、i18n 与构建通过。
- 给定隔离 Windows DSH Web `0.3.0-rc.3`，本地候选可安装并加载，真实会话可完成一轮对话，Magic Context 设置页可打开，浏览器会话观察到成功的 `/api/models/catalog` 请求，浏览器收到的客户端字节与本地打包字节一致；日常 profile 未被修改。

## Implementation Notes

- 2026-12-16：开票前在临时副本安装 `0.3.0-rc.3` 测试依赖做只读盘点：类型检查通过；旧测试 1060 例中 111 例因旧夹具 API 失败，核对后均落在测试夹具与一处真实客户端模型目录迁移；未改动仓库产品代码。
- 2026-12-16：独立子代理只读评审结论 NEEDS CHANGES。已确认并纳入计划的修正：客户端注入必须拆成两个独立 `ctx.inject` 且 `attach` 幂等，避免在未注入命名空间上访问代理属性；`dsh-tools@0.3.0-rc.3` 已确认无 `defineContentToolFixture`，需新增 `tests/helpers/tools.ts`；`AgentLoop` 夹具需先挂 `MemorySessionDataService`，直接测试依赖需显式精确钉住（含 `dsh-commands`）；CI/release 与文档范围漏项需补；宿主 gate 的 RPC 断言改为观察浏览器会话中的成功 `POST /api/models/catalog`，不绑定设置页点击后的缓存时序；独立 diff review 提前到最终 gate 之前以冻结产品字节。
- 2026-12-16：评审证据核对：`@deepseek-ai/dsh-api-settings-controller` 的 `models/catalog` 契约、`dsh-client-connection` 的 `/api/models/catalog` 请求路径、`dsh-tools` 导出集合已在全局宿主 0.3.0-rc.3 中确认；Windows 隔离 gate、pnpm/profile bootstrap 与 0.3 Web 设置入口选择器随后已实施实测（结果见下）。
- 2026-12-16：独立 diff review（`deepseek-v4.1-flash`）结论 NEEDS CHANGES：发现旧命名空间请求在途时新 `models` attach 未重载、effect 清理后 `attachedRank` 未重置两个产品缺陷，以及若干非阻断卫生项。已修复：为目录加载引入 generation token 使旧响应失效并重载新命名空间，cleanup 时重置 attach 状态并释放旧订阅；补充在途升级与 effect 释放重挂回归测试；清理未用测试 import 与 `tests/helpers/tools.ts` 类型；文档范围补 `CONTRIBUTING.md` 英文前提并同步 covers。修复后重跑 `typecheck`、全量 `npm test`（85 files / 1066 tests）、`check:i18n`、`build` 均通过；产品字节冻结后再打包与跑隔离 gate。
- 2026-12-16：隔离 Windows Web gate 通过：`@deepseek-ai/dsh@0.3.0-rc.3` + 本地候选 tarball（4,075,691 bytes，SHA-256 `a0d4f8ee...`），Windows `web` profile `t44`，Node v26.15.0，隔离根 `dsh-mc-t44-v5z3d152`。设置页 Magic Context 区块可见、`POST /api/models/catalog` 返回 200、浏览器客户端字节与候选一致；证据与边界见[验收报告](../acceptance-windows-dsh-t44-0-3-0-rc-3/acceptance-report.md)。首次预检因 corepack pnpm shim 在 `pnpm-config` 失败，改为优先独立 `pnpm.cmd` 后新根通过。未改动产品字节。

## 发布

- 已随 `@elvisw/dsh-magic-context@0.18.16` 发布。registry tarball 与本地冻结候选一致，日常 `web` profile 已升级到 `0.18.16`；详见[发布证据](../acceptance-windows-dsh-t44-0-3-0-rc-3/evidence/release-0.18.16.json)。
