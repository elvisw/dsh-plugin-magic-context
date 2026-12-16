---
type: initiative
title: dsh-magic-context
parent: none
status: in-progress
sources:
  - _bmad-output/initiative-dsh-magic-context/research-context-lifecycle/research-context-lifecycle.md
  - _bmad-output/initiative-dsh-magic-context/research-context-plugin-landscape/research-context-plugin-landscape.md
companions: []
---

# dsh-magic-context

## Description

Magic Context 在 DeepSeek Harness 上的移植与持续维护：为 DSH 会话提供上下文回收、原文恢复、持久记忆、历史摘要、设置与遥测，并覆盖声明支持的主机版本与 dsh-go Android 原生界面。

## Outcome

DSH 用户能够在不破坏原始历史的前提下回收早期工具输出，并按稳定引用恢复原文，同时在同一插件中配置、观测和管理记忆与摘要；维护者能够以可复核的隔离宿主证据发布兼容版本。

## OKRs

未设定需冻结的量化 OKR；交付以 `Done when` 的可验证门禁为准。

## Capabilities

| 能力域 | 交付内容 | 现有票据与证据 |
| --- | --- | --- |
| 可逆回收与恢复 | `ctx_reduce` 排队缩减；`ctx_expand` 按持久化 tag、事件范围或 message 返回原始内容，旧 tag 保持 no-op | T1–T3、T12；`tickets/recovery-contract.md` |
| 自动回收与手动运维 | 压力带回收与安全降级；`/ctx-flush` 强制落地 pending；`/ctx-wrapup` 压缩当前活跃历史 | T4、T11、T22 |
| 持久记忆与检索 | 跨会话项目记忆；FTS 与本地/远程向量混合检索；显式向量重建与 target-space 迁移；凭据库托管远程嵌入密钥 | T8、T19–T20、T24、T31、T37–T41 |
| Historian 与可观测性 | 分层历史摘要、reasoning effort、遥测视图与会话浮窗；中文为发布阻断 locale 的设置页 | T9、T13、T17–T18、T21、T42 |
| 宿主兼容与发布 | 独立包身份、DSH 0.2.2-rc.5 与 0.3.0-rc.3 适配、隔离宿主验收、SLSA provenance 发布与文档同步 | T6–T7、T15–T16、T26–T30、T35–T36、T43–T44 |
| dsh-go Android | 原生遥测/嵌入控制、凭据密钥入口、本地向量端到端验收、上下文组成环图 | T23–T25、T32；T33 blocked |

## Invariants

- **INV-1 — 原始历史保留:** The plugin shall preserve original events and raw tool content when reclaiming visible context.
- **INV-2 — 原文可核对:** The plugin shall return persisted raw content rather than summaries or tool reruns.
- **INV-3 — 引用与配对稳定:** The plugin shall preserve tool call-result pairing and stable tag or event identities during reclaim and restore.
- **INV-4 — 证据边界诚实:** The plugin documentation shall claim only host versions and limits supported by tests or isolated host gates.
- **INV-5 — 向量空间隔离:** The plugin shall fall back to FTS on remote embedding failure without using vectors from another embedding space.

## Done when

- 两份固定提交研究已被采纳为 `sources`；`tickets.py status` 报告 `has_spec: true` 且 `unadopted_runs` 为空，历史草案已在 `archive/` 明确归档。
- `npm test`、typecheck、i18n 检查和 build 在声明支持的 Node 矩阵上通过；隔离 DSH `web` profile 验收记录覆盖当前发布候选。
- 恢复契约（含 Historian 后原始恢复、`/ctx-flush`、`/ctx-wrapup`）的单元与隔离宿主证据与 `tickets/recovery-contract.md` 一致。
- 发布产物与 registry tarball 字节一致，provenance 指向该产物；README/CHANGELOG 与声明的主机版本、限制和中文设置文案同步。
- 受阻的 T33 完成或经用户确认 dropped 后，看板无未处理的 in-progress/blocked 票。

## Boundaries

- 非目标：从零重写 Magic Context 核心；本插件沿用上游设计与资产并选择性吸收修复。
- 非目标：承诺未验证的 DSH 版本、模型、操作系统或 dsh-go iOS；首期 dsh-go 范围仅 Android 本机引擎。
- 非目标：在 Web/Desktop 绕过宿主 preset 隔离接管 `compaction-basic`；该限制保持明确文档化，压缩开关只对 flat/headless 生效。
- 非目标：把摘要或工具重跑当作原文恢复，或承诺任意二进制/图片附件的字节级还原。
- 非目标：默认修改日常 DSH 安装或会话数据；验收必须使用隔离 profile。

## References

- research — [DSH 与 Magic Context 上下文生命周期源码研究](research-context-lifecycle/research-context-lifecycle.md)（固定提交源码证据，`sources`）
- research — [上下文插件竞品与开发价值评估](research-context-plugin-landscape/research-context-plugin-landscape.md)（竞品与路线研究，`sources`）
- contract — [恢复契约](tickets/recovery-contract.md)
- archive — [DSH Magic Context 产品需求草案（归档）](archive/prd-dsh-magic-context/prd-dsh-magic-context.md)
- archive — [Magic Context Settings Redesign（归档）](archive/ux-settings-redesign/ux-settings-redesign.md)

## 2026-11-10 研究输入与当前边界

- [竞品研究与后续补充](research-context-plugin-landscape/research-context-plugin-landscape.md)：不建议从零重做完整插件，优先验证现成方案和贡献差距。
- [Windows真实DSH隔离验收](acceptance-windows-dsh-2026-11-09/acceptance-report.md)：插件`dsh-plugin-magic-context@0.11.1`、宿主`0.2.2-rc.1`的基础回收/恢复和重启等场景通过，但现有原位恢复路径有requeue缺陷，Historian后旧tag入口不可达；不是完整产品验收通过。
- 上游反馈：[#13](https://github.com/wk544863858/dsh-plugin-magic-context/issues/13)区分现有原位恢复缺陷与“原文作为新工具结果返回”的优先建议；[#14](https://github.com/wk544863858/dsh-plugin-magic-context/issues/14)建议摘要后独立检索原文，不强求旧tag或撤销摘要。已提交不等于作者接受或修复。
- [现有PRD](archive/prd-dsh-magic-context/prd-dsh-magic-context.md)仍是草案，仅补充研究输入和待重评说明。独立移植/贡献上游/受限fork的正式定位、恢复契约和MVP范围尚未重新定案；原有需求、上游版本基线及阶段0计划不因Issue建议自动变更。
- 本次仅同步文档。未重跑模型实验，不改原始证据、测试脚本或产品代码，不新增实施授权。

## 2026-11-10 fork 轻量交接

- 用户已准备相邻的 `dsh-plugin-magic-context` fork；当前先用[轻量交接说明](handoff-fork-development/handoff-fork-development.md)复用本仓库研究，不迁移 BMad、不复制两套规划。
- 已只读核对本地 fork 基线；本阶段仅编写交接资料和核对入口，未修改 fork 或批准插件实现。恢复契约、任务范围及执行授权仍需后续确认；未来是否使用统一 workspace 按持续维护需要再定。

## 2026-11-11 新增功能建议输入

- 已提交 [#15：手动 /ctx-flush](https://github.com/wk544863858/dsh-plugin-magic-context/issues/15)，[源码核查与正文留档](acceptance-windows-dsh-2026-11-09/issue-ctx-flush.md)。插件已有自动队列处理，缺少用户强制处理 pending 并刷新相关缓存的入口；建议最迟下一次模型请求生效，不额外生成摘要，不替代 #13/#14。
- 本次未新增运行验收，不更改原始证据、FR 或阶段0范围。该建议尚待维护者及用户决策，不自动扩展 fork 首次接手或实施授权。

## 2026-11-13 转为自主维护并就地部署 BMad

- 用户决定：不再把作者回应、上游接受或合并 PR 作为目标，改为自主维护本 fork；仍保留选择性吸收上游修复的可能。此方向决定不等于自动授权基线升级、实现、安装、模型实验或发布。
- BMad 已就地部署在本仓库：`_bmad/` 为工作流脚本（仅 `config.toml` 纳入版本管理），规划与研究资料在 `_bmad-output/initiative-dsh-magic-context/`。原先存放在 `dsh-magic-context` 仓库的资料已整体迁入；该仓库转为归档，不再作为权威来源。
- 上文“2026-11-10 fork 轻量交接”中“不迁移 BMad、不复制两套规划”的描述自本节起失效；旧交接文档仅作历史记录。
- 2026-11-13 已完成 `dsh-plugin-magic-context@0.11.2` 的 DSH 隔离基线（T0-B）：安装、同进程/跨进程恢复、跨会话记忆、引擎注册通过；#13/#14 仍复现，8a/8b/8c 未覆盖。T0-A 上游运行取消，上游参考改用既有研究记录。详见 [0.11.2 验收报告](acceptance-windows-dsh-2026-11-13/acceptance-report.md)。
- 当前状态：恢复契约 T1 已签收；T2（#13 A）、T3（#14 + `message`）、T4（#15 `/ctx-flush`）、T5（保留期对齐）均已完成。后续按 BMad 流程逐项实施；0.11.2 可作为 DSH 可用基线，但不宣称历史始终可逆或运行级上游 parity。T3/T4 报告见 [T3 宿主验收](acceptance-windows-dsh-2026-11-14-t3-host/acceptance-report.md)、[T4 宿主验收](acceptance-windows-dsh-2026-11-14-t4-host/acceptance-report.md)。
- 会话层面的决策、纠错与未决事项整理在[会话与实验历史续接记录](session-continuity-2026-11-13.md)，供新会话快速接续；原始证据仍以验收报告与证据归档为准。

## Notes

- Decision: 2026-11-13 — 当前是 entry 型 initiative，先做 T1（契约），暂不建 epic；T1 签收后再建实现 epic，T2（#13 A）作为 tracer。
- Decision: 2026-11-13 — 不承诺兼容 fork 上游 `dsh-plugin-magic-context` 的既有行为；语义以原版 `cortexkit/magic-context` 为目标。Q1–Q5 已签收：A-only；V1 `tag` + `message`；`tags` deprecated；flush 下一次 preStep；移除 30 天 prune。见 `tickets/recovery-contract.md`。
- Decision: 2026-11-13 — T1 已完成；T2（#13 A）、T3（#14 + `message`）、T4（#15）、T5（保留期对齐）已建票，T2 为 tracer。Q2 的 `message` 拆到 T3，Q5 拆到 T5，交付顺序变化但目标不变。
- 注：T1 完成票内仍写 “T2–T4”，是签收当时的记录；T5 为后续拆分，现行范围以本条与 `tickets/recovery-contract.md` 为准。
- 2026-11-14 — T7 文档一致性完成：发布指南改为实际 web-auth bootstrap 与 0.12.1 口径；`PARITY` 区分 `v0.49.30` 整表核对、`v0.49.50` 定向跟进与 `v0.49.55` 决策基线；升级 runbook 与 #15 研究交接补基线说明。无代码、版本或 npm 变更。
- 2026-11-14 — T6 包名迁移与发布完成：包名改为 `@elvisw/dsh-plugin-magic-context`，`0.0.0-bootstrap.0` 完成 npm 首发布，Trusted Publisher 绑定到本仓库 `release.yml`；`v0.12.0` 经 OIDC 发布并带 provenance，registry 安装 + 真实模型 smoke 通过；`v0.12.1` 为 docs-only patch，把 fork/上游差异与版权说明带入 npm 包。报告：[包身份与发布验收](acceptance-windows-dsh-2026-11-14-package-identity/acceptance-report.md)。
- 2026-11-14 — T2（#13 A）完成：全量 76 文件 / 818 用例通过（`evidence/unit-test.txt`），真实 DSH `0.2.2-rc.1` + `deepseek-official/deepseek-flash` 的宿主可观测项 1/2/3a/4/5(tags)/6/7(部分) 通过（结果返回、旧 tag no-op、新 tag 生命周期、`tags` 别名、代表失败路径、跨进程重启）；3b 与 7 的其余失败名仅单元/集成，9/10 不在 T2。独立证据审计后修正了报告结论范围和 T0-B 污染披露。报告：[T2 宿主验收](acceptance-windows-dsh-2026-11-14-t2-host/acceptance-report.md)。T3（#14 + `message`）已完成：真实 DSH + 真实 deepseek-flash + 真实 Historian 下，tag 与原始 DSH seq 均从持久化原文恢复，compartment/发布行不变；独立证据审计后修正了 post-snapshot 锚点、配置证明与 attempt1 披露；报告：[T3 宿主验收](acceptance-windows-dsh-2026-11-14-t3-host/acceptance-report.md)。T4（#15 `/ctx-flush`）已完成：真实命令注册表成功执行，下一次请求看到占位符；force 变体记录 `pressureStale:true`、跳过的 `emergency-reclaim` 与 `forceDropped:0`；独立 Quick 审查与报告审计 PASS。报告：[T4 宿主验收](acceptance-windows-dsh-2026-11-14-t4-host/acceptance-report.md)。T5（保留期对齐）已完成：移除挂载时 30 天 tag prune、`tags.retentionDays` 配置与 `pruneTags` API；旧 profile 该键保留但忽略并每进程告警一次；两次独立挂载下旧 tag 行与计数器均不变。
- 2026-11-15 — T8（向量首写 bootstrap）完成：空 `memory_embeddings` 时 `gate-closed` 后由第一写入者建立空间，`backfill-bootstrap → backfill → parity-pass`，检索从 FTS 变为 hybrid；报告：[向量 bootstrap 验收](acceptance-windows-dsh-2026-11-14-vector-bootstrap/acceptance-report.md)。T9（Historian 预算重试与 reasoning effort）完成：`OUTPUT_TOKEN_LIMIT` 在 finish 前拒绝时进入 8192→16384 的 truncation 重试，`historian.reasoningEffort` 在 Auto 路由也合并；849 用例含真实 `LlmRuntime` 集成用例。T10（0.12.2 合并宿主回归）已执行并交付：在已发布 `@elvisw/dsh-plugin-magic-context@0.12.2` 上以真实 DSH + 真实模型串跑 recovery → Historian E1/E2 → `/ctx-flush` → vector → config dump，报告：[0.12.2 合并回归](acceptance-windows-dsh-2026-11-15-combined-0.12.2/acceptance-report.md)；独立只读审计为 **PASS WITH CAVEATS**（无 Critical，5 个 Fix 与 5 个 Suggest 已处理）。T11（P4 `/ctx-flush` 空队列反馈）完成：空队列时用 `stores.listJournal({ sessionId, kinds: ['drop-landed'], limit: 1 })` 显示本会话最近落地的数量与 UTC 时间，不新增 journal 行、不改 surface；真实隔离宿主三进程门禁与独立 diff/报告审核通过。报告：[P4 空队列反馈](acceptance-windows-dsh-2026-11-15-p4-flush-feedback/acceptance-report.md)。2026-11-15 发布 `@elvisw/dsh-plugin-magic-context@0.12.3`（tag `v0.12.3`，release run `43677159715`，latest = 0.12.3），并在全新隔离 profile 用 registry specifier 安装、真实模型 smoke 通过；报告：[0.12.3 发布与 registry 安装冒烟](acceptance-windows-dsh-2026-11-15-v0123-release/acceptance-report.md)。实际日常 profile 的 TUI 端到端检查仍建议由使用者在升级后执行（清单见该报告 §3.2）。
- 2026-11-15 — T12（V1.1 `ctx_expand` range/verbose）完成：`start`/`end` 是十进制字符串、闭区间 DSH log event seq；只读 `user`/`assistant`/`tool/result` 转录，`verbose` 每 part 200 字符预览并共享 ~15k estimated token 预算；与 `tag`/`tags`/`message` 互斥，`[compacted §C…§]` 与 adapter source kind 排除，`[dropped §N§]` 按字面保留；range 结果仍由 post-execute tagger 打 tag。全量 76 文件 / 872 用例、typecheck、i18n ALL PASS；真实隔离 DSH + 真实 Historian 的 C1 publish 后，R1 range、R2 verbose、R3 tag/message 四个独立宿主 CLI 调用均通过，报告：[V1.1 宿主验收](acceptance-windows-dsh-2026-11-15-v11-range/acceptance-report.md)。独立 diff re-check 与报告审计均为 PASS WITH CAVEATS，Fix 已处理。
- 2026-11-16 — T16（压缩接管范围）完成：`registerCompactionEngine` 明确为 flat/headless 根 seam；DSH Web/Desktop 的 agent preset 自带 compaction，设置提示、README、契约与源码注释统一说明该开关在 Web/Desktop 无效，并链接上游 issue #16；无运行时行为变更。报告：[压缩接管范围](acceptance-windows-dsh-2026-11-16-compaction-scope/acceptance-report.md)。上游 DSH feature request 已补充到 discussion #11127。
- 2026-11-16 — dsh-go 移植调研与计划已落盘：[research-dsh-go-port-2026-11-16.md](research-dsh-go-port-2026-11-16.md)。结论：dsh-go 本机引擎是标准 DSH（Android Node 24.22.1 + DSH 0.2.2-rc.1；iOS NodeMobile 24.22.1），插件服务端可直接运行，原生 UI 需要 `dshGo` 清单；压缩接管仍受 preset 隔离限制。计划顺序为“先完成电脑版遥测 → 手机运行时 spike → 原生 UI”，当前不开工、不改 dsh-go 宿主、不新建仓库。该文档是静态调研，不是宿主验收。
- Decision: 2026-11-17 — 用户要求启动 dsh-go 移植，并确定首期仅 Android、本机引擎；实际 App 为 1.1.0。电脑版遥测/远程嵌入已交付，进入 [T23 票面与计划草案](tickets/story-android-dsh-go-native-port.md)，同包实现原生遥测与向量控制，不修改宿主。用户明确要求停止将手机导航研究作为前置，回到 BMad 票面校验、确认、实施及最终一次真机验收；因此不另开运行时 spike 阻塞编码。此前静态研究不升级为运行通过，实际未覆盖项见 [启动依据](dsh-go-port/notes.md)。T23 尚未批准或开始实施；这不是发布授权。
- Decision: 2026-12-17 — SPEC reconcile 采纳两份 complete research 为 `sources:`；`prd-dsh-magic-context` 与 `ux-settings-redesign` 两份 superseded draft 移至 `archive/`，不作为活跃 `sources:` 或 `companions:`。
- Dropped: prd-dsh-magic-context（历史 PRD 草案，范围已被后续实现与 Decision 取代）
- Dropped: ux-settings-redesign（旧设置页设计草案，后续 UI 变更已取代）
- Decision: 2026-12-17 — 保持 entry 型遗留票树及任务级 `tickets.toml`，本 SPEC 为 initiative 级收口，不重建或改写已完成票据。
