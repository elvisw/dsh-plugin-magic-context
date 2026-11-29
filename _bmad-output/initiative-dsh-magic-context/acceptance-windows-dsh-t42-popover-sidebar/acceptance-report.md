# T42 · 右侧栏打开时 MC 浮窗定位

**通过。** 在隔离 Windows DSH Web `0.2.2-rc.5`（Node `v24.21.0`、Edge `158.0.4370.45`），打开右侧栏后点击输入框下方 MC 胶囊，浮窗完整留在视口内。窗口缩窄时浮窗跟随胶囊；`Escape` 关闭浮窗并恢复胶囊焦点。

| 视口 | 侧栏宽 | 浮窗左缘 | 浮窗右缘 | 胶囊右缘 | 垂直间距 |
|---|---:|---:|---:|---:|---:|
| 1566 × 904 | 705 px | 246.59 px | 598.59 px | 598.59 px | 8 px |
| 1280 × 904 | 600 px | 180.19 px | 532.19 px | 532.19 px | 8 px |

原始浏览器数据见 [evidence/ui-gate.json](evidence/ui-gate.json)。浏览器响应、隔离安装、候选 tarball 与构建输出的客户端字节一致；客户端 SHA-256 为 `87c797d2c6f61ce5dae94980195f6a7a5d075272b38e9bfa1152e56a763b742d`。候选沿用 `@elvisw/dsh-magic-context@0.18.14` 的版本号，未发布。

定位函数回归用例在旧算法实际失败（`right=850`、`maxHeight=160`），改后通过（`right=640`、`maxHeight=124`）。`npm test -- --maxWorkers=4`：85 文件、1,060 用例通过；`npm run typecheck`、`npm run build` 均退出 0。

## 范围

- 旧版基线采用维护者已经在真实浏览器完成的复现；本票没有重新安装或运行发布版 `@elvisw/dsh-magic-context@0.18.14`。
- 验收目标为 Windows 上的 DSH Web `0.2.2-rc.5` 与 Edge。[run-host.py](run-host.py) 创建临时 profile，再调用 [ui-gate.cjs](ui-gate.cjs)。
- 测试会话由本机回环模拟响应准备，使用哨兵凭据。浮窗和右侧栏由真实宿主渲染；不计入真实模型验收。
- 不保存浏览器截图。原始证据记录几何、焦点、安装隔离与客户端 SHA-256。

## 运行方式

1. 在仓库根运行 `npm run build`，用 `npm pack --pack-destination <临时目录>` 生成一个候选包。
2. 运行下列命令，将路径换成当前机器的实际路径。脚本自己启动宿主，在完成后关闭，临时 profile 与证据留存。

```text
python run-host.py --node <node.exe> --dsh-bin <rc.5的lib/bin.js> --playwright <Playwright包目录> --tarball <候选.tgz> --client <仓库lib/client.js> --temp-root <临时目录> --evidence evidence/ui-gate.json
```

首次启动在打开浏览器前失败：既有临时宿主的 `undici/index.js` 缺失（`ERR_MODULE_NOT_FOUND`）。改用另一份经版本和 HTTP proxy 模块导入检查的 rc.5 运行时，使用 `--resume-root` 复用同一隔离 profile 和已安装候选。没有为此重建或重装候选。

浏览器首次打开后，延迟出现的宿主预览说明挡住了「新建会话」，尚未进入待测路径。验收脚本改为在预览说明出现时用宿主按钮确认，复用同一候选和 profile；真实侧栏及浮窗几何路径执行一次并通过。

## 正式发布

- [`@elvisw/dsh-magic-context@0.18.15`](https://www.npmjs.com/package/@elvisw/dsh-magic-context/v/0.18.15) 已成为 npm `latest`。[Node 22 / 24 CI](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/46242681843) 和 [OIDC 发布](https://github.com/elvisw/dsh-plugin-magic-context/actions/runs/46242765321) 均通过。
- registry tarball 为 4,083,545 字节；解包后 71 个文件与本地 `0.18.15` 打包产物逐字节一致。发布客户端的 SHA-256 与上面浏览器实测一致。npm publish 和 SLSA v1 声明均指向同一 tarball 摘要；SLSA 记录对应发布标签、提交和工作流。
- 日常 `web` profile 已从 `0.18.14` 升至 `0.18.15`。已安装客户端的 SHA-256 与 registry 一致，profile 补丁逐字节不变，有效配置列出了插件。发布核对复用既有浏览器验收，没有重新运行宿主门禁。
- 原始发布核对结果：[evidence/release-0.18.15.json](evidence/release-0.18.15.json)。
