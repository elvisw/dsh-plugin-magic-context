---
title: "reduce nudge 在 DSH 双次 system prompt 组装时丢失"
ticket: 47
created: '2027-01-02'
status: built
baseline_revision: '0cf557c8740fee3f2074c9f23ece8ac6d9f8c8b8'
route: oneshot
route_source: auto
risk: medium
review: medium
review_source: pinned
review_model: deepseek-v4.1-flash
lenses_ran: [medium]
---

# T47 修复记录：reduce nudge 双次 system prompt 组装

## Intent

修复 DSH `0.4.0-rc.1` 上 `ctx_reduce` 自动提醒丢失的问题：每个 step 的 preview `systemPrompt.assemble()` 只计算 reminder，不消耗 tracker 的 fire 状态、不写日志；真正生成请求的 `refreshContext()` 返回 reminder 并只记录一次。

## Requirements

- **REQ-01（preview 无副作用）**：当 provider 的上下文带 `toolStep`（DSH preStep preview 组装）时，返回当前应显示的 reminder，但不推进 `lastOrdinal` / `lastOrdinalTurn`，不写 `reduce nudge` 日志。
- **REQ-02（final 记录一次）**：不带 `toolStep` 的请求组装（`refreshContext()`）返回 reminder，推进一次 ordinal 与 `lastOrdinalTurn`，并只写一条 `reduce nudge` 日志。
- **REQ-03（同轮复用）**：同一用户轮内的重复请求组装复用已发出的 reminder 文本，不增加 ordinal、不重复写日志；跨用户轮仍按 5 轮 sticky 间隔重发。
- **REQ-04（真实宿主路径）**：隔离 DSH `0.4.0-rc.1` 长任务中，模型请求从第 9 条（8 次 `pwsh` 调用后、60,200 tokens）开始包含 reduce nudge 文本；`ctx_reduce` 排队与 66.8% 执行带落地保持正常。
- **REQ-05（回归门禁）**：typecheck、全量测试、`check:i18n`、build、`git diff --check` 通过。

## 最小验证集（开工前写死）

- 语义断言：`injectReduceGuidance` 的 provider 在 preview 组装后 `lastOrdinal=0`、`lastOrdinalTurn=undefined`、nudge 日志 0 条；final 组装后 `lastOrdinal=1`、`lastOrdinalTurn=6`、nudge 日志 1 条；同轮重放不增加计数。
- 真实用户路径：隔离 DSH `0.4.0-rc.1` standard profile 长任务（10 次 `pwsh`，每次 30,000 字符）捕获的 `raw-*.json` 请求中出现 reduce nudge 文本；`ctx_reduce` 排队 10 条、执行带落地 10 条。

## Tasks

- [x] 建 GitHub Issue #3 记录现象、复现与根因。
- [x] 切分支 `fix/reduce-nudge-double-assembly`（基线 `0cf557c8740fee3f2074c9f23ece8ac6d9f8c8b8`）。
- [x] 先改 `tests/reduce-guidance.spec.ts` 复现失败：preview 组装不应消耗状态，final 组装与同轮重放应返回 reminder 且只记一次日志。
- [x] 修 `src/dsh/pre-step.ts` 与 `src/dsh/reduce-guidance.ts`：识别带 `toolStep` 的 preview 上下文；final 组装记录一次并缓存 `lastReminder`，同轮重放复用。
- [x] 运行 typecheck、全量测试、`check:i18n`、build、`git diff --check`。
- [x] 用修复后的本地 tarball 重跑隔离 DSH `0.4.0-rc.1` 长任务并核对 raw 请求与日志。
- [x] 独立 medium diff review（`deepseek-v4.1-flash` 只读，子代理会话 `ses_d2dfde204ffexEB56Hso4q4UfQ`）：APPROVE，无阻断。
- [x] 按复核建议修正测试注释与票面根因措辞，记录既有 backlog 项；写本结果文件、更新 `.memlog.md`、本地提交并标记票状态。

## Implementation Notes

- `src/dsh/pre-step.ts:973` 通过 `'toolStep' in assembly` 识别 DSH preStep 的 preview 组装；preview 分支只返回 reminder，不调用 `reduceTracker.record()`、不写日志。
- `src/dsh/pre-step.ts:987-991` 在 final 组装时对同用户轮的同 band held 状态返回缓存的 `lastReminder.text`；`src/dsh/pre-step.ts:1010` 缓存本次 reminder；`src/dsh/reduce-guidance.ts:217-218` 增加 `lastReminder` 字段。
- 复现失败的原始修复尝试（只在同 turn 精确匹配 `lastReminder.turn`）未解决真实宿主：preStep preview 在 `observeUserMessage` 之前调用（turn 0），final 组装在观察后调用（turn 1），因此改为让 preview 完全不记录状态，final 自己首次触发并记录。
- 隔离宿主复测：`evidence-fixed2.json`（根 `dsh-mc-longtask-qt9p28um`）；raw-9 至 raw-12 包含 `Your next step: call ctx_reduce ...`；`activity.log` 记录一次 `reduce nudge (channel2)`，`ctx_reduce` 排队 10/拒绝 0，执行带 `tokensBefore: 80035 → tokensAfter: 4825`。该证据在隔离临时目录，不纳入仓库。
- 本修复不改变提醒门槛、文案、sticky 间隔、回收阈值或数据 schema；不改客户端。

## Verification & AC Proof

| ID | Implementation (file:line) | Executed Test / Command | Observed Result |
|---|---|---|---|
| REQ-01 | `src/dsh/pre-step.ts:973-1022`; `tests/reduce-guidance.spec.ts:216-222` | `npx vitest run tests/reduce-guidance.spec.ts` | preview 返回 reminder，`lastOrdinal=0`、`lastOrdinalTurn=undefined`、nudge 日志 0 条 |
| REQ-02 | `src/dsh/pre-step.ts:993-1022`; `tests/reduce-guidance.spec.ts:224-229` | 同上 | final 返回 reminder，`lastOrdinal=1`、`lastOrdinalTurn=6`、nudge 日志 1 条 |
| REQ-03 | `src/dsh/pre-step.ts:987-991`; `tests/reduce-guidance.spec.ts:230-254` | 同上 | 同轮重放返回相同 reminder，ordinal/日志不增加；第 5 个用户轮后重发 ordinal 2 |
| REQ-04 | 隔离 DSH `0.4.0-rc.1` 长任务（10 次 `pwsh`，30,000 字符/次） | `evidence-fixed2.json` + `raw-9..raw-12.json` + `activity.log` | raw-9 起包含 reduce nudge 文本；日志一次 nudge；10 个 drop 落地（80,035 → 4,825 tokens） |
| REQ-05 | 全仓库 | `npm run typecheck`; `npx vitest run`; `npm run check:i18n`; `npm run build`; `git diff --check` | typecheck 0；87 文件 / 1087 用例通过；ALL PASS；build 0；diff check 干净 |

## Review

- **Executed level:** medium（独立只读 two-pass review，`deepseek-v4.1-flash`，子代理会话 `ses_d2dfde204ffexEB56Hso4q4UfQ`）。
- **Verdict:** APPROVE，无阻断发现。
- **非阻断发现与处理：**
  1. `tests/reduce-guidance.spec.ts:230-233` 的注释误把同轮重放断言写成宿主 per-step preview→final 双组装；实际该断言覆盖同轮重复的非 preview refresh（例如宿主 retry loop）。已只改注释，不改断言或行为。
  2. 既有的 `observeUserMessage` 用 `messages.at(-1)?.id` 观察用户消息，而 DSH 0.4 的 runtime-context 快照每次变化都会生成新 UUID 的 user message，可能把快照刷新计为新的真实用户轮，使 5 轮 sticky 间隔提前到达。该行为在基线已存在且本票明确不改 sticky 间隔；已记录到 `deferred-work.md`，不在本票扩修。
  3. 票面根因措辞「preview 结果不进入插件自己的 preStep decision」不准确：宿主 fallback 会渲染 preview contexts，但 `step()` 只提交 `refreshContext()` 投影的 runtime context；preview 的 `record()` 使 refresh 返回空字符串。已修正票面措辞，根因与验收标准不变。
  4. 结果文件在复核时还是 `tickets.py mark` 的 stub；已在本次收尾补全。
- **覆盖缺口 / 未验证风险：** 未重跑旧宿主（0.2.x / 0.3.x）的隔离验收；按代码检查，旧宿主两次组装都没有 `toolStep`，同轮第二次会复用缓存 reminder 且不增加日志或 ordinal，但需要旧宿主源码或隔离运行才能完全证实。T47 的目标宿主 DSH `0.4.0-rc.1` 长任务路径已实测。复核后仅改测试注释与票面/结果文档，产品代码与测试逻辑未变，未重跑产品门禁或宿主 gate。
