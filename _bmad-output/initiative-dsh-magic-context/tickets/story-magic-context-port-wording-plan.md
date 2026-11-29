---
title: "统一 Magic Context 的移植表述"
type: chore
ticket: 43
created: '2026-11-29'
status: done
baseline_revision: 'da661cb6fe4746bf7e3709681c88e7d278914039'
route: oneshot
route_source: auto
risk: low
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

两份 README 的开头需要清楚标出上游 Magic Context 与本项目的关系。中文采用「这是 Magic Context 在 DeepSeek Harness 上的移植」，英文采用 “This is a port of Magic Context to DeepSeek Harness.”，两处均链接原项目。

同步梳理 `CHANGELOG.md`、`NOTICE`、`PARITY.md` 及 `docs/` 内现行说明。整体项目称为「移植版／port」或「本插件／this plugin」；实际组件、宿主菜单原文、上游项目的称呼、历史记录和版权声明保持原样。

维护者追加：按安装、使用、配置和排障的顺序审核双语 README，把重复说明归并到对应章节。保留命令与宿主限制、Android 配置步骤、数据访问边界和署名；术语与工程细节沿用现有文档。

</frozen-after-approval>

## Implementation Notes

- 范围是低风险的项目文案调整，由维护者批准后直接实施。

## Verification

- **语义断言**：逐处核对现行文档中余下的「适配器／adapter」指向；保留正式名称、技术术语和历史用法。
- **用户路径**：执行一次本地 `npm pack`，解包核对双语 README 开头的原项目链接和介绍、NOTICE 来源说明与 LICENSE；与 registry `0.18.15` 逐文件比较，确认差异仅为随包文档。不构建或重跑宿主。

## Results

- 双语 README 的安装与迁移、自动回收、配置说明各归到对应章节；术语、命令对照和 Android 实测细节链接到现有文档。按配置参考核对远程向量的数据流，按架构文档核对 `NOTICE` 中自有 `memories.db` 的说明。
- 静态检查通过：43 个仓库链接的目标文件及所用标题锚点存在；残留的 `adapter` 指上游宿主组件、宿主菜单、技术标识或历史记录。`git diff --check` 无错误。
- `npm pack --ignore-scripts` 产物含 71 个文件，与 [registry `0.18.15` 基线](../acceptance-windows-dsh-t42-popover-sidebar/evidence/release-0.18.15.json)逐文件比对，只有 `README.md`、`README.zh-CN.md` 和 `NOTICE` 三处不同，双语介绍、原项目链接和署名已从包内读回。其余 68 个文件（包括 `LICENSE` 和程序文件）逐字节一致。英文 README 461 → 254 行，中文 387 → 225 行（相对发布包）。
- 本地 tarball SHA-256：`8af7bef92ca027511d89fcbd862711ef2bbc1ff85ff15df86d7618c71bfd8d12`。未重跑宿主，未发布。
