# T44 验收报告：DSH 0.3.0-rc.3 适配

## 范围

本报告记录在隔离 Windows DSH Web `0.3.0-rc.3` 上对本地候选包的运行验收，以及实现阶段的单元测试、类型检查、i18n 检查与构建结果。候选包来自本地 `npm pack`，未发布、未推送、未修改日常 `web` profile。

- 宿主：`@deepseek-ai/dsh@0.3.0-rc.3`（`engines.node` 为 `^24.22.3 || >=26.13.1`）
- Node：`v26.15.0`
- 候选：`@elvisw/dsh-magic-context@0.18.15`（本地候选，`npm pack`）
- 隔离根：`C:\Users\elvis\AppData\Local\Temp\opencode\dsh-mc-t44-v5z3d152`，profile `t44`
- 浏览器：Edge `159.0.4402.55`（Playwright `channel: msedge`）

## 证据

- 宿主 gate 证据：`evidence/ui-gate.json`
- 客户端字节：`lib/client.js` = tarball `package/lib/client.js` = 浏览器收到字节，SHA-256 `280f3fed482d834d8e40f26a563fc9da1db73e7ee98595fdac95150c76f47667`，274,938 bytes
- 候选 tarball：`elvisw-dsh-magic-context-0.18.15.tgz`，4,075,691 bytes，SHA-256 `a0d4f8ee08730a119758dde73f8f32605065661c060597ad8c287d50f8f03327`

宿主 gate 记录：

- 使用隔离 profile `t44` 安装本地候选，安装前断言 npm prefix、npm cache/userconfig/globalconfig、pnpm globalconfig、pnpm store 及 `pnpm store path` 都落在隔离根内（见 `evidence/ui-gate.json` 的 `isolation`）。
- 在真实 Web 页面中创建一轮会话，回环模拟模型（`127.0.0.1` 的 loopback messages fixture）返回 `Ready.`，`loopbackSessionFixtureReplied` 为 `true`。
- 输入框 dock 的 Magic Context 胶囊已挂载（`pillMounted: true`）。
- 打开 Settings 并点击 Magic Context 导航后，Magic Context 设置区块可见（`settingsOpened`、`magicContextSectionVisible` 均为 `true`）。
- 本次浏览器会话中观察到 `POST /api/models/catalog`，所有记录的响应均为 HTTP 200（`catalogOk: true`；请求/响应列表见 `evidence/ui-gate.json`）。
- 浏览器收到的候选客户端脚本字节与本地构建及 tarball 内字节一致（`served` 中的 SHA-256 与候选一致）。

## 单元/构建检查

- `npm run typecheck`：通过
- `npm test`：85 files / 1066 tests 通过（含新增的 0.3 模型目录命名空间、旧回退、在途请求被新命名时重载、effect 释放后重新 attach 与畸形响应用例）
- `npm run check:i18n`：ALL PASS
- `npm run build`：通过；`lib/client.js` 与 `src/client/index.js` 字节一致

## 边界与未覆盖

- 本次宿主验收只覆盖 Windows `web` profile 上的 DSH `0.3.0-rc.3`；旧版本 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5` 继续保留声明，但未在本轮重新实测。
- 旧宿主 `remote.session.modelCatalog()` 回退由单元测试与 Cordis 注入路径测试覆盖，本报告不把它算作旧宿主实测。
- 回环模拟模型只用于让会话进入正常状态，不计入真实模型验收；未调用真实模型 API，凭据仅使用哨兵值 `t44-not-a-real-key`。
- 浏览器观察到的 `/api/models/catalog` 请求是宿主页面整体请求的汇总，不把每条请求单独归因到插件；插件调用新命名空间的路径由 `tests/client-pure.spec.ts` 的 Cordis 注入与回退用例覆盖。
- gate 第一次预检在 `pnpm-config` 步骤中止：PATH 命中了 corepack shim 而当前 Node 版本没有激活 pnpm；已将 `run-host.py` 的选择顺序改为优先独立安装的 `pnpm.cmd`，未改产品字节，随后在全新隔离根 `dsh-mc-t44-v5z3d152` 复跑并通过。该预检失败根不作为验收证据。
- 验收当时未提交、未推送、未打 tag、未发布 npm；验收后提交 `714dc5d` 已推送到 `origin/main`，CI run `49824647927` 在 Node 24.22.3 与 26.x 均通过。正式发布与日常 profile 升级记录见下文「正式发布」。

## 正式发布

- [`@elvisw/dsh-magic-context@0.18.16`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.16) 已成为 npm `latest`。[Node 24.22.3 / 26.x CI](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/49826240179) 与 [OIDC 发布](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/49826438085) 均通过。
- registry tarball 为 4,075,691 字节、71 个文件；与本地 `npm pack` 产物 SHA-256 一致，客户端 SHA-256 与 T44 隔离宿主实测字节一致。
- npm publish 与 SLSA v1 声明指向同一 tarball 摘要；SLSA 记录对应 `v0.18.16`、提交 `88d5d16` 与发布工作流。
- 日常 `web` profile 已从 `0.18.15` 升至 `0.18.16`。已安装客户端与 registry 一致，profile 补丁未被修改，有效配置列出了插件。发布核对复用既有浏览器验收，没有重新运行宿主 gate。
- 原始发布核对结果：[evidence/release-0.18.16.json](evidence/release-0.18.16.json)。
