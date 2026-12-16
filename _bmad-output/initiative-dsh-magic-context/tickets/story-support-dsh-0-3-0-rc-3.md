---
id: 44
type: story
title: "适配 DSH 0.3.0-rc.3"
parent: initiative-dsh-magic-context
covers: [package.json, package-lock.json, src/client/index.js, scripts/mc-i18n-check.mjs, tests/, docs/, README.md, README.zh-CN.md, CHANGELOG.md, CONTRIBUTING.md, vitest.config.ts, .github/workflows/ci.yml, .github/workflows/release.yml, _bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t44-0-3-0-rc-3/]
after: []
refined: false
hitl: true
risk: medium
---

# 适配 DSH 0.3.0-rc.3

## Description

让 `@elvisw/dsh-magic-context` 能在 DSH `0.3.0-rc.3` 上通过宿主版本门槛并正常加载运行。当前 npm latest `0.18.15` 的 `engines.dsh` 尚未声明 `0.3.0-rc.3`，宿主会跳过本插件；即使放宽门槛，宿主 Web 客户端已把模型目录 RPC 从 `remote.session.modelCatalog()` 迁移到 `remote.models.catalog()`，设置页的验证模型选择器需要跟进。测试开发依赖与夹具仍停在旧宿主 API（`Session.create`、`ctx.tools.schemas()` 等），需要同步适配后才能证明运行代码在新宿主下无回归。

## Requirements

Verify: `package.json` 的 `engines.dsh` 追加精确 `0.3.0-rc.3`，保留 `0.2.1-rc.1`、`0.2.2-rc.1`、`0.2.2-rc.5`；客户端列模型目录优先调用 `remote.models.catalog()`，旧 `remote.session.modelCatalog()` 仍作为回退；devDependencies 与测试夹具迁移到 `0.3.0-rc.3` 后，全量测试、类型检查、`check:i18n` 与构建通过；隔离 Windows DSH Web `0.3.0-rc.3` 安装本地候选后，真实会话可完成一轮对话、Magic Context 设置页可打开且模型目录调用新命名空间、客户端字节与候选一致。版本发布与推送仍不在本票内，需另行授权。

## References

- parent — _bmad-output/initiative-dsh-magic-context/initiative-dsh-magic-context.md
- 上一兼容票 — _bmad-output/initiative-dsh-magic-context/tickets/story-support-dsh-0-2-2-rc-5-in-the-declared-host-versions.md
- 宿主升级指南 — `@deepseek-ai/dsh@0.3.0-rc.3` 包内 `docs/upgrade-guide/`（会话存储、客户端动态模块、React 19 与远程 RPC）

## Notes

- 源码盘点：运行时代码除客户端模型目录命名空间外基本未受影响；测试夹具需要跟宿主 0.3 的异步会话服务与根工具注册表 API 迁移。
- 兼容声明沿用 T35 口径：只追加精确版本，不删除旧条目；本票仅在 Windows `web` profile 验证 `0.3.0-rc.3`。
