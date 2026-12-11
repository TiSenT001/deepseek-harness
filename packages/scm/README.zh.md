---
description: "SCM 包组：Git 仓库操作与浏览器版本管理视图。"
kind: "package-group"
---

# scm/——版本管理工作流

[English](README.md) | 中文

## 概述

在一个版本管理面板中检查 Git 分支、审查提交与补丁、暂存待定变更并同步 Session 的 checkout。Host 包负责仓库访问和写入，浏览器包负责对话视图与交互。要使用完整工作流，请把两个包安装到同一个 profile。两个包都不添加模型工具或提示词内容。

## 目录

- [包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包

完整浏览器工作流需要同时选择两层。

| 包 | 职责 |
|---|---|
| [`scm/`](scm/README.zh.md) | Host 侧 Git 读取、带类型的面板 Remote、配置与串行化仓库写入 |
| [`client-ui-scm/`](client-ui-scm/README.zh.md) | 浏览器侧分支浏览器、提交图谱、补丁展示、待定变更与仓库控件 |

-----

<a id="related-documentation"></a>
## 相关文档

- [版本管理 subsystem](../../docs/subsystems/scm.zh.md)——checkout 数据、操作语义与生成的 Cordis API。
- [app-boot 的 profile 章节](../boot/app-boot/README.zh.md)——在 profile 中安装并协调两个组合包层。
- [生成的配置目录](../../docs/config-catalog.zh.md)——检查 Host 包当前的配置默认值。
- [独立交付插件](../../plugins/dsh-version-control/README.zh.md)——在源码 checkout 之间复制一个预构建组合包目录。

-----

<a id="dev-note"></a>
## 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
