---
id: 43
type: story
title: "统一 Magic Context 的移植表述"
parent: initiative-dsh-magic-context
covers: []
after: []
refined: true
hitl: false
risk: low
---

# 统一 Magic Context 的移植表述

让读者在仓库和随包的 README 开头就能看到本项目与原版 Magic Context 的关系；现行文档沿用同一定位。

## 验收标准

1. 打开中文 README，开头写明「这是 Magic Context 在 DeepSeek Harness 上的移植」，并从 Magic Context 链接到原项目。英文 README 同处使用 “This is a port of Magic Context to DeepSeek Harness.”
2. 阅读现行文档时，用「移植版／port」或「本插件／this plugin」指代本项目；仍可用「适配器／adapter」指代真正的技术组件、宿主菜单名称或上游项目。
3. 解包本地 npm 产物时，能读到新版双语介绍和署名，程序文件与已发布的 `0.18.15` 一致。
4. 双语 README 将安装、旧包迁移、回收和配置说明集中到对应章节。保留用户需要的宿主版本、操作步骤、数据访问边界和署名；技术细节链接到现有参考文档。

## 边界

- 保留历史工程记录、引用原文、代码标识符和已有版权声明。
- 风险低：只更新文档，不变更运行行为、版本号或 npm 发布状态。

## 参考

- parent — [项目 initiative](../initiative-dsh-magic-context.md)，Notes
- upstream — [cortexkit/magic-context](https://github.com/cortexkit/magic-context/)
- Decision: 2026-11-29 — 维护者指定中文表述，批准建票与实施。
- Decision: 2026-11-29 — 维护者追加双语 README 内容与措辞审核：减少重复、交代完整、去 AI 味。
