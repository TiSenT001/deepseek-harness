---
description: "为 dsh profile 添加 Git 分支浏览器、提交详情、待定变更和显式仓库操作。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-scm

[English](README.md) | 中文

## 概述

添加版本管理工作流，用于检查分支、审查提交、暂存文件并同步 Session 的 Git checkout。请将此 Host 层与提供浏览器视图的 `@deepseek-ai/dsh-client-ui-scm` 一起安装。面板跟随 Session 的当前目录或所选 workspace，并以 Session 的权限运行 Git。它不添加模型工具或提示词内容。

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

每条 add 命令都会协调 profile，并激活对应包的 patch 文档所声明的层。本地源码路径不要求先把任何一个包发布到 npm。

### 你得到什么

Host 层读取 checkout 状态、分支历史、待定变更、差异、blame、标签、暂存项和代码托管平台状态。它还执行面板明确请求的暂存、提交、fetch、pull、push、merge、rebase、cherry-pick、分支、暂存项、评审 note 和 workspace 操作。

Git 命令使用 Session 的执行环境与沙盒策略。同一仓库的写入逐个运行，包括不同 Session 请求的写入。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

patch 插入 `scm` 行。其服务公开面板 Remote，解析 Session 的 checkout，串行化仓库写入，并向浏览器层返回带类型的结果。配置默认值和操作 schema 与服务放在一起；传输类型位于 `src/types.ts`。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | 把 Host 服务插入 profile |
| [`src/index.ts`](src/index.ts) | 服务配置、Remote 方法和 Session 绑定 |
| [`src/repo.ts`](src/repo.ts) | 仓库读取与串行化写入 |
| [`src/git.ts`](src/git.ts) | Git 进程执行与输出限制 |
| [`src/types.ts`](src/types.ts) | 面板传输类型与带类型的错误详情 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [SCM 包索引](../README.zh.md)——选择 Host 层和浏览器层。
- [浏览器层](../client-ui-scm/README.zh.md)——面板行为与浏览器侧限制。
- [app-boot 的 profile 章节](../../boot/app-boot/README.zh.md)——profile 分层与组合包协调。
- [生成的配置目录](../../../docs/config-catalog.zh.md)——当前包配置默认值。

-----

<a id="model-experience"></a>
## 模型体验

通过 workspace 切换改变 Session 目录时发出的 working-directory 通知间接产生影响；其他面板操作不添加模型输入。

#### KV Cache 影响

Workspace 切换可通过 working-directory 服务影响后续目录上下文；其他面板内容不添加请求前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些约束适用于当前面板工作流。

- 不支持 amend、revert-commit 或按 hunk 暂存：文件只能整体暂存或取消暂存。
- 修订对比支持 merge-base 和直接对比模式，对比视图不支持行评论。
- 面板创建轻量标签；它会列出附注标签，但不能创建附注标签。
- 冲突解决可保留某一整侧、接受删除或标记手工编辑内容；没有按 hunk 的冲突编辑器。
- 创建分支只写入 ref，不切换 checkout；请明确选择分支并执行签出。
- 代码托管徽标和评审发布需要 forge 组合包、已登录的 `gh` 以及适用的开放变更请求。
- 暂存项使用 `refs/dsh-shelves/*`，通过 `origin` 同步，且不捕获被忽略的文件。
- 切换 workspace 也会改变 Session 的 agent 目录；面板会警告存在未提交变更，但不会阻止切换。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
