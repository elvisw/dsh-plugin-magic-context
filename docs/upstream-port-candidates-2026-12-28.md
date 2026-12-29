# 上游 Magic Context v0.49.181 特性评估与可移植候选（2026-12-28）

> Status: research note — 2026-12-28 首批三项（`ctx_reduce` 指导语、CJK 短词检索、日志脱敏）已移植并随 `@elvisw/dsh-magic-context@0.18.19` 发布；2026-12-29 仅补上 `dsh-doctor` 的 SQLite WAL 风险提示并随 `@elvisw/dsh-magic-context@0.18.20` 发布。其余稳定线候选经确认暂不移植，旧对话摘要检索等 alpha 稳定后再评估。本文不改变 `PARITY.md` §B/§C/§D 的对齐判定。
> Scope: 上游 `cortexkit/magic-context` 稳定线 `v0.49.56 → v0.49.181`，以及 `ck-mc-v1.0.0-alpha` 预发布线。

## 基线

- 本仓库上次审阅的上游版本：`v0.49.56`（2026-11-16，见 `PARITY.md` 基线说明）；最近一次整表核对是 `v0.49.30`（2026-10-30，`docs/upstream-followup-2026-10-30.md`）。
- 本轮查看：上游稳定版 **`v0.49.181`**（2026-12-27）。GitHub compare `v0.49.56...v0.49.181` 为 **119 个稳定发布、2,148 个提交、300 个文件变更**。
- 预发布线：`ck-mc-v1.0.0-alpha0` 至 **`ck-mc-v1.0.0-alpha3`**（2026-12-28），面向 CortexKit 集成，尚非稳定版。
- 上游代码已分化为 Rust 核心（`crates/mc-module`）与各宿主 TS 插件（`packages/plugin`、`packages/pi-plugin` 等）；移植应按行为与测试，不按整文件照搬。

稳定线从 `v0.49.56` 到 `v0.49.181` 的内容主要是 OpenCode 2 / Pi / Oh My Pi 等宿主的兼容修复、性能与可靠性修复；真正核心且可能适用于 DSH 的新增能力不多，且 1.0.0-alpha 的平台能力依赖 CortexKit，不适合作为本适配器的直接移植目标。

## 可移植候选

| 候选 | 上游依据 | 本地现状与落点 | 工作量 | 建议与风险 |
|---|---|---|---|---|
| `ctx_reduce` 指导语与提醒更新 | `v0.49.127`、`v0.49.139`；上游 `packages/plugin/src/agents/magic-context-prompt.ts:63,134`、`packages/plugin/src/hooks/magic-context/ctx-reduce-nudge.ts` | `src/dsh/reduce-guidance.ts:169` 仍是「用后立刻 stamp」旧文案；`buildChannel1Reminder` 仍用旧的 gentle/housekeeping 文案；`src/dsh/tool-bridge.ts:459-485` 的描述也未限定每轮一次 | S | 建议优先。改为「每轮最多一次，放在最后一次工具调用批次；不要在最终回答后单独调用；提醒到来时在下一批 stamp」。会改一次提示词缓存前缀；同步更新单测。`v0.49.103` 的简短回复文案（“N tags stamped.”）可选，本地语义是 queued for reclaim，宜保留本地措辞或单独评估。 |
| CJK 短词检索补全 | `v0.49.138`、`v0.49.175`；上游 `packages/plugin/src/features/magic-context/search.ts:1067-1125` | `src/core/memory-search.ts:116-134` 仍只把查询拆成词后强制加双引号，长句中的 2–8 字中文/日文/韩文短词无法命中 | S/M | 建议优先。上游约 60 行：对短 CJK 词做字面量兜底，最多 4 个词，在已按 scope 过滤的行上匹配；`重启 服务` 这类多词可命中。无需 schema 迁移；补 CJK 单测并注意 `visibleMemoryIds` 过滤。`PARITY.md:245` 已把中文关键词弱列为待决策项。 |
| 日志/诊断脱敏规则 | `v0.49.144`、`v0.49.175`；上游 `packages/plugin/src/shared/redaction.ts` | `src/core/journal.ts:216-246` 的 `redactData` 只截断长字符串、限制数组/深度；`scripts/dsh-doctor.mjs` 会打印 journal 摘要 | S/M | 建议随后。移植上游脱敏规则的子集：保留 `max_tokens`、JSON 数字等可读值，隐藏 `key=value` / 数字密码等秘密值，不要在日志里回显原值。属于隐私加固，不改变 journal schema。 |
| `/ctx-recomp` 暂停/续跑语义 | `v0.49.89` | `src/dsh/recomp.ts:143-234` 按 compartment 原地替换，失败不会把已完成部分写坏；本地归档由 store 渲染，无线上 staging | M | 优先级低。只有实际遇到长时间重建中断、需要 paused/discard/resume 时才值得补；不要为了对齐而上线复杂状态机。 |
| 数据目录权限加固 | `v0.49.89` | `src/core/corpus-store.ts` 等存储打开路径 | S/M | 低优先级。上游对符号链接数据目录做 `0700/0600` 收紧；Windows 上收益有限，主要照顾 macOS/Linux，注意不要破坏 Windows ACL。 |
| `dsh-doctor` SQLite WAL 风险提示 | `v0.49.96` | `scripts/dsh-doctor.mjs` | XS/S | 可选，随 doctor 其它小修一起做：查询 `sqlite_version()` 并对受 WAL 并发损坏缺陷影响的版本给警告；只是提示，不修复。 |
| 旧对话摘要参与 `ctx_search` | `ck-mc-v1.0.0-alpha2`（#992） | `ctx_memory` 搜索目前只覆盖 memory，不覆盖 compartment 摘要；需新增摘要索引/检索路径，跨 `src/core/stores.ts`、`src/core/memory-search.ts` | M/L | 先做设计，不要当顺手小改。需定义 session/project 范围、隐私过滤、返回格式及与 `ctx_expand` 的关系；可等上游脱离 alpha 后再决定。 |

## 不建议现在移植

- 1.0.0-alpha 的 CortexKit 平台能力：跨电脑共享记忆、迁移 Fonso/会话、Spending Tracker 限额联动等，依赖 CortexKit 服务与不同架构，不是独立 DSH 插件能直接接上的。
- 上游宿主专属改动：OpenCode 2 / Pi / Oh My Pi 的请求校验、Kiro 模型、Zen 免费模型提示、Synapse 本地模型等；本地宿主接缝与它们不同。
- 精确 tokenizer / `token-counts` sidecar：本适配器的占用口径读 DSH 的 `sessionProjections`（`PARITY.md` B5），本地估算为 `chars/4`，与上游精确 tokenizer 路径不是同一问题。
- `keep_unnumbered_replies`：上游刚引入又移除，不跟。

## 建议推进顺序

第一批建议做成一个小的「上游低成本跟进」批次：`ctx_reduce` 指导语更新、CJK 短词检索兜底、日志脱敏规则（可选附带 doctor SQLite WAL 提示）。三项彼此独立、不涉及 schema 或 `cordis.patch.yml`，验证范围小，完成后在 `PARITY.md` 记一笔即可。

本次 `0.18.18` 发布只包含 DSH `0.4.0-rc.1` 适配（T46），不实施上述候选。

## 实施状态（2026-12-28）

首批三项已移植到 DSH 适配器并随 `@elvisw/dsh-magic-context@0.18.19` 发布：

- `ctx_reduce` 指导语、gentle 提醒与工具描述按上游 `v0.49.127`/`v0.49.139` 更新；DSH 仅工具结果带 `§N§`，文案保留本地适配，不要求给用户消息打标。
- 显式记忆搜索增加 2–8 字 Han / Hiragana / Katakana / Hangul 短词的字面量兜底（最多 4 个词）；自动搜索提示与非显式搜索不变，沿用同一可见性、过期与日期边界。
- Journal 写入与镜像使用上游 `packages/plugin/src/shared/redaction.ts` 的脱敏规则（本地落位 `src/core/redaction.ts`），隐藏秘密值并保留 token 计数等诊断数字。

### 2026-12-29 补充

- 已移植：`dsh-doctor` 读取 `sqlite_version()`，对受 SQLite WAL reset 并发损坏缺陷影响的运行时版本（3.7.0–3.51.2，排除回移 3.44.6+/3.50.7+）给出非阻断警告；版本未知或无法解析时仅提示信息。实现在 `scripts/sqlite-checks.mjs`，由 `scripts/dsh-doctor.mjs` 调用。
- 经用户确认暂不移植：`/ctx-recomp` 暂停/续跑/丢弃语义、数据目录 `0700/0600` 权限加固。本地 `/ctx-recomp` 保持原地替换且失败不写坏已完成部分的现状。
- 继续搁置：旧对话摘要参与 `ctx_search`（`ck-mc-v1.0.0-alpha2` #992）尚未脱离 alpha，不纳入本适配器；「不建议现在移植」列表中的项目也不变。

## 参考

- 上游：<https://github.com/cortexkit/magic-context/>；稳定版对比：<https://github.com/cortexkit/magic-context/compare/v0.49.56...v0.49.181>
- 相关发布：<https://github.com/cortexkit/magic-context/releases/tag/v0.49.139>、<https://github.com/cortexkit/magic-context/releases/tag/v0.49.175>、<https://github.com/cortexkit/magic-context/releases/tag/v0.49.89>
- 本仓库基线：`PARITY.md`、`docs/upstream-followup-2026-10-30.md`
- 本地实现位置：`src/dsh/reduce-guidance.ts`、`src/core/memory-search.ts`、`src/core/journal.ts`、`src/dsh/recomp.ts`
