---
id: 45
type: story
title: "适配 DSH 0.3.0-rc.2（dsh-go 内置宿主）"
parent: initiative-dsh-magic-context
covers: [package.json, package-lock.json, README.md, README.zh-CN.md, CHANGELOG.md, CONTRIBUTING.md, docs/dsh-plugin-settings-ui-contract.md, docs/configuration.md, _bmad-output/initiative-dsh-magic-context/acceptance-windows-dsh-t45-0-3-0-rc-2/]
after: []
hitl: true
risk: medium
---

# 适配 DSH 0.3.0-rc.2（dsh-go 内置宿主）

## Description

dsh-go 运行时锁定并内置 @deepseek-ai/dsh 0.3.0-rc.2；dsh-go 插件文档要求插件在 package.json 的 engines.dsh 声明支持的 DSH 版本（DSH 安装时检查）。当前 @elvisw/dsh-magic-context@0.18.16 只声明 0.2.1-rc.1、0.2.2-rc.1、0.2.2-rc.5 与 0.3.0-rc.3，0.3.0-rc.2 会被宿主拒绝。需要在保留旧声明与 0.3.0-rc.3 的前提下追加精确 0.3.0-rc.2，并用隔离 Windows DSH Web 0.3.0-rc.2 验收证明插件可安装、加载与设置页可用。

## Requirements

Verify: package.json 的 engines.dsh 追加精确 0.3.0-rc.2 且保留 0.2.1-rc.1、0.2.2-rc.1、0.2.2-rc.5、0.3.0-rc.3；package-lock.json 与文档版本声明同步；现有 typecheck、全量测试、i18n 与 build 通过；隔离 Windows DSH Web 0.3.0-rc.2 上安装本地候选后，真实会话完成一轮回环回复、Magic Context 设置区块可见、浏览器观察到成功的 POST /api/models/catalog、浏览器客户端字节与候选一致。不发布、不推送、不改日常 profile。

## References

- parent — _bmad-output/initiative-dsh-magic-context/initiative-dsh-magic-context.md
- 上一兼容票 — _bmad-output/initiative-dsh-magic-context/tickets/story-support-dsh-0-3-0-rc-3.md
- https://github.com/ccch1mneyyy/dsh-Go/blob/c6b58d342e640455e6832816eccff18d4b355525/runtime/locks/dsh-0.3.0-rc.2/package.json
- https://github.com/ccch1mneyyy/dsh-Go/blob/c6b58d342e640455e6832816eccff18d4b355525/docs/plugins/en/versions.md

## Notes

- dsh-go 宿主锁见 runtime/locks/dsh-0.3.0-rc.2/package.json；验收是桌面 DSH Web 0.3.0-rc.2 隔离宿主，不包含 Android 真机验收。
- 预取证：在临时副本将 @deepseek-ai/* devDependencies 切到 0.3.0-rc.2 并重装后，typecheck 与 85 文件/1066 用例通过；rc.2 与 rc.3 的 settings/session controller 等包源码一致（仅 package.json 版本变化）。
