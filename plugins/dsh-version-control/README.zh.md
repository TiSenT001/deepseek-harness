---
description: "复制预构建的版本管理组合包，其中包含 Host 服务、浏览器视图、元数据和重建脚本。"
kind: "package-bundle"
---

# dsh-version-control

[English](README.md) | 中文

## 概述

安装一个把版本管理 Host 服务与浏览器视图合并到单个目录的组合包。需要在 DSH 源码 checkout 之间复制面板，且不在目标机器上重新构建时，使用此交付目录。目录包含预构建运行时、类型元数据、patch 文档、显示元数据和 PowerShell 重建脚本。它不添加模型工具或提示词内容。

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

把 `dsh-version-control` 复制到 DSH 源码 checkout 的 `plugins/` 目录。使用以下命令安装或移除本地组合包，并把 `<name>` 和 `<checkout>` 替换为你的值：

```text
dsh plugin --profile <name> add <checkout>/plugins/dsh-version-control
dsh plugin --profile <name> remove dsh-version-control
```

add 命令会协调 profile 并激活 `version-control` 行。更改已安装的组合包后重启 DSH，然后在 Web UI 中打开对话即可使用版本管理视图。

### 你得到什么

组合包提供分支浏览、提交图谱与详情、待定变更、补丁审查、标签、暂存项和显式仓库操作。Host 运行时通过 Session 的服务访问 Git，浏览器运行时则贡献对话视图。

### 从源码重建

更改 `packages/scm/scm` 或 `packages/scm/client-ui-scm` 后，从仓库根目录运行以下命令：

```powershell
powershell -ExecutionPolicy Bypass -File plugins\dsh-version-control\pack.ps1
```

脚本会构建两个源码包，复制其运行时和声明，为此目录重写包标识符，并刷新显示元数据。重建后重新安装此目录。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节——点击展开</summary>

patch 插入一个 `version-control` 行，对应包同时包含两个运行时面。重建脚本从两个 workspace 包生成此目录，因此行为仍由这些包的源码和测试负责。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | 把合并后的组合包插入 profile |
| [`lib/index.js`](lib/index.js) | 预构建 Host 服务与仓库操作 |
| [`lib/client.js`](lib/client.js) | 预构建浏览器版本管理视图 |
| [`pack.ps1`](pack.ps1) | 重建并组装交付目录 |
| [`package.json`](package.json) | 组合包、Client、导出与运行时元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [SCM 包索引](../../packages/scm/README.zh.md)——浏览拥有此行为的 workspace 包。
- [Host 包](../../packages/scm/scm/README.zh.md)——Git 行为、配置与仓库限制。
- [浏览器包](../../packages/scm/client-ui-scm/README.zh.md)——面板行为与浏览器侧限制。

-----

<a id="model-experience"></a>
## 模型体验

通过 workspace 切换改变 Session 目录时发出的 working-directory 通知间接产生影响；其他面板操作不添加模型输入。

#### KV Cache 影响

Workspace 切换可通过 working-directory 服务影响后续目录上下文；其他面板内容不添加请求前缀。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

这些约束适用于此交付目录。

- 预构建 Host 运行时从源码 checkout 的根 `node_modules` 解析框架依赖；请把目录保留在该 checkout 内。
- 重建脚本面向 PowerShell 5.1 或更高版本，并需要仓库的 pnpm workspace 工具链。
- 产品工作流限制与 Host 包和浏览器包文档中的限制相同。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者的工作上下文——点击展开</summary>

无。

</details>
