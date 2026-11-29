---
title: "修复右侧栏打开时 MC 浮窗越界"
type: bugfix
ticket: 42
created: '2026-11-29'
status: done
baseline_revision: '97450f41c6446d2cd6e218eb368428a262d7d8a6'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
---

# T42 实施计划：MC 浮窗定位

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## 范围

只修 Web 客户端 MC 遥测浮窗。保持胶囊座位、内容、主题与现有关闭行为；沿用现有宿主和打包流程。无需版本变更、真实模型、日常 profile 改动、发布或 GitHub 写入。

## 方案与依据

`dsh-cordis-client-runner@0.2.2-rc.5` 的 `conversation.composer.dock` 契约注明固定浮层需 portal 到 `document.body`。同一宿主 `dsh-client-ui-conversation` 的 `ContextMeter` 已通过宿主 `react-dom` 这样渲染；活动 composer seat 还设置 `will-change: transform`，足以改变后代 fixed 包含块。仓库的 `anchorAbove` 已经读到胶囊的**视口**坐标，错误发生在把这些坐标应用到 dock 内的面板时。维护者已在真实浏览器复现偏移；具体偏移量随布局而变，不作为验收阈值。

采用宿主同款 body portal，保留现有 JS 测量以避免新增 CSS Anchor Positioning 支持要求。补偿 dock 坐标仍会依赖宿主祖先结构和裁剪；原生全套 CSS anchor 则会改变客户端的浏览器要求。两者都不选。

</frozen-after-approval>

## 任务

- [x] 在 `_bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t42-popover-sidebar/` 放置最小 Playwright gate，复用 T41 的隔离启动方式及既有 rc.5 宿主。用干净 profile 和哨兵值；安装前确认安装根、缓存、配置与 store 都在试验根。采用维护者在真实浏览器中的复现作为基线，不再单独安装和运行 `0.18.14`。
- [x] 在 `src/client/index.js` 修改 `TelemetryBadge` 与 `anchorAbove`：从宿主模块表取 `react-dom.createPortal`，保持胶囊原座位；支持 portal 时只移动面板，旧 shell 缺模块时保留现有内联回退。定位使用面板实际采用的 border-box 宽度和统一视口边距，左右两侧夹取；限制面板高度在胶囊上方的可用空间。开启时立即测量，展开期间跟踪胶囊位移（包括尺寸不变的平移），坐标不变时不触发渲染，关闭或卸载后停止。沿用现有关闭、焦点回归和主题 token。
- [x] `npm run build` 后只打包一次候选，确认宿主实际发送的客户端字节与本次 build 一致；在隔离宿主跑一次最终 gate。保存候选测量、版本、客户端 SHA-256 和验收报告，不存截图。

## 最小验证集

- **语义断言**：如果面板能容纳于视口，实际面板边缘在视口内且面板底边与胶囊顶边保持 `8px` 间隔；右对齐空间充足时两者的右边缘偏差不超过 `1px`，否则面板贴近相应视口边界。用 `getBoundingClientRect()`，不比较 `style.right`。
- **真实用户路径**：Windows DSH Web `0.2.2-rc.5` 的会话中通过真实 UI 展开右侧栏，再点 dock 的 MC 胶囊；核实侧栏可见并保持打开。测量一次，再在面板打开时调整 viewport 宽度到仍容纳右侧栏的尺寸；确认胶囊位置确实变化后复用同一断言。最后按 `Escape`，验证面板移除且胶囊重新获得焦点。只执行这一条路径。

## 实施记录

- 维护者批准修订后的计划与隔离宿主验收。实现从本地分支 `fix/t42-mc-popover-sidebar` 进行。
- 定位回归用例只运行旧源码的定位函数，未安装旧版本。旧算法算出 `right=850`、`maxHeight=160`，修正后为 `right=640`、`maxHeight=124`，测试通过。
- rc.5 的空白会话不挂载 composer dock，验收脚本通过仅在回环地址监听的模拟响应创建一条正常会话。该响应只用于造会话，不作为模型验证。
- `npm test -- --maxWorkers=4` 通过 85 文件 / 1,060 用例，类型检查与构建通过。候选在真实右侧栏路径、窗口缩放及 `Escape` 焦点回归中通过；[验收报告](../acceptance-windows-dsh-t42-popover-sidebar/acceptance-report.md) 记录实测坐标与客户端字节。

## 评审结论

- 独立 Quick 只读评审核对了定位、焦点、隔离安装和客户端字节，未发现产品缺陷或验收阻断项，无延后项。
- 评审指出实施计划快照的进度落后于验收结果；当前计划已补齐任务勾选、验收证据与状态。收尾直接复核现有浏览器原始数据，并确认其客户端指纹与当前源码及构建输出一致。

## 发布

- 已随 `@elvisw/dsh-magic-context@0.18.15` 发布。registry 与日常 `web` profile 的客户端均与隔离宿主实测字节一致；详见[发布证据](../acceptance-windows-dsh-t42-popover-sidebar/evidence/release-0.18.15.json)。
