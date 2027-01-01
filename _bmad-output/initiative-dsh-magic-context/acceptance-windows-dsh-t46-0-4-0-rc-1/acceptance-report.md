# T46 验收报告：DSH 0.4.0-rc.1 兼容声明

## 范围

本报告记录在隔离 Windows DSH Web `0.4.0-rc.1` 上对本地候选包的运行验收，以及类型检查、全量测试、i18n 检查与构建结果。候选包来自最终工作树的本地 `npm pack`，未发布、未推送、未修改日常 `web` profile。

- 宿主：`@deepseek-ai/dsh@0.4.0-rc.1`（`engines.node` 为 `^24.22.3 || >=26.13.1`）
- Node：`v26.15.1`
- 候选：`@elvisw/dsh-magic-context@0.18.17`（本地候选，`npm pack`；未 bump 版本）
- 宿主隔离安装根：`%LOCALAPPDATA%/Temp/opencode/dsh-mc-t46-host-rc1`（独立 `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`XDG_*`/npm cache/config 与 pnpm store；npm 安装显式加 `--registry https://registry.npmjs.org`，不写日常 npm cache 或 DSH）
- 宿主 gate 隔离根：`%LOCALAPPDATA%/Temp/opencode/dsh-mc-t46-n3kylscu`，profile `t46`
- 浏览器：Edge `159.0.4402.78`（Playwright `channel: msedge`）

## 证据

- 宿主安装证据：`evidence/host-install.json`
  - `@deepseek-ai/dsh@0.4.0-rc.1`，registry resolved entry `https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.4.0-rc.1.tgz`
  - integrity：`sha512-Z255EeeCHrUA7b/4Wp2nR0NvlpqN/rG2Yd3Axci4/7ddnvGd/gsjLcnGjVSIEDp07eav5ZRci3g16hSOmHbJfQ==`
  - 宿主包 `node_modules/@deepseek-ai/dsh/package.json` SHA-256：`fdcd0d4f848f3e881926104cfafecf4a818fdff482eb9a8ac1bcbfaef5d5c5e8`
  - 宿主安装锁文件 SHA-256：`2068fad7ca2452fd1ffcb3105cd21965e4e545f53c4393df3a7b7f55eb40a609`
- 宿主 gate 证据：`evidence/ui-gate.json`
  - `dsh`：`0.4.0-rc.1`
  - `package`：`@elvisw/dsh-magic-context@0.18.17 (local candidate)`
  - `packageEnginesDsh`：`0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3 || 0.4.0-rc.1`
  - `packageManifestSha256`：`9305cac7473e6c04f161af87d16e115663420452e4b508d52c00b35a8e128d6e`
- 候选 tarball：4,076,751 bytes，71 files，SHA-256 `30ff3fbec6880d5e7c0cbb1cc1a88fcc9b6e388d9bf9b3319687883ebbeb5bc6`
- 客户端字节：`lib/client.js` = tarball `package/lib/client.js` = 浏览器收到字节，SHA-256 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`，276,677 bytes

宿主 gate 记录：

- 使用隔离 profile `t46` 安装本地候选，安装前断言 npm prefix、npm cache/userconfig/globalconfig、pnpm globalconfig、pnpm store 及 `pnpm store path` 都落在隔离 gate 根内（见 `evidence/ui-gate.json` 的 `isolation`）。
- 断言宿主版本为 `0.4.0-rc.1`、Node `v26.15.1` 满足宿主 `engines.node`；插件 `dataDir`（`plugin-data`）和插件生成的 `plugin-data/dsh-magic-context.db` 都落在隔离 gate 根内（`isolation.pluginDataDir`、`isolation.pluginDb`）。
- 安装后 `package.json` 与候选 tarball 的 `package/package.json` 逐字节一致，且 `engines.dsh` 包含精确 `0.4.0-rc.1`；这排除了误装 registry 上同版本同字节包的可能。
- 在真实 Web 页面中创建一轮会话，回环模拟模型返回 `Ready.`：浏览器看到助手回复（`loopbackReplyVisible: true`），宿主 fixture 也收到请求（`loopbackSessionFixtureReplied: true`）。
- 输入框 dock 的 Magic Context 胶囊已挂载（`pillMounted: true`）。
- 打开 Settings 并点击 Magic Context 导航后，Magic Context 设置区块可见（`settingsOpened`、`magicContextSectionVisible` 均为 `true`）。
- 本次浏览器会话中观察到 9 次 `POST /api/models/catalog`，记录到的响应全部为 HTTP 200（`catalogOk: true`；请求/响应列表见 `evidence/ui-gate.json`）。
- 浏览器收到的候选客户端脚本字节与本地构建及 tarball 内字节一致（`served` 中的 SHA-256 与候选一致）。

## 压缩范围源码核对

- 只读核对安装后的 `@deepseek-ai/dsh-web-app@0.4.0-rc.1`：`cordis.patch.yml` 第 679–680 行仍禁用根 `compaction-basic` 行；`presets/{chat,cordis,minimal,ptc,standard}.patch.yml` 均挂载嵌套 `compaction` group，带 `isolate.compaction: true` 并声明 `compaction-basic`。
- 结论与既有宿主一致，因此把 `0.4.0-rc.1` 写入 `docs/dsh-plugin-settings-ui-contract.md` §5 与 `docs/configuration.md` 的压缩接管范围结论；该源码核对不新增浏览器 gate。

## 单元/构建检查

- `npm run typecheck`：通过（退出 0）
- `npx vitest run`：86 files / 1074 tests 通过（评审修复后最后一次本地门禁）
- `npm run check:i18n`：ALL PASS
- `npm run build`：通过；评审修复后 `lib/client.js` 与 `src/client/index.js` 字节一致（SHA-256 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`）
- gate 之后仅修改文档与报告；`scripts/dsh-doctor.mjs` 的提示文案已在 gate 之前修改（不在 tarball `files` 内，且不改变运行时逻辑）；`lib/` 与候选 tarball 的运行时字节未变，复用本次 gate 产物，未重跑宿主 gate。

## 边界与未覆盖

- 本次宿主验收只覆盖 Windows `web` profile 上的 DSH `0.4.0-rc.1`；`0.3.0-rc.3` 沿用 T44 的既有验收，`0.3.0-rc.2` 沿用 T45 的既有验收，`0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5` 继续保留声明但未在本轮重新实测；本轮未重跑 0.3 宿主 gate。
- 这是桌面 DSH Web 隔离宿主验收，不是 Android 真机验收；Android 真机运行不在本报告结论范围内。
- 回环模拟模型只用于让会话进入正常状态，不计入真实模型验收；未调用真实模型 API，凭据仅使用哨兵值 `t46-not-a-real-key`。
- 浏览器观察到的 `/api/models/catalog` 请求是宿主页面整体请求的汇总，不把每条请求单独归因到插件；插件的新关联服务键与回退路径由 `tests/client-pure.spec.ts` 覆盖，`agent/request-finish` 与旧事件的溢出回收由 `tests/request-finish.spec.ts` 与 `maintenance-wiring.spec.ts` 覆盖。
- 宿主由 npm 在隔离前缀安装（npm 12 默认拦截了 4 个依赖安装脚本）；Web 验收所需路径通过，未声称覆盖被拦截脚本对应功能（例如终端 PTY）。
- 预检失败记录：无。最终宿主 gate 在首个隔离根 `dsh-mc-t46-n3kylscu` 首次运行即通过；未改产品字节重跑。

## 正式发布

- T46 隔离 gate 在版本 bump 前的 `@elvisw/dsh-magic-context@0.18.17` 本地候选上完成；发布版本 `0.18.18` 仅增加版本号、发布文档与 CHANGELOG，运行时文件字节未变（registry tarball 的 `lib/client.js` SHA-256 仍为 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`，`engines.dsh` 仍含精确 `0.4.0-rc.1`）。
- 发布提交：`cfa4a92944382f3ca2be75e4c4eab6d209411700`（`chore(release): 0.18.18`）；[CI run 52309116270](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52309116270) 在 Node 24.22.3 / 26.x 均通过。
- [`@elvisw/dsh-magic-context@0.18.18`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.18) 已成为 npm `latest`；[Release run 52309258290](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52309258290) 的 tag/registry guard、typecheck、test、build、i18n、pack inspect 与 OIDC publish 全部通过。
- registry tarball 为 4,076,751 bytes、71 files，与本地 `npm pack` 产物 SHA-256 一致：`8d9f72847d76ae1c073773f92a9729474fc69f3ff1193b76d7a43bd13d8a683f`；integrity 为 `sha512-i4sddKNmMypmnn561yhbNm0TYPZHXz59RYTBPNgpZNW/er45JscWAX2nzwW71Au6/IiCCpNad8L267zz+OmOYA==`；解包 71 个文件逐文件 SHA-256 与本地 pack 一致。
- `dist.attestations` 含 npm publish 与 SLSA v1 声明；声明 subject SHA-512 与 registry tarball 实际 SHA-512 一致（`8b8b1d74a366332a669e7e7ad7285b366d1360f6475f3e7d4584c13cd82964d5bf7abe3926c716017da7cf05bbd40bbafc88820a935a77c2f6ebbcf3f8e98e60`），workflow 为 `.github/workflows/release.yml`，invocation 指向 run 52309258290。
- 日常 `web` profile 本轮未改动（沿用 T46 约束）。
- 发布核对证据：[evidence/release-0.18.18.json](evidence/release-0.18.18.json)。

### 0.18.19

- 本版本发布上游 Magic Context v0.49.181 首批三项低成本移植：`ctx_reduce` 指导语与提醒、显式记忆搜索 CJK 短词字面量兜底、journal 写入与镜像脱敏。改动不涉及宿主接缝、设置页、schema、配置键或压缩接管范围；沿用既有 T46 宿主验收结论，不重跑隔离宿主 gate（日常 `web` profile 未改动）。
- 本地门禁全部通过：`git diff --check` clean、`npm run typecheck` 退出 0、`npm test` 86 files / 1084 tests 通过、`npm run check:i18n` ALL PASS、`npm run build` 退出 0；本地候选 tarball 为 4,084,391 bytes、72 files。
- 发布提交：`94b41f0fbed8def13c3caf470fc19077de5a6656`（`chore(release): 0.18.19`）；[CI run 52318748251](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52318748251) 在 Node 24.22.3 / 26.x 均通过。
- [`@elvisw/dsh-magic-context@0.18.19`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.19) 已成为 npm `latest`；[Release run 52318968323](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52318968323) 的 tag/registry guard、typecheck、test、build、i18n、pack inspect 与 OIDC publish 全部通过。
- registry tarball 为 4,084,391 bytes、72 files，与本地 `npm pack` 产物 SHA-256 一致：`8b39a91ff0971af77bc2a0fee0e28f4707a204b42224c3470dd269b7a39db15c`；integrity 为 `sha512-IkelNWGF4BNPlq5QCnWyPTxS4QjVdF9nou8qVTFenbpakkiLe9kYEt7UcMXOhnZaCcEyc+PlPt59FAXEkC4chA==`；解包 72 个文件逐文件 SHA-256 与本地 pack 一致（新增 `lib/core/redaction.js`，故文件数由 71 增至 72）。
- `lib/client.js` SHA-256 仍为 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`；`engines.dsh` 仍含精确 `0.4.0-rc.1`。
- `dist.attestations` 含 npm publish 与 SLSA v1 声明；声明 subject SHA-512 与 registry tarball 实际 SHA-512 一致（`2247a5356185e0134f96ae500a75b23d3c52e108d5745f67a2ef2a55315e9dba5a92488b7bd91812ded470c5ce86765a09c13273e3e53ede7d1405c4902e1c84`），workflow 为 `.github/workflows/release.yml`，invocation 指向 run 52318968323。
- 发布核对证据：[evidence/release-0.18.19.json](evidence/release-0.18.19.json)。

### 0.18.20

- 本版本新增 `dsh-doctor` 的 SQLite 运行时 WAL reset 风险提示（上游 v0.49.96 移植），不涉及宿主接缝、设置页、schema、配置键或压缩接管范围；沿用既有 T46 宿主验收结论，不重跑隔离宿主 gate（日常 `web` profile 未改动）。
- 本地门禁全部通过：`git diff --check` clean、`npm run typecheck` 退出 0、`npm test` 87 files / 1087 tests 通过、`npm run check:i18n` ALL PASS、`npm run build` 退出 0；本地候选 tarball 为 4,084,378 bytes、72 files。
- 发布提交：`f5fb37539c568375cf24405dc97878944e65f24b`（`chore(release): 0.18.20`）；[CI run 52546286734](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52546286734) 在 Node 24.22.3 / 26.x 均通过。
- [`@elvisw/dsh-magic-context@0.18.20`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.20) 已成为 npm `latest`；[Release run 52546482429](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/52546482429) 的 tag/registry guard、typecheck、test、build、i18n、pack inspect 与 OIDC publish 全部通过。
- registry tarball 为 4,084,378 bytes、72 files，与本地 `npm pack` 产物 SHA-256 一致：`b212e1edca91a7e10d81cc4b73960b55052aaf95096e1875d218a3ef25e8c59b`；integrity 为 `sha512-gD7cfzGPOUF6nhmYwrQxIsDO/25PiQDeOQ8pKYJZuVRIL0uIK4wmZ8gIJnCT+rFn9cWayaXuNFfBUuYZqGCENw==`；解包 72 个文件与本地 pack 一致。
- `lib/client.js` SHA-256 仍为 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`；`engines.dsh` 仍含精确 `0.4.0-rc.1`。
- `dist.attestations` 含 npm publish 与 SLSA v1 声明；声明 subject SHA-512 与 registry tarball 实际 SHA-512 一致（`803edc7f318f39417a9e1998c2b43122c0ceff6e4f8900de390f29298259b954482f4b882b8c2667c808267093fab167f5c59ac9a5ee3457c152e619a8608437`），workflow 为 `.github/workflows/release.yml`，invocation 指向 run 52546482429。
- 发布核对证据：[evidence/release-0.18.20.json](evidence/release-0.18.20.json)。

### 0.18.21

- 本版本修复 DSH `0.4.0-rc.1` 每个 step 的 preview `systemPrompt.assemble()` 消耗 `ctx_reduce` 提醒状态、导致真正请求的 `refreshContext()` 返回空提醒的问题（T47，GitHub Issue #3）：preview 组装只计算提醒，不推进 tracker 状态或写日志；真正请求组装记录一次，同轮重复组装复用同一提醒。不涉及宿主接缝、设置页、schema、配置键或压缩接管范围；沿用既有 T46 宿主验收结论，不重跑隔离宿主 gate（日常 `web` profile 未改动）。
- 本地门禁全部通过：`git diff --check` clean、`npm run typecheck` 退出 0、`npm test` 87 files / 1087 tests 通过、`npm run check:i18n` ALL PASS、`npm run build` 退出 0；本地候选 tarball 为 4,084,767 bytes、72 files。
- 发布提交：`a43c71cd525cad7fa4fe18768354f591506aeb5f`（`chore(release): 0.18.21`）；[CI run 53165401049](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/53165401049) 在 Node 24.22.3 / 26.x 均通过。
- [`@elvisw/dsh-magic-context@0.18.21`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.21) 已成为 npm `latest`；[Release run 53165514691](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/53165514691) 的 tag/registry guard、typecheck、test、build、i18n、pack inspect 与 OIDC publish 全部通过。
- registry tarball 为 4,084,767 bytes、72 files，与本地 `npm pack` 产物 SHA-256 一致：`b16af5fc49da3ad2f30d53159d4d5650c2e44d16366042be589a5f93870b4a93`；integrity 为 `sha512-lLtEdxxwOqKjM0dO2B+1WwNXRFppHVWOKnt757IPezuMhwGTHFUb2waTu7wgEyo5JGEAjlq1LcajAwPEdoIy3Q==`；解包 72 个文件与本地 pack 一致。
- `lib/client.js` SHA-256 仍为 `0ef907fa274d8e4c6cf74a1cd59b6db6ec1d0c0b65affbf4f55156138f8e8b9e`；`engines.dsh` 仍含精确 `0.4.0-rc.1`。
- `dist.attestations` 含 npm publish 与 SLSA v1 声明；声明 subject SHA-512 与 registry tarball 实际 SHA-512 一致（`94bb44771c703aa2a333474ed81fb55b0357445a691d558e2a7b7be7b20f7b3b8c8701931c551bdb0693bbbc20132a392461008e5ab52dc6a30303c4768232dd`），workflow 为 `.github/workflows/release.yml`，invocation 指向 run 53165514691。
- 发布核对证据：[evidence/release-0.18.21.json](evidence/release-0.18.21.json)。
