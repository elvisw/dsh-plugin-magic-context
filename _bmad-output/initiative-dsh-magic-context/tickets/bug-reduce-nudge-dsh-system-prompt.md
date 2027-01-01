---
id: 47
type: bug
title: "reduce nudge 在 DSH 双次 system prompt 组装时丢失"
parent: initiative-dsh-magic-context
covers: ["src/dsh/pre-step.ts", "src/dsh/reduce-guidance.ts", "tests/reduce-guidance.spec.ts"]
after: [46]
refined: true
hitl: false
risk: medium
severity: P2
---

# reduce nudge 在 DSH 双次 system prompt 组装时丢失

## 缺陷

DSH `0.4.0-rc.1` 每个 step 先以带 `toolStep` 的 preview 上下文调用 `systemPrompt.assemble()`，再在发请求前用不带 `toolStep` 的 `refreshContext()` 重新求值。插件的 reduce guidance provider 在 preview 调用时就调用 `reduceTracker.record()` 消耗了 `fire` 状态并写日志，真正生成请求的 `refreshContext` 把同轮同 band 判为 held 返回空字符串，模型收不到 `ctx_reduce` 提醒。

## 复现

隔离 DSH `0.4.0-rc.1` + `@elvisw/dsh-magic-context@0.18.20`，standard 预设、回环模型，连续 10 次 `pwsh`（每次 30,000 字符）：

1. 第 8 次调用后工具输出达到 60,200 tokens，`activity.log` 记录 `reduce nudge (channel2)`。
2. 捕获的 `raw-*.json` 请求体没有任何一条包含 reduce nudge 文本。
3. 模型主动调用 `ctx_reduce` 时，排队与 66.8% 执行带落地正常。

关联 GitHub Issue：https://github.com/elvisw/dsh-plugin-magic-context/issues/3

## 原因

`src/dsh/pre-step.ts` 的 `systemPrompt.context` provider 在每次组装时调用 `reduceTracker.record(sessionId, nudge, turn)`。DSH 的 preview 组装发生在插件 `agent/pre-step` 观察用户消息与执行回收之前；虽然宿主 fallback 会把 preview contexts 渲染进 `decision.messages`，但 `step()` 只用 `refreshContext()` 投影的 runtime context 提交请求。preview 已经调用 `record()` 消耗 fire 状态，使真正请求的 `refreshContext()` 把同 band/turn 判为 held 并返回空字符串，reminder 被丢弃。

## 验收标准

1. 带 `toolStep` 的 preview 组装返回 reminder，但不推进 `lastOrdinal` / `lastOrdinalTurn`，也不写 `reduce nudge` 日志。
2. 真正的 `refreshContext` 组装返回 reminder，并只记录一次；同一用户轮内的重复组装复用同一 reminder，不增加 ordinal、不重复写日志。
3. 跨用户轮仍按原有 5 轮 sticky 间隔重发。
4. 隔离 DSH `0.4.0-rc.1` 长任务中，模型请求从第 9 条（8 次工具调用后）开始包含 reduce nudge 文本；`ctx_reduce` 排队与执行带落地保持正常。
5. typecheck、全量测试、build 通过。

## 边界

只改 reduce guidance 的 provider 记录时机与对应单测；不改提醒门槛、文案、sticky 间隔、回收阈值或数据 schema；不发布、不推送。

## 参考

- 来源 — [GitHub Issue #3](https://github.com/elvisw/dsh-plugin-magic-context/issues/3)
- 相关票 — T46 适配 DSH 0.4.0-rc.1
- 复现证据 — `%LOCALAPPDATA%/Temp/opencode/dsh-mc-longtask-20261229/evidence-fixed2.json`（隔离运行，不纳入仓库）
