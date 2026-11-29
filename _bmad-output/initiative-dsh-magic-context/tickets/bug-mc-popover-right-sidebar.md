---
id: 42
type: bug
title: "右侧栏打开时 MC 浮窗偏移到界面外"
parent: initiative-dsh-magic-context
covers: []
after: []
refined: true
hitl: true
risk: low
severity: P2
---

# 右侧栏打开时 MC 浮窗偏移到界面外

## 缺陷

右侧栏展开后，输入框下方的 Magic Context 胶囊仍可点击，但浮窗向左移出窗口，部分内容无法读取。预期浮窗留在窗口内，仍从胶囊上方出现。实施前由维护者一次性评审票面、计划及隔离宿主验收授权。

## 复现

报告环境：Windows 11、DSH `0.2.2-rc.5`、Node `v22.23.2`、`@elvisw/dsh-magic-context@0.18.14`。

1. 进入有 MC 胶囊的会话，打开右侧栏。
2. 点击输入框下方的 MC 胶囊。
3. 报告截图显示面板左侧越过窗口边缘；仓库维护者已在真实浏览器中确认右侧栏打开时会偏移。

## 原因

面板在 composer dock 内使用视口坐标，但活动 composer 会成为固定浮层的包含块；面板开启后也不再测量胶囊位置。偏移量随布局而变，验收以面板是否完整可见并跟随胶囊为准。

## 验收标准

1. **报告路径**：给定隔离 Windows DSH Web `0.2.2-rc.5` 中已打开右侧栏，点击 MC 胶囊时，实际面板完整在视口内，位于胶囊上方；空间允许时与胶囊右缘对齐。
2. **同一路径内的回归**：给定浮窗保持打开，改变窗口宽度后，面板仍在视口内并随胶囊定位；按 `Escape` 关闭，焦点回到胶囊。
3. **证据**：复用维护者在真实浏览器中的基线复现；在隔离宿主只验收修复候选，保留侧栏状态、胶囊和面板坐标、宿主版本和候选客户端指纹。

## 边界

票面风险低：影响遥测浮窗的可读性，无数据变更。此次只处理定位与现有交互回归；GitHub Issue 不写入开发承诺。

## 参考

- 来源 — [GitHub Issue #1](https://github.com/elvisw/dsh-plugin-magic-context/issues/1)
- 交接 — [交接说明 §2](../handoff-2026-11-29.md)
- 结果 — [候选验收报告](../acceptance-windows-dsh-t42-popover-sidebar/acceptance-report.md)
