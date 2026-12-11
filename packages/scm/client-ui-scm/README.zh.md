---
description: "添加浏览器版本管理视图，提供分支时间轴、提交详情、待定变更和仓库操作。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-client-ui-scm

[English](README.md) | 中文

## 概述

添加浏览器版本管理视图，用于探索分支历史、检查变更集、审查补丁并操作当前 checkout。请将此层与负责 Git 访问和仓库写入的 `@deepseek-ai/dsh-scm` 一起安装。视图在一个对话面板中提供分支导航、图谱轴、提交详情和待定变更。它不添加模型工具或提示词内容。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 安装到 profile

从源码 checkout 将两层安装到同一个 profile。把 `<name>` 替换为你的 profile，把 `<checkout>` 替换为仓库根目录：

```text
dsh plugin --profile <name> add <checkout>/packages/scm/scm
dsh plugin --profile <name> add <checkout>/packages/scm/client-ui-scm
```

每条 add 命令都会协调 profile，并激活对应包的 patch 文档所声明的层。在 Web UI 中打开对话即可使用版本管理视图。

### 你得到什么

视图提供分支浏览器、当前分支高亮、作者信息、横向和纵向提交图谱、固定日期轴、提交搜索和提交详情。待定变更支持按文件暂存和提交，仓库操作则为拉取和推送提供显式远端分支选择。

补丁控件支持单列和并排布局、折叠补丁展开、上一处和下一处 hunk 导航以及锚定到行的评审评论。浏览器会记住所选图谱密度和补丁布局。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

patch 插入 `scm-ui` 行。浏览器入口把 Host Remote 连接到对话视图，视图根据带类型的快照和操作结果推导显示内容。React 组件负责布局和交互，不直接执行 Git。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | 把浏览器层插入 profile |
| [`src/client/index.ts`](src/client/index.ts) | 浏览器插件入口与 Remote 连接 |
| [`src/client/mount.ts`](src/client/mount.ts) | 语言注册与对话视图贡献 |
| [`src/client/ScmView.tsx`](src/client/ScmView.tsx) | 面板状态、提交详情与仓库操作 |
| [`src/client/locales.ts`](src/client/locales.ts) | 带类型的英文和中文面板词典 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [SCM 包索引](../README.zh.md)——选择 Host 层和浏览器层。
- [Host 层](../scm/README.zh.md)——Git 行为、配置与仓库限制。
- [app-boot 的 profile 章节](../../boot/app-boot/README.zh.md)——profile 分层与组合包协调。
- [客户端贡献指南](../../../docs/cookbook/adding-a-tool.zh.md)——工具与视图展示的归属。

-----

<a id="model-experience"></a>
## 模型体验

通过 workspace 切换改变 Session 目录时由 Host 发出的 working-directory 通知间接产生影响；其他面板展示不添加模型输入。

#### KV Cache 影响

Workspace 切换可通过 working-directory 服务影响后续目录上下文；其他面板内容不添加请求前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些约束适用于当前浏览器层。

- 视图面向 Web UI，需要 Host 层及其 Session 服务。
- 面板跟随 Session 选择的 checkout，不是独立的多仓库应用。
- 面板文案目前提供英文和中文词典；包显示元数据覆盖所有交付语言。
- 仓库操作限制由 Host 层负责，包括整文件暂存和冲突解决方式。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
