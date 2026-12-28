---
title: "适配 DSH 0.4.0-rc.1"
ticket: 46
created: '2026-12-27'
status: done
baseline_revision: '1187890d28c39e43043064b70dd15498536f14e1'
route: full
route_source: pinned
risk: medium
review: medium
review_source: pinned
review_model: deepseek-v4.1-flash
lenses_ran: []
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

让 `@elvisw/dsh-magic-context` 在 DSH `0.4.0-rc.1` 上通过版本门槛并正常运行：把溢出应急回收与配额观测从宿主已移除的 `agent/request-error` 迁到 `agent/request-finish`（旧事件继续监听），让客户端同时声明 `remote:<name>` 与 `remote.<name>` 关联服务键，把测试夹具从 `ctx.agentLoop.create` 迁到 `ctx.agents.create`，把开发依赖对齐到 0.4，`engines.dsh` 追加精确 `0.4.0-rc.1`，同步文档，并在隔离 Windows Web 宿主上做一次验收；完成后本地提交，不发布、不推送。

## Boundaries & Constraints

**Always:** `engines.dsh` 只追加精确 `0.4.0-rc.1`，保留原有五条且顺序不变；`agent/request-finish` 监听对不处理的结束原因（`stop`、`tool-calls`、`max-tokens`、`aborted` 与未知 kind）返回 `next()`，只从 `reason.failure` 读失败、从 `config.provider` 读提供方；旧 `agent/request-error` 监听继续注册并与新监听共用同一溢出处理函数；客户端两种关联服务键并存，属性访问仍是 `ctx.remote.<name>`；夹具迁移不改变被测业务断言；宿主验收在全新隔离根内完成，固定 `DSH_HOME`、用户目录、npm/pnpm 写目标与插件 `dataDir` 并逐项断言；文档只写有证据的结论（`0.4.0-rc.1` 只写本次 Windows `web` profile 隔离验收，旧版本沿用既有声明），设置页契约 §5 与 `docs/configuration.md` 的压缩接管范围结论只有核对 0.4 宿主源码一致后才扩展；不打印或持久化凭据。

**Never:** 不删除旧 `engines.dsh` 条目，不放宽为 `^0.4.0`；不改插件数据 schema、配置键、`cordis.patch.yml` 行结构；不改两处宿主契约迁移之外的 `src/` 行为；不修改日常 `web` profile 与会话数据；不推送、不打 tag、不发布 npm；不向 GitHub 写入开发计划或承诺；不提交截图；不把本地模拟模型与单元测试说成真实模型验收；不在 gate 通过前把文档写成「已验证」。

| 输入 | 预期 | 未达到时 |
|---|---|---|
| `package.json` / `package-lock.json` | `engines.dsh` 为旧五条加精确 `0.4.0-rc.1`；16 个 `@deepseek-ai/dsh-*` devDependencies 精确为 `0.4.0-rc.1`，cordis `4.3.0`、schemastery `3.21.0`；安装可解析 | 停止，不自行收窄或改动兼容范围 |
| 0.4 宿主契约 | `agent/request-finish` 对非失败原因放行；`CONTEXT_WINDOW_EXCEEDED` 触发回收并返回 `{ kind: 'retry' }`；旧事件仍走同一路径；客户端两种键都能注入 | 记录首个失败点；不把夹具层面的通过写成兼容通过 |
| 本地门禁 | typecheck、全量测试、`check:i18n`、build 全部通过 | 记录失败点，不把测试夹具失败写成兼容通过 |
| 隔离宿主验收 | Windows DSH Web `0.4.0-rc.1` 安装本地候选、会话回复、胶囊与设置区块、`/api/models/catalog`、客户端字节均通过 | 记录首个失败点，不把安装成功写成运行通过 |
| 文档 | 只把 `0.4.0-rc.1` 标为 Windows `web` 已验证；旧版本声明未被扩大 | 停下回报，不自行扩大结论 |

</frozen-after-approval>

## Code Map

- `package.json` / `package-lock.json`：`engines.dsh` 固定为 `0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.4.0-rc.1`；`engines.node` 保持 `>=22.19`；devDependencies 按 `CONTRIBUTING.md` 用精确版本：16 个 `@deepseek-ai/dsh-*` 从 `0.3.0-rc.3` 改到 `0.4.0-rc.1`，`@deepseek-ai/cordis` `4.2.1` → `4.3.0`，`@deepseek-ai/schemastery` `3.20.1` → `3.21.0`；`npm install` 刷新锁文件并核对直接/传递 peer 解析。
- `src/dsh/seams.ts`：`DSH_EVENTS` 增加 `requestFinish: 'agent/request-finish'`，保留 `requestError: 'agent/request-error'`；注释同步。
- `src/index.ts`：
  - 新增窄化类型 `RequestFinishPayload`（`reason: { kind: string; failure?: { code: string; message?: string } }`、`config?: { provider?: string }`、`signal?: { aborted: boolean }`、`agent?: { session: Session }`）。
  - 把现有 `on(DSH_EVENTS.requestError, …)` 的监听体（当前 506–630 行）抽成一个共用函数 `overflowLane(payload, next)`，旧事件原样注册；新事件注册一个薄适配器：`reason.kind !== 'error'` 或没有 `reason.failure` 时直接 `return next()`，否则以 `{ failure: reason.failure, provider: config?.provider, signal, agent }` 调用共用函数。
  - 配额观测在新事件上从 `config.provider` 读取。
  - journal 的 `scope: 'request-error'` 标签保持不变（既有 journal 行与断言依赖它）。
  - 更新 125、444、509、522 行的注释。
- `src/dsh/emergency.ts`、`src/dsh/maintenance-wiring.ts`、`src/core/route-health.ts`：只改注释，写明两个事件。
- `src/client/index.js`：`attachModelCatalog` 改为四次注入 `['remote', 'remote:models']`、`['remote', 'remote.models']`、`['remote', 'remote:session']`、`['remote', 'remote.session']`，每个回调只读自己已注入的命名空间；约 5262 行的凭据注入增加 `['remote', 'remote:credentials']`。`catalog.attach` 的 rank 幂等保持不变，所以两种键解析到同一命名空间时只绑定一次。
- `tests/` 夹具（8 个 spec、10 处调用）：`ctx.agentLoop.create(id, options, meta)` 改为 `const handle = await ctx.agents.create({ sessionId: id, agentOptions: options, meta }); const agent = handle.agent`；涉及 historian-terminal、journal、maintenance-wiring、memory-promotion、memory-tool-bridge、phase1、phase2、poc；boot 夹具已挂 `AgentRegistry` 与 `AgentLoop`，teardown 仍用 `ctx.fiber.dispose()`，逐个核对是否有单独释放 Agent 的写法。
- 新增/更新的测试：
  - `tests/maintenance-wiring.spec.ts`：保留现有手工派发 `agent/request-error` 的链路用例（旧事件证明）；新增一个 `agent/request-finish` 孪生用例（`reason: { kind: 'error', failure: { code: 'QUOTA', … } }`、`config: { provider: 'mock' }`）断言同样的配额保持；新增 `reason.kind === 'stop'` 的放行用例。
  - `tests/phase1.spec.ts`（或新 `tests/request-finish.spec.ts`）：真实 Agent + 脚本化适配器在工具结果已被打 tag 后抛出 `LlmError(…, 'CONTEXT_WINDOW_EXCEEDED')`；断言失败后的那一次请求带 `[dropped §N§]` 占位符、回合进入 idle、成功步骤不被重发（请求计数）。断言用独立期望值，不镜像实现公式。
  - `tests/client-pure.spec.ts`：更新注入键期望列表；新增「只有冒号键的宿主」「只有点键的宿主」「两种键解析到同一命名空间只绑定一次」三个用例。
- `scripts/dsh-doctor.mjs`：冒烟清单措辞从 `requestError 应急` 改为 `request-finish 应急`。
- `vitest.config.ts`：13–17 行的基线注释改为 `0.4.0-rc.1`。
- `PARITY.md`（329–330 行）：应急回收改为「`agent/request-finish` 瀑布，旧宿主保留 `agent/request-error`」，并修正引用的源码行。
- 文档（gate 通过后才写验证结论）：`README.md`（18–21 行）、`README.zh-CN.md`（17–20 行）、`CONTRIBUTING.md`（18、122 行）、`CHANGELOG.md` 未发布条目、`docs/dsh-plugin-settings-ui-contract.md`（Status 第 3 行、§3 第 62–63 行、§6 第 159 行、§7 第 168–169 行；§5 第 130 行仅在源码核对一致时改）、`docs/configuration.md`（第 15 行仅在源码核对一致时改）。
- `_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t46-0-4-0-rc-1/`：从 T45 复制 `run-host.py` 与 `ui-gate.cjs`，`T45` → `T46`、profile `t46`、临时根前缀 `dsh-mc-t46-`（含 `--resume-root` 前缀断言）、`msg_t46`、哨兵 `t46-not-a-real-key`；宿主版本断言改 `0.4.0-rc.1`，`engines.dsh` 断言含精确 `0.4.0-rc.1`，Node 范围断言不变，安装后 `package.json` 与候选 tarball 的 `package/package.json` 逐字节一致，`dataDir` 在隔离根内；宿主在独立临时前缀安装并写 `evidence/host-install.json`；证据 `evidence/ui-gate.json`，报告 `acceptance-report.md`。
- 不改：`.github/workflows/ci.yml` 与 `release.yml`（0.4 宿主 Node 范围仍是 `^24.22.3 || >=26.13.1`）、`cordis.patch.yml`、`docs/dsh-plugin-upgrade-followup.md`（历史文档）。

## Tasks & Acceptance

- [x] 用 `tickets.py` 把 T46 标为 `in-progress`（baseline `1187890d28c39e43043064b70dd15498536f14e1`）；按用户决定从 `main` 切出特性分支 `feat/dsh-0.4.0-rc.1`，HEAD 仍在 baseline，改动未提交。
- [x] 更新 `package.json` 并 `npm install` 刷新 `package-lock.json`；`engines.dsh` 追加精确 `0.4.0-rc.1`（旧五条保留）；16 个 `@deepseek-ai/dsh-*` 精确 `0.4.0-rc.1`，cordis `4.3.0`、schemastery `3.21.0`；锁文件 63 条 `resolved` 已从 `registry.npmmirror.com` 归一化为 `registry.npmjs.org`（基线全部是 npmjs），`npm ls --all` 退出 0。
- [x] 服务端迁移：`src/dsh/seams.ts` 增加 `requestFinish: 'agent/request-finish'`；`src/index.ts` 抽出 `overflowLane` 并双事件注册（新事件只处理 `reason.kind === 'error'` 且 `failure.code` 为字符串，provider 取 `config.provider`，`signal`/`agent` 透传）；更新 `src/index.ts` 125/460/525/653 等注释与 `emergency.ts`、`maintenance-wiring.ts`、`management-pass.ts`、`route-health.ts` 的注释。
- [x] 客户端双键注入：`src/client/index.js` 的 `attachModelCatalog` 四次注入（冒号/点各两条）；凭据注入抽成 `attachCredentials(ctx)` 返回读取函数，双键并存、按栈释放，已加入 `__diagnostics`。
- [x] 迁移 8 个 spec、10 处夹具到 `ctx.agents.create({ sessionId, agentOptions, meta? })` + `handle.agent`；teardown 仍走 `ctx.fiber.dispose()`；`scripts/phase-map.mjs` 的 `PHASE_BASE` 加入 `tests/request-finish.spec.ts`。
- [x] 补测试：`tests/request-finish.spec.ts` 3 例（真实 Agent 溢出回收/重试且成功不重发；旧事件仍回收；`stop`/`tool-calls`/`max-tokens`/`aborted`/未知 kind/非溢出 error/无 agent 全部透传）；`tests/maintenance-wiring.spec.ts` 配额链改用 `it.each` 覆盖新旧两事件；`tests/client-pure.spec.ts` 4 键期望、单键形态遍历、`attachCredentials` 3 例。
- [x] 四项本地门禁（评审修复后重跑）：typecheck 退出 0；全量 86 文件 / 1074 用例通过；`check:i18n` ALL PASS；build 退出 0（`lib/client.js` 已按最新 `src/client/index.js` 重新生成）。
- [x] **打包/gate 之前**独立只读 diff review 首轮（`deepseek-v4.1-flash`，子代理会话 `ses_d47e1edb0ffeZvEX9XUmKoDVCs`）：结论 NEEDS CHANGES，1 阻断（凭据双键无测试）+ 4 非阻断（`src/index.ts:125` 注释、版本边界措辞、锁文件 registry URL 噪声、gate 后文档待办）；全部已修（见 Implementation Notes）。修复复核已完成（见 Implementation Notes 与 Review）：结论 APPROVE，无阻断。
- [x] 写 T46 隔离 gate（复制并改名 T45 脚本）；在独立临时前缀安装 `@deepseek-ai/dsh@0.4.0-rc.1` 并写 `evidence/host-install.json`；`npm pack` 候选后只跑一次最终宿主 gate；保存证据并写报告。预检失败根不作为证据，修正 harness 后在新根重跑，不改产品字节。
- [x] gate 通过后只读核对 0.4 宿主 `@deepseek-ai/dsh-web-app` 的 `cordis.patch.yml` 与 `presets/*.patch.yml` 是否仍禁用根 `compaction-basic` 行并由 preset 挂载 `isolate.compaction`；一致才把 `0.4.0-rc.1` 写入契约 §5 与 `docs/configuration.md`，否则不改并在报告说明。
- [x] gate 通过后更新文档与注释（README ×2、CONTRIBUTING、CHANGELOG、设置页契约 Status/§3/§6/§7、PARITY、doctor 脚本、vitest 注释）；确认不夸大旧版本验证范围。
- [x] 收尾：本文件补 `Verification & AC Proof` 与 `Review`；`git diff --check`；只暂存本任务文件并本地提交到 `feat/dsh-0.4.0-rc.1`（不推送、不打 tag、不发布）；`tickets.py mark 46 done`（`note` 只对未开工票有效，结论记 `.memlog.md` 与本文件）。

**最小验证集（开工前写死）**

- 一条语义断言：`package.json.engines.dsh` 同时含精确 `0.4.0-rc.1` 与原有五条；`agent/request-finish` 监听对非失败原因返回 `next()`，对 `CONTEXT_WINDOW_EXCEEDED` 失败执行回收并返回 `{ kind: 'retry' }`。
- 一条真实用户路径：隔离 Windows DSH Web `0.4.0-rc.1` 安装本地候选 tarball，新建会话收到回环 fixture 回复 `Ready.`，Magic Context 胶囊与 Settings → Magic Context 区块可见，浏览器会话观察到 `POST /api/models/catalog` 返回 200，浏览器收到的客户端字节与候选一致。
- 只跑这一次新宿主 gate；不重跑 0.3 宿主 gate，不跑 Android 真机 gate。gate 断言在首次运行前定稿。

**Acceptance Criteria**

- 给定 `package.json` 与 `package-lock.json`，`engines.dsh` 为 `0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.4.0-rc.1`，旧声明未被删除；devDependencies 精确为 0.4.0-rc.1 系列（cordis `4.3.0`、schemastery `3.21.0`）。
- 给定 0.4 依赖下的测试，`ctx.agents.create` 夹具全部通过；`CONTEXT_WINDOW_EXCEEDED` 在 `agent/request-finish` 上触发回收并返回 `{ kind: 'retry' }`，成功请求不被重发，旧事件仍被处理；typecheck、全量测试、i18n 与构建通过。
- 给定客户端注入桩，只有冒号键、只有点键、两种键并存三种形态下模型目录与凭据命名空间都能绑定，且同一命名空间只绑定一次。
- 给定隔离 Windows DSH Web `0.4.0-rc.1`，本地候选通过版本门槛安装，安装后 `package.json` 与候选 manifest 一致，真实会话看到回环回复 `Ready.`，胶囊与设置区块可见，浏览器会话记录到状态 200 的 `POST /api/models/catalog`，浏览器收到的客户端字节与候选 tarball 一致，Node 满足宿主 `engines.node`，`DSH_HOME`、用户目录、npm/pnpm 写目标与插件 `dataDir` 都在隔离根内；日常 profile 未被修改。
- 文档只把 `0.4.0-rc.1` 写成 Windows `web` profile 已验证；不出现未经证明的 Android 真机或更高宿主版本兼容声明。
- 计划批准前没有产品文件改动；结束时只有本地提交，没有 npm publish、远端推送或 tag。

## Implementation Notes

- 预取证（2026-12-27，仓库产品代码未改动）：临时副本把 devDependencies 切到 `0.4.0-rc.1` 后 typecheck、`check:i18n`、build 通过；85 文件 / 1066 用例中 22 例失败，全部是 `TypeError: ctx.agentLoop.create is not a function`。
- 宿主契约（`@deepseek-ai/dsh@0.4.0-rc.1` 包内升级指南与类型）：
  - `v0.3.0-rc.4/agent-request-finish-event`：`agent/request-error` 与 `RequestErrorAction` 已移除；`agent/request-finish` 在每次模型请求后派发，载荷 `RequestFinishPayload = { agent, turn, step, attemptId, config, reason, usage?, startTime, endTime, retryPolicy, signal }`，`reason` 为 `stop | tool-calls | max-tokens | aborted | error`（后两者带 `failure: LlmFailure`），动作 `RequestFinishAction = { kind: 'retry'; beforeResend? } | undefined`；不按 `reason.kind` 过滤就返回 retry 会把成功请求无限重发。
  - `v0.4.0-alpha.1/cordis-associate-colon`：关联服务键改用 `:`；0.4 的 cordis 仍静默把 `.` 规范化为 `:`，该兼容层会在后续破坏性发布移除；旧宿主不认 `:` 键。
  - `v0.4.0-alpha.2/agent-loop-create`：`ctx.agents.create(options?)` 返回 `AgentHandle { agent, dispose() }`；`ctx.agents.get(id)` 仍返回裸 `Agent`。
  - 已核对不适用：`ctx.timer`、`ctx.on` 布尔 `prepend`、`declare module '@deepseek-ai/dsh-llm'`、`SessionPersistence`、`/client/directories`。
- 夹具现状：`boot` 夹具已挂 `AgentRegistry` 与 `AgentLoop`，`ctx.agents` 可用；`tests/helpers/mock-adapter.ts` 的脚本条目是函数时可以抛错，可用来制造一次 `CONTEXT_WINDOW_EXCEEDED` 失败。
- 现有 `tests/client-pure.spec.ts` 把注入键列表钉为 `['remote,remote.models', 'remote,remote.session']`，双键方案会改变这条期望（属于有意的契约变更）。
- 独立票面评审（2026-12-27，`deepseek-v4.1-flash`）结论 NEEDS CHANGES，已按评审修订票面；计划沿用 T44/T45 的「gate 前独立 diff review、冻结产品字节、gate 后只做文档与报告」顺序，并按 T45 的教训把「已验证」类文档放到 gate 通过之后。
- 用户决定（2026-12-27，计划审批）：批准计划；客户端关联服务键双键方案（`remote:<name>` 与 `remote.<name>` 并存）纳入本票；先切特性分支 `feat/dsh-0.4.0-rc.1` 并在该分支本地提交（不发布、不推送）。
- 复核前已验证的事实（2026-12-28）：用 `npm pack` 抽查已发布的 `@deepseek-ai/dsh-agent-loop` tarball，`0.3.0-rc.1`、`rc.2`、`rc.3`、`rc.4`、`rc.5` 的 `lib/index.js` 只含 `agent/request-error`（`request-finish` 0 处）；`0.4.0-alpha.1`、`alpha.2`、`alpha.3`、`rc.1` 只含 `agent/request-finish`（`request-error` 0 处）。即升级指南目录名 `v0.3.0-rc.4` 与已发布包不符：整个 0.3.0-rc 线（到 rc.5）都用旧事件，0.4.0-alpha.1 起用新事件。注释已按此事实修正（不再写「hosts up to 0.3.0-rc.4」）。抽查 tarball 在 `%LOCALAPPDATA%/Temp/opencode/dsh-mc-t46-probe/`（可删）。
- 锁文件镜像噪声：本机 `npm config get registry` 是 `https://registry.npmmirror.com/`；`npm install` 会把重解析包的 `resolved` 改写到该主机。基线锁 124 条全是 `registry.npmjs.org`；已把 63 条 `registry.npmmirror.com` 主机名改回 `registry.npmjs.org`（integrity 未变，`npm ls --all` 退出 0）。若再次跑 `npm install`，需要再检查/归一化。
- 独立 diff review 首轮（2026-12-28，`deepseek-v4.1-flash` 只读，子代理会话 `ses_d47e1edb0ffeZvEX9XUmKoDVCs`）：结论 NEEDS CHANGES。阻断：凭据双键注入无测试（原 `injectCredentials` 是 `apply` 内部闭包，未导出）；非阻断：`src/index.ts:125` 注释过时、版本边界措辞「hosts up to 0.3.0-rc.4」不准确、`package-lock.json` 混入 registry URL 改写、gate 后文档与 `PARITY.md:329`/`scripts/dsh-doctor.mjs:170`/`vitest.config.ts` 注释待更新。已全部修复（`attachCredentials` 抽出并导出到 `__diagnostics`，`tests/client-pure.spec.ts` 新增 3 条凭据用例；其余三项见上），修复后四项本地门禁全绿。
- 修复复核轮（2026-12-28）调用同一子代理 `ses_d47e1edb0ffeZvEX9XUmKoDVCs` 时返回 `code=insufficient_balance`（open-design 工作区需充值），未产出复核结论 → 待下一会话补做（或按 AGENTS.md 说明原因后改用 `general` + 其他模型）。复核重点：凭据 3 例是否非空洞（删掉冒号键注入或把释放改成直接清空是否会有断言失败）、`attachCredentials` 重构是否与 `apply` 原行为等价（`makeCard` 第三参从 `() => credentialsApi` 换成读取函数本身）、边界注释与锁文件归一化。
- 最后一次本地门禁（2026-12-28，评审修复后）：`npx vitest run` 86 文件 / 1074 用例通过；typecheck、`check:i18n`、build 均退出 0。
- 修复复核（2026-12-28）：原复核子代理会话不是当前会话的子会话，无法续接；`commandcode/deepseek/deepseek-v4.1-flash` 线路新建子代理返回余额不足；按 AGENTS.md 说明原因后改用同一模型 `deepseek-v4.1-flash` 的 `siliconflow-cn/deepseek-ai/DeepSeek-V4.1-Flash` 线路只读复核（子代理会话 `ses_d43311685ffeWXi1VyfCy2KEHu`），结论 APPROVE：凭据 3 例非空洞、`attachCredentials` 与 `apply` 原行为等价、边界注释与锁文件归一化均正确。唯一非阻断建议：`tests/client-pure.spec.ts:41-161` 的 `__diagnostics` 类型声明未列出 `attachCredentials`（`tsconfig.json` 排除 spec，typecheck 与测试均不受影响）；按 AGENTS.md「Suggest 默认进 backlog」未在本票顺手修改。
- gate 前冻结（2026-12-28）：仅改 `scripts/dsh-doctor.mjs:170` 的 `requestError 应急` 文案为 `request-finish 应急`（不在 tarball `files` 内，无运行时逻辑变化）；新建 `acceptance-windows-dsh-t46-0-4-0-rc-1/`，复制并改名 T45 的 `run-host.py`/`ui-gate.cjs`（`T46`/`t46`/`dsh-mc-t46-`/`msg_t46`/`t46-not-a-real-key`、宿主版本 `0.4.0-rc.1`），并在 `run-host.py` 新增插件 `dataDir` 与生成的 `plugin-data/dsh-magic-context.db` 必须位于隔离根的断言及证据字段；静态核对 0.4 宿主 `llm-deepseek`、`llm-deepseek-account`、`session-title-llm` 行 id 与前端选择器仍存在。
- 隔离宿主与最终 gate（2026-12-28）：在 `%LOCALAPPDATA%/Temp/opencode/dsh-mc-t46-host-rc1/` 以隔离环境与显式 `--registry https://registry.npmjs.org` 安装 `@deepseek-ai/dsh@0.4.0-rc.1`（`evidence/host-install.json`）；`npm pack` 候选 `@elvisw/dsh-magic-context@0.18.17` 为 4,076,751 bytes / 71 files / SHA-256 `30ff3fbec6880d5e7c0cbb1cc1a88fcc9b6e388d9bf9b3319687883ebbeb5bc6`，客户端 SHA-256 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`（276,677 bytes）；在隔离根 `dsh-mc-t46-n3kylscu`（profile `t46`，Edge `159.0.4402.78`）首次运行即通过（exit 0），证据 `evidence/ui-gate.json`、报告 `acceptance-report.md`，无预检失败根。
- 压缩范围源码核对（2026-12-28，只读）：安装后的 `@deepseek-ai/dsh-web-app@0.4.0-rc.1` `cordis.patch.yml:679-680` 仍禁用根 `compaction-basic`；`presets/{chat,cordis,minimal,ptc,standard}.patch.yml` 均以 `isolate.compaction: true` 挂载嵌套 `compaction-basic`，与合同结论一致，因此已把 `0.4.0-rc.1` 写入 `docs/dsh-plugin-settings-ui-contract.md` §5 与 `docs/configuration.md:15`。
- gate 后文档与收尾（2026-12-28）：更新双语 README、`CONTRIBUTING.md`、`CHANGELOG.md`（`[Unreleased]`，未 bump 版本）、设置页契约 Status/§3/§5/§6/§7、`PARITY.md`、`vitest.config.ts` 注释；gate 后仅改文档与报告，doctor 提示文案已在 gate 前修改（不在 tarball `files` 内）；`lib/` 与候选 tarball 运行时字节未变，未重跑宿主 gate 与本地产品门禁。

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
|---|---|---|---|
| 版本声明 | `package.json:34`; `package-lock.json:41` | 读取清单 | `engines.dsh` 含精确 `0.4.0-rc.1`，与 lockfile 根包一致 |
| 旧声明保留 | `package.json:34` | 读取清单 | `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.3.0-rc.2`、`0.3.0-rc.3` 均保留且顺序不变 |
| 版本门槛 | `acceptance-windows-dsh-t46-0-4-0-rc-1/run-host.py:138-140`; `evidence/ui-gate.json` | `run-host.py` 隔离 gate | 宿主 `0.4.0-rc.1` 通过版本门槛，本地候选安装成功，gate exit 0 |
| 插件加载 | `evidence/ui-gate.json` | gate 浏览器断言 | `pillMounted: true` |
| dsh 开发依赖 | `package.json:134-149`; `package-lock.json` | 读取清单 | 16 个 `@deepseek-ai/dsh-*` devDependencies 精确 `0.4.0-rc.1` |
| cordis 依赖 | `package.json:133`; `package-lock.json` | 读取清单 | `@deepseek-ai/cordis` = `4.3.0` |
| schemastery 依赖 | `package.json:150`; `package-lock.json` | 读取清单 | `@deepseek-ai/schemastery` = `3.21.0` |
| 夹具创建 | `tests/phase1.spec.ts:132,218,287`; `tests/historian-terminal.spec.ts:692`; `tests/journal.spec.ts:219`; `tests/maintenance-wiring.spec.ts:124`; `tests/memory-promotion.spec.ts:145`; `tests/memory-tool-bridge.spec.ts:376`; `tests/phase2.spec.ts:124`; `tests/poc.spec.ts:97`; `tests/request-finish.spec.ts:141,169` | grep `ctx.agentLoop.create`; `npx vitest run` | `ctx.agentLoop.create` 0 处；改用 `ctx.agents.create(...)`，86 文件 / 1074 用例通过 |
| 夹具取用 | 上述 8 个 spec 夹具 | `npx vitest run` | 从 `handle.agent` / `(...).agent` 取用，全部通过 |
| 夹具释放 | `tests/*` boot 夹具 teardown（`ctx.fiber.dispose()`） | `npx vitest run` | 用例结束释放所属 Context，全量通过（无泄漏失败） |
| 类型检查 | `src/**`, `tests/**` | `npm run typecheck` | 退出 0 |
| 全量测试 | `tests/**` | `npx vitest run` | 86 files / 1074 tests 通过 |
| i18n 检查 | `src/client/index.js` | `npm run check:i18n` | ALL PASS |
| 构建 | `tsconfig.build.json`, `scripts/copy-client.mjs` | `npm run build` | 退出 0；`lib/client.js` 与 `src/client/index.js` 字节一致（SHA-256 `0ef907fa...e8b9e`） |
| 溢出回收 | `src/index.ts:527,653-673`; `src/dsh/seams.ts:44-51`; `tests/request-finish.spec.ts:121-160` | `npx vitest run`（`request-finish.spec.ts` 及全量） | `CONTEXT_WINDOW_EXCEEDED` 在 `agent/request-finish` 上触发应急回收 |
| 溢出重试 | `src/index.ts:647-649`; `tests/request-finish.spec.ts:122-160` | `npx vitest run` | 回收产生 surface 进展时返回 `{ kind: 'retry' }`，下一次请求带占位符 |
| 成功不重试 | `src/index.ts:660-666`; `tests/request-finish.spec.ts:122-160` | `npx vitest run` | 成功请求不重发，请求计数不变 |
| 旧事件兼容 | `src/index.ts:654`; `tests/request-finish.spec.ts:161-195`; `tests/maintenance-wiring.spec.ts:317-365` | `npx vitest run` | 手工派发 `agent/request-error` 仍回收并返回 retry；配额链覆盖新旧事件 |
| 新关联键 | `src/client/index.js:1414-1436`; `src/client/index.js` 模型目录/会话/凭据注入 | `tests/client-pure.spec.ts:679-793` | `remote:models`、`remote:session`、`remote:credentials` 均声明并可注入 |
| 旧关联键 | `src/client/index.js:1414-1436` | `tests/client-pure.spec.ts:679-793` | `remote.models`、`remote.session`、`remote.credentials` 保留；三形态仍只绑定一次 |
| 会话回复 | `run-host.py:189-205`; `evidence/ui-gate.json` | gate 浏览器 + 回环 fixture | `loopbackReplyVisible: true`，`loopbackSessionFixtureReplied: true` |
| 设置区块 | `evidence/ui-gate.json` | gate 浏览器断言 | `settingsOpened: true`，`magicContextSectionVisible: true` |
| 模型目录 | `evidence/ui-gate.json` | gate 网络断言 | 9 次 `POST /api/models/catalog`，响应全部 200，`catalogOk: true` |
| 客户端字节 | `run-host.py:129-134`; `ui-gate.cjs:53-59,91`; `evidence/ui-gate.json` | gate 字节断言 | 浏览器字节 SHA-256 = `lib/client.js` = tarball `package/lib/client.js`（276,677 bytes） |
| 隔离边界 | `run-host.py:57-120,148-150,198-207`; `evidence/ui-gate.json` | gate 隔离断言 | npm prefix/cache/userconfig/globalconfig、pnpm globalconfig/store/path、`pluginDataDir`、`pluginDb` 均在隔离根；Node `v26.15.1` 满足 `^24.22.3 \|\| >=26.13.1` |
| 文档同步 | `README.md:18-22`; `README.zh-CN.md:17-21`; `CONTRIBUTING.md:15,18,122`; `CHANGELOG.md:10-22`; `docs/dsh-plugin-settings-ui-contract.md:3,62,130,161,172`; `docs/configuration.md:15` | 文档 diff 复核 | 只把 `0.4.0-rc.1` 写成 Windows `web` 已验证 |
| 证据边界 | 同上 | 文档 diff 复核 | 旧版本声明保留，未扩大到 Android 真机或更高宿主版本 |
| 压缩范围结论 | `docs/dsh-plugin-settings-ui-contract.md:130`; `docs/configuration.md:15` | 只读核对安装后的 `dsh-web-app@0.4.0-rc.1` 源码 | `cordis.patch.yml:679-680` 与 `presets/*.patch.yml` 结论一致后才写入 `0.4.0-rc.1` |
| 计划关卡 | `story-dsh-0-4-0-rc-1-result.md` frontmatter；用户决定记录 | 计划与实施记录复核 | 用户 2026-12-27 批准计划后才实施；基线 `1187890d` 保留 |
| 交付边界 | 分支 `feat/dsh-0.4.0-rc.1` | `git status --short`; `git log --oneline -1` | 仅本地提交，工作树只含本任务文件；提交后工作树干净 |
| 不发布 | 未运行 `npm publish` / `git push` / 打 tag | `git tag --points-at HEAD`；发布命令未执行 | 无 tag、无远端推送、无发布 |
| 失败记录 | `acceptance-report.md` | gate 运行记录 | gate 首次运行即通过，无失败根需要记录 |
| 失败表述 | `acceptance-report.md`; `evidence/ui-gate.json` | 报告与证据审计 | 证据 `passed: true` 且各项断言为 true；未把安装成功单独写成运行通过 |
| INV-4 | 文档与报告措辞 | 文档与报告审计 | 证据边界诚实：旧版本未重测、回环模型不计真实模型验收 |
| AC: 给定 `package.json` 与 `package-lock.json`，`engines.dsh` 为旧五条加 `0.4.0-rc.1` | `package.json:34`; `package-lock.json:41` | 读取清单 | 通过 |
| AC: 给定 0.4 依赖下的测试，`ctx.agents.create` 夹具全部通过；`CONTEXT_WINDOW_EXCEEDED` 触发回收并返回 retry，成功不重发，旧事件仍被处理；四项门禁通过 | `tests/**`; `src/index.ts` | `npm run typecheck`; `npx vitest run`; `npm run check:i18n`; `npm run build` | 通过（86 文件 / 1074 用例，其余退出 0 / ALL PASS） |
| AC: 给定客户端注入桩，仅冒号键、仅点键、并存三形态均可绑定且同一命名空间只绑定一次 | `tests/client-pure.spec.ts:679-793` | `npx vitest run` | 通过 |
| AC: 给定隔离 Windows DSH Web `0.4.0-rc.1`，本地候选通过门槛安装，manifest 一致，会话回环回复 `Ready.`，胶囊与设置区块可见，catalog 200，客户端字节一致，Node 满足范围，隔离边界与 dataDir 在根内，日常 profile 未改 | `acceptance-windows-dsh-t46-0-4-0-rc-1/evidence/ui-gate.json`; `evidence/host-install.json` | 隔离 gate | 通过（exit 0） |
| AC: 文档只把 `0.4.0-rc.1` 写成 Windows `web` profile 已验证；无 Android 真机或更高版本声明 | 文档 diff | 文档 diff 复核 | 通过 |
| AC: 计划批准前无产品文件改动；结束时只有本地提交，无 npm publish、远端推送或 tag | 计划审批记录；`git status`/`git log`/`git tag` | 记录与 git 命令复核 | 通过 |

## Review

- **Executed level:** medium（按 AGENTS.md 风险分级：一轮只读 diff review + 一轮修复复核）。
- **Reviewer target:** 首轮 `deepseek-v4.1-flash`（open-design 线路，子代理会话 `ses_d47e1edb0ffeZvEX9XUmKoDVCs`）；修复复核先尝试同一会话被拒（不是当前会话子会话），`commandcode/deepseek/deepseek-v4.1-flash` 新子代理返回余额不足；按 AGENTS.md 说明原因后改用同一模型经 `siliconflow-cn/deepseek-ai/DeepSeek-V4.1-Flash`（子代理会话 `ses_d43311685ffeWXi1VyfCy2KEHu`）。
- **首轮 verdict:** NEEDS CHANGES — 1 阻断（凭据双键注入无测试）+ 4 非阻断（`src/index.ts:125` 注释、版本边界措辞、锁文件 registry URL 噪声、gate 后文档与注释待办）；已全部修复并重跑四项本地门禁全绿。
- **修复复核 verdict:** APPROVE，无阻断；确认凭据 3 例非空洞（删掉冒号键注入或将释放改成直接清空会有断言失败）、`attachCredentials` 与 `apply` 原行为等价、边界注释与锁文件归一化正确。
- **Rejected / deferred findings:** `tests/client-pure.spec.ts` 的 `__diagnostics` 类型声明未列出 `attachCredentials`（非阻断 Suggest；`tsconfig.json` 排除 spec，typecheck 与测试不受影响；按 AGENTS.md Suggest 默认不进本票）。
- **Coverage gaps:** 无影响验收结论的缺口；`scripts/dsh-doctor.mjs` 文案与 gate 后文档项已在本会话完成；gate 断言在首次运行前定稿，最终宿主 gate 只跑一次。
- **后续事实与环境:** 命令与环境事实见同目录 `story-dsh-0-4-0-rc-1-handoff.md`。

## 发布

- 已随 `@elvisw/dsh-magic-context@0.18.18` 发布。发布提交 `cfa4a92944382f3ca2be75e4c4eab6d209411700`，CI run 52309116270 与 Release run 52309258290 通过；registry tarball 4,076,751 bytes、71 files、SHA-256 `8d9f72847d76ae1c073773f92a9729474fc69f3ff1193b76d7a43bd13d8a683f`，与本地 pack 逐文件一致；provenance 已核对。日常 `web` profile 本轮未改动。上游 v0.49.181 特性评估见 [`docs/upstream-port-candidates-2026-12-28.md`](../../../docs/upstream-port-candidates-2026-12-28.md)。详见[验收报告](../acceptance-windows-dsh-t46-0-4-0-rc-1/acceptance-report.md)与 [release-0.18.18.json](../acceptance-windows-dsh-t46-0-4-0-rc-1/evidence/release-0.18.18.json)。
