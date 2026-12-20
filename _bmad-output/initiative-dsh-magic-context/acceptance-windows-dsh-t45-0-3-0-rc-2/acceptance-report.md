# T45 验收报告：DSH 0.3.0-rc.2（dsh-go 内置宿主）兼容声明

## 范围

本报告记录在隔离 Windows DSH Web `0.3.0-rc.2` 上对本地候选包的运行验收，以及类型检查、全量测试、i18n 检查与构建结果。候选包来自最终工作树的本地 `npm pack`，未发布、未推送、未修改日常 `web` profile。

- 宿主：`@deepseek-ai/dsh@0.3.0-rc.2`（`engines.node` 为 `^24.22.3 || >=26.13.1`）
- Node：`v26.15.1`
- 候选：`@elvisw/dsh-magic-context@0.18.16`（本地候选，`npm pack`）
- 宿主隔离安装根：`%LOCALAPPDATA%/Temp/opencode/dsh-mc-t45-host-rc2`（独立 `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`XDG_*`/npm cache/config，不写日常 npm cache 或 DSH）
- 宿主 gate 隔离根：`%LOCALAPPDATA%/Temp/opencode/dsh-mc-t45-9qexir6j`，profile `t45`
- 浏览器：Edge `159.0.4402.55`（Playwright `channel: msedge`）

## 证据

- 宿主安装证据：`evidence/host-install.json`
  - `@deepseek-ai/dsh@0.3.0-rc.2`，registry resolved entry `https://registry.npmjs.org/@deepseek-ai/dsh/-/dsh-0.3.0-rc.2.tgz`
  - integrity：`sha512-BJ0uIr5IzKTt3ngON6wwzl1SNTTmU4PMFmPO3lpaxOGgfk7Mrk765Xie+Wptmm7lK9wWVs004+iVaTmuPkAM/A==`
  - 宿主 `package.json` SHA-256：`362e3faa45ab8011a2fe5f2182f09fc5c508f4bcfeddc69fac1c16c75f273235`
  - 宿主安装锁文件 SHA-256：`940742a8c42b6076b5bdc872744d0c400feaf63068d03fcefa3c829efd04d749`
- 宿主 gate 证据：`evidence/ui-gate.json`
  - `dsh`：`0.3.0-rc.2`
  - `package`：`@elvisw/dsh-magic-context@0.18.16 (local candidate)`
  - `packageEnginesDsh`：`0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3`
  - `packageManifestSha256`：`ee397d18e2454125fb730b6b81d5528310147ce82891d568186ef19b511e5d0b`
- 候选 tarball：4,075,699 bytes，71 files，SHA-256 `12b98f38f326de71b169c92080734cb3cc69221f1233a1f1778e79fffc84803b`
- 客户端字节：`lib/client.js` = tarball `package/lib/client.js` = 浏览器收到字节，SHA-256 `280f3fed482d834d8e40f26a563fc9da1db73e7ee98595fdac95150c76f47667`，274,938 bytes

宿主 gate 记录：

- 使用隔离 profile `t45` 安装本地候选，安装前断言 npm prefix、npm cache/userconfig/globalconfig、pnpm globalconfig、pnpm store 及 `pnpm store path` 都落在隔离 gate 根内（见 `evidence/ui-gate.json` 的 `isolation`）。
- 安装后 `package.json` 与候选 tarball 的 `package/package.json` 逐字节一致，且 `engines.dsh` 包含精确 `0.3.0-rc.2`；这排除了误装 registry 上同版本同字节包的可能。
- 在真实 Web 页面中创建一轮会话，回环模拟模型返回 `Ready.`：浏览器看到助手回复（`loopbackReplyVisible: true`），宿主 fixture 也收到请求（`loopbackSessionFixtureReplied: true`）。
- 输入框 dock 的 Magic Context 胶囊已挂载（`pillMounted: true`）。
- 打开 Settings 并点击 Magic Context 导航后，Magic Context 设置区块可见（`settingsOpened`、`magicContextSectionVisible` 均为 `true`）。
- 本次浏览器会话中观察到 9 次 `POST /api/models/catalog`，记录到的响应全部为 HTTP 200（`catalogOk: true`；请求/响应列表见 `evidence/ui-gate.json`）。
- 浏览器收到的候选客户端脚本字节与本地构建及 tarball 内字节一致（`served` 中的 SHA-256 与候选一致）。

## 单元/构建检查

- `npm run typecheck`：通过
- `npm test`：85 files / 1066 tests 通过
- `npm run check:i18n`：ALL PASS
- `npm run build`：通过；`lib/client.js` 与 `src/client/index.js` 字节一致，`git diff -- src lib` 无变化
- 额外预取证：在临时副本将 `@deepseek-ai/*` devDependencies 切到 `0.3.0-rc.2` 并重装后，`npm run typecheck` 与 `npm test`（85 files / 1066 tests）通过；该预取证未在 rc.2 依赖下单独跑 `check:i18n`/`build`，两者由主锁文件（rc.3 devDependencies）验证。

## 边界与未覆盖

- 本次宿主验收只覆盖 Windows `web` profile 上的 DSH `0.3.0-rc.2`；`0.3.0-rc.3` 沿用 T44 的既有验收，`0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5` 继续保留声明但未在本轮重新实测。
- 这是桌面 DSH Web 隔离宿主验收，不是 Android 真机验收；dsh-go 宿主锁与插件 `engines.dsh` 契约已在 T45 计划取证中核对，但 Android App 真机运行不在本报告结论范围内。
- `docs/configuration.md` 与 `docs/dsh-plugin-settings-ui-contract.md` 把 rc.2 纳入 compaction 限制的源码对照范围：依据是 rc.2/rc.3 `dsh-web-app` 包的 `cordis.patch.yml` 无差异、presets 差异不涉及 compaction；桌面端沿用既有 T16/rc.3 源码核对，本轮没有新增桌面浏览器 gate。
- 回环模拟模型只用于让会话进入正常状态，不计入真实模型验收；未调用真实模型 API，凭据仅使用哨兵值 `t45-not-a-real-key`。
- 浏览器观察到的 `/api/models/catalog` 请求是宿主页面整体请求的汇总，不把每条请求单独归因到插件；插件调用新命名空间的路径由 `tests/client-pure.spec.ts` 的 Cordis 注入与回退用例覆盖。
- 宿主由 npm 在隔离前缀安装（npm 12 默认拦截了 4 个依赖安装脚本）；Web 验收所需路径通过，未声称覆盖被拦截脚本对应功能（例如终端 PTY）。
- gate 第一次预检在 `dsh-mc-t45-jx8mln1v` 的安装阶段停止：PATH 优先解析到 nvm 的 `pnpm` shim，而当前 Node 版本未通过该 shim 安装 pnpm；已在 `run-host.py` 中把独立 `pnpm.cmd` 所在目录前置到隔离环境的 PATH，未改产品字节，随后在全新隔离根 `dsh-mc-t45-9qexir6j` 复跑并通过。该预检失败根不作为验收证据。

## 正式发布

- T45 隔离 gate 在版本 bump 前的 `@elvisw/dsh-magic-context@0.18.16` 本地候选上完成；发布版本 `0.18.17` 仅增加版本号、发布文档与 CHANGELOG，运行时文件字节未变（registry tarball 的 `lib/client.js` SHA-256 仍为 `280f3fed482d834d8e40f26a563fc9da1db73e7ee98595fdac95150c76f47667`，`engines.dsh` 仍含精确 `0.3.0-rc.2`）。
- 发布提交：`da44f017021802f3302cfe95343b7ff04f50048d`（`chore(release): 0.18.17`）；[CI run 50635510222](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/50635510222) 在 Node 24.22.3 / 26.x 均通过。
- [`@elvisw/dsh-magic-context@0.18.17`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.17) 已成为 npm `latest`；[Release run 50635612651](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/50635612651) 的 tag/registry guard、typecheck、test、build、i18n、pack inspect 与 OIDC publish 全部通过。
- registry tarball 为 4,075,699 bytes、71 files，与本地 `npm pack` 产物 SHA-256 一致：`54ffbb13a5c6d9767b52ed97df2b80aa9b02c8d1ca5ea1c1c4609aae7ec7a68a`；integrity 为 `sha512-ZUj1SjKAEB9l5afzSbRiuvPYSHDL3gnxpUu6o6/c1Nedn+eD4ioRKK/y5Nqz+Z+yFGXmyIx6p2nQgR93PLkSeg==`。
- `dist.attestations` 含 npm publish 与 SLSA v1 声明；声明 subject SHA-512 与 registry tarball 实际 SHA-512 一致，workflow 为 `.github/workflows/release.yml`，invocation 指向 run 50635612651。
- 日常 `web` profile 已从 `0.18.16` 升级到 `0.18.17`；`cordis.patch.yml` SHA-256 未变，profile dependency 与安装版本均为 `0.18.17`，bundle 列表保留本插件，`--dump-config` 仍列出 `magic-context-dsh`。
- 发布核对证据：[evidence/release-0.18.17.json](evidence/release-0.18.17.json)。
