# T46 交接：适配 DSH 0.4.0-rc.1

日期：2026-12-28
工单：`story-dsh-0-4-0-rc-1-handoff.md` 同目录的 `story-dsh-0-4-0-rc-1.md`（票面）与 `story-dsh-0-4-0-rc-1-result.md`（实施计划，status `in-progress`）
分支：`feat/dsh-0.4.0-rc.1`（从 `main` 切出；`main` 未动）
当前 HEAD：`1187890d28c39e43043064b70dd15498536f14e1`（基线，改动全部**未提交**）

## 一、现在做到哪了

已实施并通过本地门禁（评审修复后重跑，2026-12-28）：

- `package.json` / `package-lock.json`：`engines.dsh` 追加精确 `0.4.0-rc.1`（旧五条保留）；16 个 `@deepseek-ai/dsh-*` devDependencies 精确 `0.4.0-rc.1`，`@deepseek-ai/cordis` `4.3.0`，`@deepseek-ai/schemastery` `3.21.0`；`engines.node` 与 `scripts` 未动。锁文件里 `resolved` 已全部归一化为 `registry.npmjs.org`。
- `src/dsh/seams.ts`：`DSH_EVENTS` 增加 `requestFinish: 'agent/request-finish'`，保留 `requestError: 'agent/request-error'`。
- `src/index.ts`：原 `agent/request-error` 监听体抽成 `overflowLane(payload, next)`；旧事件原样注册 `on(DSH_EVENTS.requestError, overflowLane)`；新事件注册薄适配器——`reason?.kind !== 'error'` 或 `failure` 不是带字符串 `code` 的对象时直接 `return next()`，否则以 `{ failure, provider: payload.config?.provider, signal, agent }` 调 `overflowLane`；`RequestErrorPayload` 改为可选字段，新增 `RequestFinishPayload`；相关注释已更新。
- `src/client/index.js`：`attachModelCatalog` 四次 `ctx.inject`（`remote:models`、`remote.models`、`remote:session`、`remote.session`）；凭据注入抽成 `attachCredentials(ctx)`（两种键 `remote:credentials` / `remote.credentials`，按 `sources` 栈跟踪，返回 `() => current` 读取函数），`apply` 里 `const credentialsApi = attachCredentials(ctx)` → `makeCard(scope, catalog, credentialsApi)`；`__diagnostics` 导出 `attachCredentials`。
- 8 个 spec（10 处）夹具从 `ctx.agentLoop.create(SessionId(id), options, meta?)` 迁到 `(await ctx.agents.create({ sessionId: SessionId(id), agentOptions: options, meta? })).agent`；teardown 仍用 `ctx.fiber.dispose()`：historian-terminal、journal、maintenance-wiring、memory-promotion、memory-tool-bridge、phase1（3 处）、phase2、poc。
- `scripts/phase-map.mjs`：`PHASE_BASE` 加入 `tests/request-finish.spec.ts`（`tests/phase-map.spec.ts` 要求全量 spec 必须登记）。
- 测试：`tests/request-finish.spec.ts` 新增 3 例（真实 Agent 内容驱动溢出→回收→`retry` 且成功请求不重发；手工派发旧事件 `agent/request-error` 仍回收并返回 `{ kind: 'retry' }`；`stop`/`tool-calls`/`max-tokens`/`aborted`/未知 kind/非溢出 error/缺 agent 的溢出全部透传）；`tests/maintenance-wiring.spec.ts` 配额链改 `it.each` 同时覆盖新事件（只给 `config.provider`）和旧事件；`tests/client-pure.spec.ts` 4 键期望、单键形态遍历、`attachCredentials` 3 例。
- 注释已更新：`src/dsh/emergency.ts`、`src/dsh/maintenance-wiring.ts`、`src/dsh/management-pass.ts`、`src/core/route-health.ts`、`src/index.ts`、`src/dsh/seams.ts`。
- 本地门禁（修复后最后一次）：`npm run typecheck` 退出 0；`npx vitest run` 86 文件 / 1074 用例全过；`npm run check:i18n` ALL PASS；`npm run build` 退出 0（`lib/client.js` 已是最新 `src/client/index.js` 的拷贝，`lib/` 被 git 忽略）。

已经做过、但**尚未闭环**的事：

1. **独立 diff review 首轮**（`deepseek-v4.1-flash` 只读子代理，sessionID `ses_d47e1edb0ffeZvEX9XUmKoDVCs`）：结论 **NEEDS CHANGES**，1 阻断 + 4 非阻断，均已修复（见上）。其非阻断建议 4「gate 后的文档/脚本更新」仍待做（见下文步骤 4）。
2. **修复复核轮**：向同一子代理 sessionID 发后续消息时返回 `code=insufficient_balance`（open-design 工作区需充值：https://open-design.ai/cloud/dashboard?workspaceId=ed802xys6ldw3qh3ns0sh57o&billing=recharge），**没有产出复核结论**。下一会话需要补做这一轮（见步骤 1）。
3. **T46 隔离宿主 gate**：尚未开始。`_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t46-0-4-0-rc-1/` 目录还不存在（见步骤 2）。
4. **gate 后的文档与收尾**：尚未开始（见步骤 3–5）。

关键事实（2026-12-28 用 `npm pack` 抽查已发布 tarball 得到，已写进注释）：

- `@deepseek-ai/dsh-agent-loop` 的 `0.3.0-rc.1`…`0.3.0-rc.5` 只派发 `agent/request-error`；`0.4.0-alpha.1`…`0.4.0-rc.1` 只派发 `agent/request-finish`。升级指南目录名 `v0.3.0-rc.4` 与已发布包不符，不要写「hosts up to 0.3.0-rc.4」。
- 本机 `npm config get registry` = `https://registry.npmmirror.com/`，基线锁文件 124 条 `resolved` 全是 `registry.npmjs.org`。再跑 `npm install` 会把 `resolved` 改写到 npmmirror，需要把 `https://registry.npmmirror.com/` 换回 `https://registry.npmjs.org/` 后再提交。

## 二、接下来要做的步骤

每一步按顺序做；`AGENTS.md` 的防过度验证规则适用：gate 断言首次运行前定稿、只跑一次最终宿主 gate、预检失败根不作为证据、不为过 gate 改产品字节。

### 步骤 1：补做修复复核（一轮）

- 先试向 `ses_d47e1edb0ffeZvEX9XUmKoDVCs` 发一条后续消息（若工作区已充值）。若仍报 `insufficient_balance`，按 `AGENTS.md` 说明原因（网关余额不足），改用可用模型新建子代理（如 `general` 不指定模型，或用户指定模型），只读复核下列内容：
  - 阻断项：`src/client/index.js` 的 `attachCredentials(ctx)` + `tests/client-pure.spec.ts` 的 `describe('attachCredentials — the optional credentials namespace')` 三例是否非空洞（删掉 `inject('remote:credentials')` 或把释放改成直接清空时是否有断言失败），三形态（仅冒号键、仅点键、并存）都覆盖、释放一个不误清另一个、全部释放后为空。
  - `attachCredentials` 重构是否与 `apply` 原行为等价。
  - `src/index.ts:125`、`src/dsh/seams.ts`、`src/index.ts:653`、`tests/maintenance-wiring.spec.ts` 注释是否与上述事件边界事实一致。
  - `package-lock.json` 是否只剩版本升级本身（`resolved` 全为 npmjs.org，无 npmmirror 残留）。
  - 结论应为 `APPROVE` 或 `NEEDS CHANGES`；有阻断才修，修完重跑四项本地门禁（`npm run typecheck`、`npm test`、`npm run check:i18n`、`npm run build`），然后冻结产品字节（之后只允许改文档/报告/注释类非运行时代码，或按 T45 的做法把纯注释改动也算作产品字节变化——**改任何 `src/` 或 `scripts/` 运行时文件都要重新 build 并重算候选 tarball**）。

### 步骤 2：T46 隔离宿主 gate（一次）

**前置事实与环境**

- Node `v26.15.1`（满足宿主 `engines.node` `^24.22.3 || >=26.13.1`），npm `12.2.3`；pnpm 通过 fnm multishell shim（`pnpm.cmd`），`run-host.py` 已带 T45 的修复（优先独立 `pnpm.cmd` 并前置 PATH）；Shell 里 `Get-Command node` 取 node 路径。
- 本机有 ms-playwright 浏览器缓存 `C:\Users\w_elv\AppData\Local\ms-playwright`（`chromium-1260` 等）与 Edge；门禁脚本用 `chromium.launch({ channel: 'msedge' })`，只需要一个 playwright **模块**（`require(process.env.T46_PLAYWRIGHT)`）。当前全局没有装 playwright，可在隔离 gate 根里装，例如（隔离环境变量下）：`npm install --prefix <gate-root>/pw playwright --no-audit --no-fund`（必要时 `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`，因为用系统 Edge），`--playwright` 传 `<gate-root>/pw/node_modules/playwright`。
- 宿主包已抽取在 `C:\Users\w_elv\AppData\Local\Temp\opencode\dsh-mc-t46-host-pkg\package\`（`@deepseek-ai/dsh@0.4.0-rc.1`，`bin: {"dsh":"lib/bin.js"}`，含 `docs/upgrade-guide/`）；`dsh-mc-t46-probe\` 是抽查用的 `dsh-agent-loop` tarball（可删）；`dsh-mc-t46-inv\` 是预取证副本（可删）。
- 模板：`_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t45-0-3-0-rc-2/{run-host.py,ui-gate.cjs,acceptance-report.md,evidence/host-install.json,evidence/ui-gate.json}`。

**2a. 创建 T46 gate 目录并改名复制**

新建 `_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t46-0-4-0-rc-1/`，复制 T45 的 `run-host.py`、`ui-gate.cjs` 并改名：

- `run-host.py`：docstring T45→T46；`PROFILE = "t46"`；临时根前缀 `dsh-mc-t46-`（`mkdtemp(prefix=...)` 与 `--resume-root` 断言两处）；`msg_t45`→`msg_t46`；哨兵 `t45-not-a-real-key`→`t46-not-a-real-key`；`dsh_version == "0.3.0-rc.2"` → `"0.4.0-rc.1"`；`engines.dsh` 断言里的 `"0.3.0-rc.2"` → `"0.4.0-rc.1"`（仍要求精确成员）；Node 范围断言保持不变（`^24.22.3 || >=26.13.1`）；环境变量名 `T45_URL`→`T46_URL`、`T45_CLIENT`→`T46_CLIENT`、`T45_PLAYWRIGHT`→`T46_PLAYWRIGHT`、`T45_EVIDENCE`→`T46_EVIDENCE`。
- 按计划再补一条断言：插件 `dataDir`（配置里的 `root / "plugin-data"`，以及插件生成的 db 路径如出现）必须 `is_relative_to(root)`，并把该相对路径写入证据 JSON 的 `isolation`（和现有 `checks` 一起）。
- `ui-gate.cjs`：`T45_*`→`T46_*`；输入文本 `'Set up the T45 host check.'`→`'Set up the T46 host check.'`。

**2b. 在独立前缀安装宿主 `@deepseek-ai/dsh@0.4.0-rc.1`**

- 隔离根：`C:\Users\w_elv\AppData\Local\Temp\opencode\dsh-mc-t46-host-rc1\`，按 T45 `host-install.json` 的 `isolation` 字段建 `home/ appdata/ localappdata/ tmp/ config/ data/ cache/ state/ npm-cache/ pnpm-store/ userconfig.npmrc globalconfig.npmrc`，清掉所有 `API_KEY|TOKEN|^DSH_|^NPM_CONFIG_|^PNPM_|PLAYWRIGHT_` 环境变量后再注入隔离值；前缀里 `host/` 为 `npm install` 前缀。**显式 `--registry https://registry.npmjs.org`**（本机默认 registry 是 npmmirror），记录 `evidence/host-install.json`（字段同 T45：`hostPackage`、`hostVersion` `0.4.0-rc.1`、`hostEngines`、`nodeVersion`、`npmVersion`、`installPrefix` `"host"`、`isolation`、`packageJsonSha256`、`lockSha256`、`resolvedEntry { version, resolved, integrity }`、`source`）。
- 安装后 `--dsh-bin` = `<宿主根>/host/node_modules/@deepseek-ai/dsh/lib/bin.js`；核对它的 `package.json` 版本为 `0.4.0-rc.1`。

**2c. 打候选包并运行 gate**

- 先确认 `lib/client.js` 是最新的（有 `src/` 改动就 `npm run build`）。
- `npm pack` 在仓库根执行，把 tgz 移到仓库外的隔离目录（如 `...\dsh-mc-t46-host-rc1\pack\`），避免未跟踪文件污染 `git status`。
- 运行：`python`/`uv run python _bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t46-0-4-0-rc-1/run-host.py --node <node.exe> --dsh-bin <.../lib/bin.js> --playwright <.../node_modules/playwright> --tarball <tgz> --client <repo>/lib/client.js --temp-root C:\Users\w_elv\AppData\Local\Temp\opencode --evidence <.../evidence/ui-gate.json>`。
- 0.4 宿主可能的变化点（若 gate 在这里失败，属于 harness 适配，不改产品字节，按 T45 报告的先例在新隔离根重跑；把改动与原因写进报告）：
  - `cordis.patch.yml` 里 T45 写的行 id：`magic-context-dsh`（插件行，`name` 为 `@elvisw/dsh-magic-context`）、`llm-deepseek`（`baseURL` 指向回环 fixture）、`llm-deepseek-account`（禁用）、`session-title-llm`（禁用）。先在安装后的宿主 `node_modules/@deepseek-ai/dsh-web-app` 或 `--dump-config` 输出里确认这些 id 仍存在；若改名需相应调整 `run-host.py` 的 patch。
  - `ui-gate.cjs` 的宿主选择器：`[data-shortcut-modal="settings"]`、`data-composer-input`、`[data-composer-dock] button[data-mc-surface]`（插件自己的属性）、`data-mc-section`（插件自己的属性）、按钮文案 `新建会话|New session`、对话框按钮 `继续|Continue`、`稍后配置|Configure later`、RPC `/api/models/catalog`。宿主侧的若变了按 0.4 前端源码调整。
- 成功后写 `acceptance-windows-dsh-t46-0-4-0-rc-1/acceptance-report.md`（仿 T45 报告结构：范围、宿主/Node/候选版本、隔离根、证据数字、边界与未覆盖、预检失败记录若有）。

### 步骤 3：gate 通过后——0.4 宿主 compaction 源码核对（只读）

- 读安装后的 `node_modules/@deepseek-ai/dsh-web-app`（或宿主包里对应包）的 `cordis.patch.yml` 与 `presets/*.patch.yml`，确认是否仍禁用根 `compaction-basic` 行并由 preset 挂载 `isolate.compaction`。
- 一致：才把 `0.4.0-rc.1` 加入 `docs/dsh-plugin-settings-ui-contract.md` §5 第 130 行附近与 `docs/configuration.md` 第 15 行的压缩接管范围结论。不一致：不改这两处，在报告里说明。

### 步骤 4：gate 通过后——文档与注释更新

只把 `0.4.0-rc.1` 写成「Windows `web` profile 已验证」，旧版本声明不扩大。要改的位置（行号为当前工作树大致位置）：

- `README.md` 18–21 行；`README.zh-CN.md` 17–20 行；`CONTRIBUTING.md` 18、122 行；`CHANGELOG.md`（未发布条目，新版本未定，不 bump 版本号，除非用户要求）。
- `docs/dsh-plugin-settings-ui-contract.md`：Status 第 3 行、§3 约 62–63 行、§6 约 159 行、§7 约 168–169 行（§5 第 130 行仅步骤 3 一致时改）。
- `PARITY.md` 329–330 行：应急回收改为「`agent/request-finish` 瀑布，旧宿主保留 `agent/request-error`」，并修正引用的源码行。
- `scripts/dsh-doctor.mjs` 约 170 行：把 `requestError 应急` 措辞改为 `request-finish 应急`（注意这是运行时脚本，改了要重新 `npm run build`？——`build` 只做 `tsc -p tsconfig.build.json && copy-client`，不改 `scripts/`；但 `npm pack` 会包含 `scripts/`，所以脚本改动要在打包**之前**做。推荐：把它挪到步骤 2 的 gate 之前和复核修复一起改完并冻结，避免 gate 后改到被打包的文件）。
- `vitest.config.ts` 13–17 行：注释基线改为 `0.4.0-rc.1`。
- 改完后重跑一次 `npm test`（配置注释改动不影响行为，可选）与 `git diff --check`。

### 步骤 5：收尾

- 在 `story-dsh-0-4-0-rc-1-result.md` 补 `## Verification & AC Proof` 与 `## Review` 两节（格式照 `_bmad/render/bmad-agent-dev/6bf7f6ba21f5/7a0a9be0379daa03eb3b/references/build.md` 与 `finalize.md`，先读）；更新任务清单勾选与 Implementation Notes（gate 结果、复核结论）。
- 更新 `.memlog.md`（事件行、决策行）；`tickets.toml` 的 T46 notes 按需补一条。
- `git add` 只加本任务文件：`package.json`、`package-lock.json`、`src/**`、`tests/**`、`scripts/phase-map.mjs`、`scripts/dsh-doctor.mjs`（若改）、`PARITY.md`、`vitest.config.ts`、`README*.md`、`CONTRIBUTING.md`、`CHANGELOG.md`、`docs/*`、`_bmad-output/initiative-dsh-magic-context/**`（含 `acceptance-windows-dsh-t46-0-4-0-rc-1/`、`.memlog.md`、`tickets.toml`、票面/计划/交接文件）。
- 在 `feat/dsh-0.4.0-rc.1` 上本地提交；**不推送、不打 tag、不发布 npm**。
- `uv run _bmad/method/scripts/tickets.py --project-root . mark 46 done`（`tickets.py note` 只对未开工的票有效，已开工会拒绝，结论写进 `.memlog.md` 与本文件；示例参见 T45 的 `story-dsh-0-3-0-rc-2-dsh-go-plan.md` 的 `status: done`）。
- 需要的话告知用户：分支上的提交、gate 证据路径、未推送状态。

## 三、新会话开工前需要知道的约定

- `AGENTS.md`：子代理做代码开发/评审优先 `deepseek-v4.1-flash`；不可用时说明原因再换；不打印凭据；不发布不推送；验收在隔离环境；gate 断言先定稿、只跑一次最终宿主 gate；改文档不重跑门禁。
- 项目记忆里的事实：`@deepseek-ai/dsh@0.4.0-rc.1` 存在、无稳定 `0.4.0`；宿主只加载 `engines.dsh` 声明了自身版本的插件。
- 本会话期间出现过「一次并发多条工具调用后会话中断、需用户说继续」的现象（多次出现，模型/网关侧或宿主侧未确诊）；新会话尽量一次只发少量工具调用、大输出分批读，被中断时以磁盘上的实际文件为准（用 git status / grep 确认上一步是否落盘）。
- `_bmad/render/bmad-agent-dev/6bf7f6ba21f5/7a0a9be0379daa03eb3b/references/` 下有 `build.md`、`finalize.md` 等流程说明，收尾前先读。

## 四、粘贴到新会话的交接提示词

```text
请继续项目 C:\Users\w_elv\Documents\dev\dsh-plugin-magic-context 的 T46「适配 DSH 0.4.0-rc.1」，走 BMad 流程（dev = Amelia / bmad-agent-dev，当前状态 in-progress）。

先读这些文件，再开工：
1. _bmad-output/initiative-dsh-magic-context/tickets/story-dsh-0-4-0-rc-1-handoff.md（交接说明：现状、后续步骤、命令与环境事实）
2. _bmad-output/initiative-dsh-magic-context/tickets/story-dsh-0-4-0-rc-1.md（票面）与 story-dsh-0-4-0-rc-1-result.md（实施计划，含已勾选进度与 Implementation Notes）
3. AGENTS.md（项目规则）与 _bmad/render/bmad-agent-dev/6bf7f6ba21f5/7a0a9be0379daa03eb3b/references/build.md、finalize.md

当前状态（2026-12-28）：
- 分支 feat/dsh-0.4.0-rc.1（HEAD 1187890d，改动未提交；main 未动）；计划已获用户批准：双键方案纳入本票、先切特性分支、本地提交、不发布不推送。
- 代码、依赖、夹具迁移、测试都已完成且本地门禁全绿（typecheck 0；npx vitest run 86 文件 / 1074 用例通过；check:i18n ALL PASS；build 0）。
- 独立 diff review 首轮（deepseek-v4.1-flash，子代理会话 ses_d47e1edb0ffeZvEX9XUmKoDVCs）结论 NEEDS CHANGES（1 阻断：凭据双键无测试 + 4 非阻断），已全部修复；但修复复核轮调用子代理时网关返回 insufficient_balance，复核未完成。
- 剩余：① 补做一轮只读修复复核（先试同一子代理会话，若仍余额不足按 AGENTS.md 说明原因后换模型/新子代理）；② 建 T46 隔离宿主 gate 目录（复制改名 T45 的 run-host.py / ui-gate.cjs），在隔离前缀安装 @deepseek-ai/dsh@0.4.0-rc.1 写 evidence/host-install.json，npm pack 候选后只跑一次最终宿主 gate，写证据与 acceptance-report.md（gate 前先把 scripts/dsh-doctor.mjs 的措辞与其它非文档类小修一起定稿，避免 gate 后改被打包文件）；③ gate 通过后只读核对 0.4 宿主 compaction 源码，才决定是否把 0.4.0-rc.1 写进契约 §5 与 docs/configuration.md；④ 更新 README×2、CONTRIBUTING、CHANGELOG、设置页契约、PARITY、vitest 注释；⑤ 收尾：补计划文件的 Verification & AC Proof / Review、记 .memlog.md、git diff --check、只暂存本任务文件并本地提交到 feat/dsh-0.4.0-rc.1（不推送、不打 tag、不发布），tickets.py mark 46 done。

注意事项：
- 本环境里 npm 默认 registry 是 npmmirror（跑 npm install 会把 package-lock.json 的 resolved 改写到 npmmirror，需要换回 registry.npmjs.org）；装 0.4 宿主用 --registry https://registry.npmjs.org。
- 之前的会话里偶尔一次并发多条工具调用会导致会话中断（原因未确诊），请一次只发少量工具调用，被中断后以磁盘文件为准先核对上一步是否落盘。
- 不要重跑 0.3 宿主 gate 或 Android 验收；不要改日常 web profile。
```
