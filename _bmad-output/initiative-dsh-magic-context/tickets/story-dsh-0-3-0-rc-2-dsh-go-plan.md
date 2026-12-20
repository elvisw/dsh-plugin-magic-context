---
title: "适配 DSH 0.3.0-rc.2（dsh-go 内置宿主）"
ticket: 45
created: '2026-12-20'
status: done
baseline_revision: '70df46c0e3e4130e5d2fc4f92e55f30327efdcc0'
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

让 `@elvisw/dsh-magic-context` 在 dsh-go 内置的 DSH `0.3.0-rc.2` 上可声明、可安装、可加载并正常使用，同时保留现有 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5` 与 `0.3.0-rc.3` 声明。以最小变更追加精确版本声明和文档，并用一次隔离 Windows DSH Web `0.3.0-rc.2` 验收证明真实宿主路径。

## 边界与约束

**Always:** `engines.dsh` 只追加精确 `0.3.0-rc.2`，保留全部旧条目；`package-lock.json` 与 `engines.dsh` 同步；文档只写有证据的版本结论（`0.3.0-rc.2` 只写本次 Windows `web` profile 隔离验收，`0.3.0-rc.3` 沿用 T44 既有验证）；验收使用隔离根、独立 profile 与临时宿主安装，固定 `DSH_HOME`、用户目录、npm/pnpm 写目标并逐项断言；不改日常 DSH profile 与会话数据；不打印或持久化真实凭据。

**Never:** 不删除旧 `engines.dsh` 条目，不放宽为 `^0.3.0`；不修改插件运行时业务行为、数据 schema、配置键、`cordis.patch.yml` 行结构或 `src/`（除非 rc.2 真实验收证明存在必要产品缺陷，此时停止并回到计划确认）；不修改 dsh-go 宿主或 Android App；不把桌面 Web 验收说成 Android 真机验收；不在本票发布 npm、打 tag 或推送（需另行授权）；不向 GitHub 写入开发计划或承诺。

| 输入 | 预期 | 未达到时 |
|---|---|---|
| dsh-go 宿主锁与插件文档 | `runtime/locks/dsh-0.3.0-rc.2/package.json` 锁定 `@deepseek-ai/dsh@0.3.0-rc.2`；`docs/plugins/en/versions.md` 确认插件用 `engines.dsh` 声明支持宿主版本 | 记录差异并停下确认范围 |
| `package.json` / `package-lock.json` | `engines.dsh` 含精确 `0.3.0-rc.2` 且保留旧四项；锁文件同步 | 停止，不自行收窄范围 |
| 全量检查 | typecheck、全量测试、i18n、build 通过 | 记录失败点，不把测试通过写成宿主运行通过 |
| 隔离宿主验收 | Windows DSH Web `0.3.0-rc.2` 安装本地候选、会话、Magic Context 设置区块、`/api/models/catalog`、客户端字节均通过 | 记录首个失败点；不得将安装成功写成运行通过 |

## 取证与边界说明（实施前）

- **dsh-go 侧事实（只读 GitHub 核对）**：`ccch1mneyyy/dsh-Go@c6b58d342e640455e6832816eccff18d4b355525` 的 `runtime/locks/dsh-0.3.0-rc.2/package.json` 依赖 `@deepseek-ai/dsh: 0.3.0-rc.2`；`docs/plugins/en/versions.md` 写明「Also declare the DSH versions you support in `package.json` `engines.dsh` (DSH checks it on install).」。
- **rc.2 / rc.3 源码对比**：已下载并对比 `@deepseek-ai/dsh-api-settings-controller`、`dsh-api-session-controller`、`dsh-plugin-manager`、`dsh-app-boot` 的 `0.3.0-rc.2` 与 `0.3.0-rc.3` tarball，差异仅在 `package.json` 的版本字符串；`dsh-web-app` 的 `cordis.patch.yml` 无差异，`presets/chat.patch.yml` 仅增加 `optional-working-directory-context` 与 `tool-registry-native` 配置，不改变插件依赖的远程模型目录契约或 compaction 隔离结构。
- **rc.2 宿主 Node 要求**：`@deepseek-ai/dsh@0.3.0-rc.2` 的 `engines.node` 经 `npm view` 核对为 `^24.22.3 || >=26.13.1`，与 rc.3 相同；文档与 gate 统一使用该范围。
- **临时副本预取证**：将当前仓库（`70df46c`）复制到临时目录，把 `@deepseek-ai/*` devDependencies 从 `0.3.0-rc.3` 切到 `0.3.0-rc.2` 并删除临时 lock 重装后：`npm run typecheck` 通过，`npm test` 85 文件 / 1066 用例全部通过。因此预计产品运行时无需修改，缺口是宿主版本声明与 rc.2 真实宿主验收。该预取证没有在 rc.2 依赖下单独跑 `check:i18n` 或 `build`；验收报告会如实标注，最终 `check:i18n`/`build` 由主锁文件（rc.3 devDependencies）验证。
- **开发依赖基线**：保持 `package.json` 的 `@deepseek-ai/*` devDependencies 精确钉在 `0.3.0-rc.3`（当前开发基线）；不为了新增旧版本支持而降级主锁文件，也不引入双版本矩阵。rc.2 的单元兼容证据记录在验收报告；rc.2 宿主运行能力由隔离 gate 直接证明。
- **最小验证集（开工前写死）**：一条语义断言——`package.json.engines.dsh` 同时包含精确 `0.3.0-rc.2` 与原有四版本，且 `package-lock.json` 根引擎声明一致；一条真实用户路径——隔离 Windows DSH Web `0.3.0-rc.2` 安装本地候选 tarball 后，创建一轮会话并收到回环 fixture 回复、打开 Settings 看到 Magic Context 区块、浏览器会话观察到 `POST /api/models/catalog` 返回 200、浏览器收到的客户端脚本字节与候选 tarball 一致。仅此一项新宿主 gate；不重跑 rc.3 宿主 gate，不跑 Android 真机 gate。

## Code Map

- `package.json`：`engines.dsh` 固定为 `0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3`（只追加精确 `0.3.0-rc.2`，保留全部旧条目，顺序固定为上述顺序）；`engines.node` 保持 `>=22.19`；devDependencies 保持精确 `0.3.0-rc.3`（不降级）。
- `package-lock.json`：同步根 `packages[""].engines.dsh`；不改依赖树版本。
- `README.md` / `README.zh-CN.md`：安装段的 DSH 版本声明追加 `0.3.0-rc.2`；说明 DSH `0.3.0-rc.2` 与 `0.3.0-rc.3` 均要求 Node `^24.22.3 || >=26.13.1`；只声明 `0.3.0-rc.2` 在 Windows `web` profile 经 T45 验证、`0.3.0-rc.3` 沿用 T44 验证，旧版本条目继续保留声明；不宣称 Android 真机验证。
- `CONTRIBUTING.md`：环境要求表与英文前提中的 DSH 基线追加 `0.3.0-rc.2`，注明 devDependencies 仍精确钉 `0.3.0-rc.3`。
- `docs/dsh-plugin-settings-ui-contract.md`：更新 Status / host baseline 与证据基线处的当前版本描述，记录 T45 的 `0.3.0-rc.2` Windows `web` gate 证据；同步 §5 的现行宿主版本对照（`In DSH 0.2.2-rc.1 and 0.3.0-rc.2/rc.3`），不改 §7 历史 T13/T21/T44 验收记录原文。
- `docs/configuration.md`：压缩接管范围说明的现行版本对照补上 `0.3.0-rc.2`（依据 rc.2/rc.3 `dsh-web-app` 源码核对）；不扩大结论到其他版本。
- `CHANGELOG.md`：在 `Unreleased` 记录「增加 DSH 0.3.0-rc.2 声明与隔离宿主验收」；不 bump 版本、不发布。
- `_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t45-0-3-0-rc-2/`：从 T44 验收目录复用隔离 gate 脚本，改名为 T45、profile `t45`、环境变量 `T45_*`、临时根前缀 `dsh-mc-t45-`（包括 `--resume-root` 前缀断言 `dsh-mc-t45-`），将 `dsh_version` 断言改为 `0.3.0-rc.2`；同步改名 `msg_t44`/sentinel/提示文本等外观标记；脚本内继续断言 Node 满足 `^24.22.3 || >=26.13.1`、隔离根内 npm/pnpm 路径、候选 tarball 的 client 字节与安装后文件及浏览器字节一致。新增两项 gate 断言：安装后的 `package.json` 必须与候选 tarball 的 `package/package.json` 一致（至少验证 `engines.dsh` 含精确 `0.3.0-rc.2`，防止误装 registry 同字节包）；浏览器必须看到助手回环回复文本 `Ready.`，且 gate 退出前断言 `fixture.replied.is_set()`。被测宿主 `@deepseek-ai/dsh@0.3.0-rc.2` 在临时目录用独立隔离环境预安装（单独 `HOME`/`USERPROFILE`/`APPDATA`/`LOCALAPPDATA`/`npm_config_cache`/`npm_config_userconfig`/`npm_config_globalconfig`/`XDG_*`，不写日常 npm cache 或 DSH）；记录宿主版本、包清单 SHA-256、安装前缀与隔离路径到 `evidence/host-install.json`。gate 只运行一次；若出现 harness 预检失败，失败根不作为证据，修正 harness 后在新隔离根重跑，不改产品字节。证据写入 `evidence/ui-gate.json`，报告写入 `acceptance-report.md`，并保留 T44 式 caveat：浏览器观察到的 `/api/models/catalog` 是页面整体请求汇总，不逐条归因到插件；旧版本条目保留声明但本轮未重测。
- 不修改：`src/`、`lib/` 的预期运行时行为、插件数据库 schema、配置键、`cordis.patch.yml`、历史票面、日常 `web` profile、dsh-go 仓库；若隔离 gate 在 rc.2 暴露真实产品缺陷，立即停下并回报，不偷偷扩大到运行时改造。

## Tasks & Acceptance

- [x] 在 `package.json` 的 `engines.dsh` 追加精确 `0.3.0-rc.2`（保留 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.3.0-rc.3`），并同步 `package-lock.json` 根包引擎声明；断言 devDependencies 仍为精确 `0.3.0-rc.3`。
- [x] 更新 `README.md`、`README.zh-CN.md`、`CONTRIBUTING.md`、`CHANGELOG.md`、`docs/dsh-plugin-settings-ui-contract.md` 与 `docs/configuration.md` 的当前版本声明；只写有证据的验证边界，不提 Android 真机结论。
- [x] 创建 `acceptance-windows-dsh-t45-0-3-0-rc-2/`：复制并适配 T44 的 `run-host.py` / `ui-gate.cjs`/证据格式；在隔离临时前缀安装独立 DSH `0.3.0-rc.2` 宿主并写 `evidence/host-install.json`；在最终打包后执行一次隔离 Windows Web gate：本地候选安装且安装后的 package.json 与候选 manifest 一致、真实会话看到助手 `Ready.` 回复并断言 `fixture.replied.is_set()`、Magic Context 胶囊/设置区块可见、`POST /api/models/catalog` 200、浏览器客户端字节与候选一致；保存证据与报告。预检失败根不作为证据，修正 harness 后在新根重跑。
- [x] 运行最终检查：`npm run typecheck`、`npm test`、`npm run check:i18n`、`npm run build`；`npm pack` 生成候选并核对 `package.json.engines.dsh`/客户端字节；`git diff --check` 干净。记录临时副本中 devDependencies 切到 rc.2 的 typecheck/1066 用例结果到验收报告（或引用已有记录，不重复跑无变化矩阵）。
- [x] 实施前做一次独立只读计划评审（子代理）；实施后对最终 diff 做一次轻量只读复核，确认无运行时范围扩张、文档边界如实、gate 断言无误；只修阻断问题。
- [x] 收尾：用 `tickets.py mark ... 45 built`（验收通过后）并同步 ticket/gate/plan；提交本地变更，**不推送、不打 tag、不发布 npm、不改日常 `web` profile**。

**Acceptance Criteria**

- 给定 `package.json`，`engines.dsh` 为 `0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3`；旧声明未被删除；`package-lock.json` 的根包 `engines.dsh` 与之一致；devDependencies 仍精确为 `0.3.0-rc.3`。
- 给定隔离 Windows DSH Web `0.3.0-rc.2`，本地候选 tarball 能通过宿主版本门槛并安装，安装后 `package.json` 与候选 manifest 一致（含 `engines.dsh` 中的精确 `0.3.0-rc.2`）；真实会话看到助手回环回复 `Ready.` 且 `fixture.replied.is_set()` 为真；Magic Context 胶囊与设置区块可见；浏览器会话记录到成功的 `POST /api/models/catalog`；浏览器收到的客户端字节与候选 tarball 一致；日常 profile 未被修改。
- 文档均如实区分 `0.3.0-rc.2`（T45 Windows Web）与 `0.3.0-rc.3`（T44 既有）验证范围；不出现未经证明的 Android 真机或更高宿主版本兼容声明。
- 现有 `npm run typecheck`、`npm test`、`npm run check:i18n`、`npm run build` 通过；最终提交仅包含计划范围文件，且没有发布、tag、push 或日常 profile 修改。

</frozen-after-approval>

## Implementation Notes

- 2026-12-20：建票 T45 并完成只读预取证；当前仅完成票面与计划，尚未修改产品代码、文档或宿主环境，尚未运行最终 gate。
- 2026-12-20：独立只读计划评审结论 NEEDS CHANGES（无 blocker）。已将 4 项 should fix 纳入计划：(1) gate 等待并断言回环回复 `Ready.`/`fixture.replied.is_set()`；(2) gate 断言安装后 `package.json` 与候选 tarball manifest 一致；(3) 文档范围补 `docs/dsh-plugin-settings-ui-contract.md` §5；(4) 被测宿主预安装也使用隔离环境并记录 `evidence/host-install.json`。同时采纳 optional 建议：固定 `engines.dsh` 顺序、补全 T44→T45 改名清单、报告保留请求归因/旧版本未重测 caveat、预检失败根不作为证据。
- 2026-12-20：实施完成。`package.json`/`package-lock.json` 的 `engines.dsh` 固定为 `0.2.1-rc.1 || 0.2.2-rc.1 || 0.2.2-rc.5 || 0.3.0-rc.2 || 0.3.0-rc.3`，devDependencies 保持精确 `0.3.0-rc.3`；文档同步更新；`src/`/`lib/` 无 diff。独立 diff 评审发现 should fix「文档提前把 T45 写成已验证」及 optional 桌面端依据说明；随后最终 gate 通过并写入 `evidence/ui-gate.json`，报告 `acceptance-report.md` 落地并补充桌面端依据与 caveat。
- 2026-12-20：最终检查全部通过：typecheck；85 files / 1066 tests；check:i18n ALL PASS；build；候选 tarball 4,075,699 bytes / SHA-256 `12b98f38f326de71b169c92080734cb3cc69221f1233a1f1778e79fffc84803b`；客户端 SHA-256 `280f3fed482d834d8e40f26a563fc9da1db73e7ee98595fdac95150c76f47667`。隔离宿主 gate 在 `dsh-mc-t45-9qexir6j` 通过：`@deepseek-ai/dsh@0.3.0-rc.2`、Node v26.15.1、profile `t45`，回环回复 `Ready.` 可见且 fixture replied、胶囊/设置区块可见、`POST /api/models/catalog` 返回 200、客户端字节一致、安装 manifest 与 tarball 一致。首次预检因 nvm pnpm shim 失败，修正 `run-host.py` PATH 后在新根重跑，失败根不作为证据。

## 发布

- 已随 `@elvisw/dsh-magic-context@0.18.17` 发布。发布提交 `da44f017021802f3302cfe95343b7ff04f50048d`，CI run 50635510222 与 Release run 50635612651 通过；registry tarball 4,075,699 bytes、71 files、SHA-256 `54ffbb13a5c6d9767b52ed97df2b80aa9b02c8d1ca5ea1c1c4609aae7ec7a68a`，与本地 pack 字节一致；provenance 已核对。日常 `web` profile 已升级到 `0.18.17`，profile patch 未变。详见[验收报告](../acceptance-windows-dsh-t45-0-3-0-rc-2/acceptance-report.md)与 [release-0.18.17.json](../acceptance-windows-dsh-t45-0-3-0-rc-2/evidence/release-0.18.17.json)。
