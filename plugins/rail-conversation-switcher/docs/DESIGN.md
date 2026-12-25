# 侧栏收起时的会话切换器与提示音

日期：2026-12-25
状态：已实现
位置：`plugins/rail-conversation-switcher/`

## 目标

- 左侧栏收起为 56px rail 时，不展开侧栏即可查看并切换会话。
- 任意会话（当前或后台）一轮运行结束，或出现阻塞项（审批、提问、计划确认）时，播放可区分的提示音。
- 以本地 bundle 交付；为让侧栏底部同时容纳多个插件按钮，另对 `ui-sidebar` 的底部按钮区做竖排布局修正。

## 非目标

- 不做会话内容搜索，v1 只按标题、工作区、路径和 Session ID 过滤。
- 不新增快捷键，不调用桌面系统通知。
- 不把插件加入仓库的 package 体系。

## 方案取舍

- **A（已选）**：在 `sidebar.footer.action`（Settings 上方）注册一个只在收起状态渲染的按钮，点击后在 rail 右侧弹出会话浮层；点会话即切换，不离开当前对话。
- **B（未选）**：用 `sidebar.panellist` 图标加 `main` 页面打开会话列表。最原生，但切换时中间区域会先变成列表页。
- **C（未选）**：在 `conversation.header.leading` 放会话下拉。侧栏隐藏后也可用，但无法只在收起状态显示。

## 依据（当前版本 0.4.0-alpha.1）

- 侧栏收起后保留 56px rail；`sidebar.footer.action` 在展开和收起时都渲染，并收到 `wide` 参数。
- `sidebar.panellist` 图标只能选中对应的 `main` 面板，不能弹浮层，所以不采用。
- 会话目录来自 `ctx.sessions.list`；运行、未读、阻塞状态来自 `ctx.uiSession.sessionStatus`；归档和置顶集合来自 `ctx.workspaces.list`。
- 切换会话调用 `ctx.uiWorkspace.openSession(id)`，同步切回该会话。
- 顶部“新建对话”调用 `ctx.uiWorkspace.startSession()`，沿用当前或最近工作区的规则；每个工作区分组标题右侧的“＋”调用 `ctx.uiWorkspace.startSession(workspaceId)` 直接在该工作区新建对话。
- 顶部另有“新建工作区”按钮：调用 `ctx.uiWorkspace.pickDirectory()` 选择目录，再调用 `ctx.workspaces.create({ path })` 注册工作区；空工作区也会显示为分组，可用组标题的“＋”新建对话。
- 工作区分组标题悬停或聚焦时显示重命名和删除按钮：重命名使用 `ctx.workspaces.rename()`，删除先确认再使用 `ctx.workspaces.delete()`；只删除工作区登记，不删除会话和文件。
- 会话行悬停或聚焦时显示重命名和归档按钮：重命名使用 `session/rename` Remote；归档使用 `ctx.uiWorkspace.archiveSession()`，运行中的会话会被 Host 拒绝并给出提示。DSH 没有永久删除会话的客户端接口，所以界面使用“归档对话”。
- 重命名输入框和删除/归档确认在对应的工作区标题或会话行原地展开，不跳到浮窗顶部；Esc 先取消当前表单或确认，再关闭浮窗；错误显示在对应原地表单或顶部提示条。
- `pendingInteraction` 是每个会话当前优先级最高的待处理交互，带稳定的 `key` 和 `kind`，出现或 `key` 变化即视为新的阻塞项。

## 行为规格

### 入口与浮层

- 注册 `sidebar.footer.action` 条目，组件只在 `wide === false` 时渲染按钮；展开状态下界面保持原样。
- 按钮在 rail 底部、Settings 上方，使用自绘的会话图标，提供本地化的可访问名称。
- 存在未读完成会话时，按钮右上角显示绿色未读小圆点，可访问名称带上未读数量。
- 点击按钮打开浮层。浮层固定在 rail 右侧并向上展开，宽度约 340px，高度限制在视口内，列表内部滚动。
- 浮层顶部提供“新建对话”按钮、搜索框和关闭按钮；搜索框打开时自动聚焦；支持 Esc 关闭并将焦点还给按钮、点击外部关闭。
- 列表支持上下方向键和 Enter；行可点击，选择后调用 `openSession`、关闭浮层并清空搜索。
- 空列表、无匹配结果、会话目录未就绪各显示一条本地化说明。

### 列表内容

- 数据通过根标准 Hook 读取：`useSessions`、`useWorkspaces`、`useSessionStatus`。
- 隐藏归档会话、空白（未开始对话）会话，以及 `origin` 为 `subagent` 或 `side` 的会话。
- 按工作区分组，分组顺序沿用工作区列表顺序；组内按 `updatedAt` 从最近到最早排序；没有工作区归属的会话归入末尾的“未分组”。
- 搜索时只保留有匹配项的工作区分组。每行显示标题、cwd 末段和状态文字；当前会话带选中标记。
- 状态用整行底色显示：运行中的整行是从左到右循环流动的高亮，阻塞项整行黄色，完成未读整行绿色，失败整行红色；不再使用小圆点，并遵循系统的减少动态效果设置。
- 工作区分组标题是可点击的折叠按钮，显示会话数量；折叠状态保存在当前页面内存中，搜索时自动展开有匹配的分组，清空搜索后恢复原折叠状态。
- 搜索不区分大小写，空白分隔的每个词都必须匹配标题、显示标题、工作区名、cwd 或 Session ID 之一。

### 提示音

- 提示音引擎放在插件 `apply` 作用域里，而不是组件里，这样浮层关闭时仍会响应。
- 每个会话记录上一次的 `running` 和 `pendingInteraction`：
  - 已存在的会话从无阻塞变为有阻塞，或阻塞 `key` 改变：播放**阻塞音**。
  - 会话从 `running === true` 变为 `false`，且当前没有待处理阻塞项：播放**完成音**。
  - 同一次更新里既结束运行又出现阻塞时，只播放阻塞音。
- 首次订阅得到的快照只建立基线，不发声；插件重载、初次加载时已有的阻塞和已结束的轮次不补响。
- 子代理会话的普通运行结束不单独发声；它们的阻塞项仍会提示。侧边对话按普通会话提示。
- 多个会话在 800ms 内产生的提示合并为一次，阻塞音优先于完成音。
- 两种音效都用 Web Audio 合成，不打包音频文件：完成音为短促上升双音，阻塞音为短促下降双音，总时长不超过 0.4 秒。
- 浏览器自动播放策略要求先有用户交互：在首次 `pointerdown` 或 `keydown` 时创建并恢复 AudioContext，也支持在浮层里点“试听”解锁。音频不可用或仍被阻止时静默跳过，不重放迟到的提示。
- 浮层底部提供提示音总开关、音量、完成音试听和阻塞音试听；设置以 JSON 存到 localStorage，默认开启、音量 0.6。读写失败不影响其余功能。

### 技术与生命周期

- 本地 bundle 包名 `@local/rail-conversation-switcher`，无运行时依赖，`engines.dsh` 为 `^0.4.0-alpha.1`。
- Host 半包只有空的 `apply()`；客户端半包用 `window.__ModuleLoader__.load` 注册，React 来自 `require('react')`，不导入其他 DSH Client 包。
- 客户端插件注入 `slots`、`locale`、`sessions`、`workspaces`、`uiSession`、`uiSession:sessionStatus`、`uiWorkspace`。
- 样式在组件内以 `<style>` 渲染，只使用 `--dsw-alias-*` 等主题 token，类名带插件前缀；卸载组件时样式随 DOM 移除。
- 语言字典注册中英文（`zh`、`en`）；插件元数据、详情文档 `docs/DETAIL.md` 和自绘图标随包提供。
- 所有订阅、DOM 监听、AudioContext 和插槽注册都通过 `ctx.effect` 或 `ctx.slots.inject` 释放；卸载后不再发声，也不残留按钮和浮层。
- 宿主 `ui-sidebar` 的 `.footerActions` 改为竖向排列，避免多个底部插槽按钮在 56px rail 中并排挤压。
- 通过 `plugin_manager` 的 `install_bundle` 安装，目标为本目录的绝对路径。

## 验证

- 检查 `client.js`、`index.js` 语法，以及 `package.json`、语言 JSON、`cordis.patch.yml` 的格式。
- 安装后确认 bundle 的 `application` 结果为已生效，并通过 `cordis_inspect` 查看 `sidebar.footer.action` 上的注册条目。
- 在现有页面手动验证：侧栏收起时打开浮层、搜索、切换会话、当前标记、Esc 与点击外部、焦点返回；展开侧栏时按钮不出现。
- 验证提示音：两种试听按钮；真实触发一次完成与一次审批/提问阻塞；确认初次加载不误响、多会话合并、关闭开关后静音。
- 重载插件和卸载插件后，确认界面与监听均清理干净。

## 已知限制

- 完成音基于 Agent 运行状态。一次只发一条消息时正好等于一轮结束；运行中连续追加的排队消息共享一次运行区间，只在整段结束时响一次。阻塞音按每个阻塞请求判断。
- macOS 桌面端收起侧栏后整个 rail 会被隐藏，Windows 桌面端收起后的标题栏布局也会隐藏侧栏底部，这些状态下入口不可用；Web 页面的 56px rail 不受影响。
- 断线重连后，若观察到某普通会话在断线期间结束运行，会补播一次完成音。
- 提示音只在页面打开期间有效，不是系统级通知；设置只保存在当前浏览器的 localStorage 中。
- DSH 客户端没有永久删除会话的接口；“删除对话”由归档实现，可在侧栏的已归档列表中恢复。
