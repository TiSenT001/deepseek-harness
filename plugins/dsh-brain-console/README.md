# dsh-brain-console

**TiSenT Brain** 控制台：在 DSH 侧边栏里查看 / 启停大脑的各项服务与内部插件。

> 名称统一：侧栏入口、页面标题、图标 aria-label 都叫 **TiSenT Brain**；插件包名与面板 id 仍是 `dsh-brain-console`。

> 状态：**面板已实现**（分组服务卡 + 概览指标 + 底部日志控制台，明暗主题跟随宿主）

## 为什么是「控制台」而不是「守护」

2026-11-07 之前，大脑靠三层自动机制维持（HKCU Run → brain_guard → watchdog → body_daemon），
后果是：服务被重复拉起（曾堆到 14 个 translate_server 吃满 GPU）、人工停掉的会被 60 秒后拉回。
用户要求改成**人工控制**：开了就是开，关了就是关，崩了标红等人处理。

## 数据来源：`brain_manager`（:19998）

执行器是独立的 Python 进程，与 DSH 解耦（关掉 DSH，MCP 仍可给 Claude Code 用）。
本插件只做 UI：轮询 + 按钮。

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/units` | 单元列表（状态/端口/pid/ppid/脚本/启动参数/依赖/是否直属子进程；异常时带 `health_error`，崩溃时带 `last_exit_code`） |
| GET | `/health` | 管理器自身健康 |
| POST | `/units/<name>/start` | 启动（先启依赖） |
| POST | `/units/<name>/stop` | 停止（写抑制清单，旧守护不得拉起） |
| POST | `/units/<name>/restart` | 重启 |
| POST | `/units/<name>/adopt` | 接管：重启为 manager 的直接子进程 |
| POST | `/units/<name>/enabled` | 只改持久意愿（下次启动是否恢复），不立即起停 |
| POST | `/units/start-batch` | 管理器侧批量启动：body `{group}`，顺序拉起该组已停止单元，返回 `started` / `failed` 两队 |
| POST | `/units/stop-batch` | 管理器侧批量停止：body `{group}`，顺序停止该组在跑单元（写抑制清单），返回 `stopped` / `failed` |
| POST | `/units/restart-batch` | 管理器侧批量重启：body `{group}`，只重启在跑的单元，返回 `restarted` / `failed` |
| POST | `/units/<name>/truncate-log` | 清空该单元日志文件（不可恢复；在跑的服务从空文件继续写） |
| POST | `/manager/stop` | 关闭启动器：停掉全部在跑单元并结束 brain_manager 进程 |
| GET | `/actions/backups` | 备份快照列表（按时间倒序，含体积与总占用） |
| POST | `/actions/prune-backups` | 只保留最近 `keep` 个快照（`keep` 下限 1） |
| GET | `/actions/caches` | 大脑缓存登记表（各条目体积 + 风险等级） |
| POST | `/actions/caches/prune` | 按 id 清理缓存（受保护条目会被跳过） |
| GET | `/quality/failed-edges` | 实时列出 `failure_count > 0` 的边（`?limit=N`，上限 200） |
| GET | `/status/history` | 指标采样序列（`?days=N`，1–365，默认 30）：`edges` / `notes` / `sessions` / `db_size_mb` / `failure_edges` |

CORS：仅放行 `http://127.0.0.1:*` / `http://localhost:*`。

**并发模型**：HTTP 服务是线程池（`ThreadingHTTPServer`）——读请求（`/units`、`/status`、
`/quality/*`）并发处理，写请求（启停、批量、备份、清理、设置）由一把全局写锁串行化。
所以备份/批量启动这类慢操作不会再堵住面板的轮询（实测备份 3.5s 期间 `/units` 轮询
14 次、最长 330ms，全部成功）。

**写操作鉴权**：所有 POST 只接受本机来源——带 `Origin` 的请求必须是 `http://127.0.0.1*` /
`http://localhost*`，否则回 403；没有 `Origin` 的请求（curl / 宿主进程）放行。
（浏览器「简单请求」可以绕过 CORS 预检直接打本机端口，所以必须服务端自己校验，不能只靠响应头。）

## 受管单元（12）

| 组 | 单元 |
|---|---|
| 核心服务 | brain_server(:19995) · mcp_server(:19996) · embed_server(:19997) · translate_server(:19994) |
| 守护进程 | body_daemon · vault_watch · workspace_watch |
| 插件 | c4d_mcp · c4d_push · ue_mcp · ue_viewer · translator_api |

**子进程语义**：服务一律是 `brain_manager` 的直接子进程（`ppid == manager pid`），
manager 退出时按 `atexit` 回收。`body_daemon` 在被接管时（环境变量
`BRAIN_SUPERVISED_BY=brain_manager`）**只跑 cron，不再起停服务**。

**运行与关闭**：管理器由宿主路由 detached 拉起，服务在管理器的 Job Object 里——
关掉浏览器或 DSH 后它们照常跑，不依赖任何前端。要整体停下时点头部 ⋯ →「关闭启动器…」：
先停全部在跑单元，再结束管理器；之后面板显示连接失败，点提示里的「启动管理器」
（或运行 `tools/launcher/start_manager.cmd`）可重新拉起。关闭不改写持久意愿
（`enabled` 保持原样），下次启动恢复同一批单元。

**改了宿主半部要重启 DSH**：`src/index.ts` 这类宿主代码只在 DSH 启动时加载；
用仓库根的 `scripts/restart-dsh.ps1`（杀旧服务器 → 拉起新的 → 抓新 URL →
顺带拉起 brain_manager），`-DryRun` 可先看会做什么。

**任务管理器里的进程名**：服务进程直接用 `tools/launcher/py/<name>.exe`——由
`tools/launcher/build_named_python.py` 生成的 pythonw 副本，FileDescription 写成
`TiSenT Brain - <name>`、图标换成 `brain.ico`，所以任务管理器里按服务名显示，而不是清一色
"Python"。副本不在解释器目录里，管理器拉起时把解释器目录补进子进程 `PATH`（解析
python311.dll 与标准库）；副本是构建产物，不进 git（`tools/launcher/py/` 已忽略）。

## 代码结构

```
src/
  client.tsx      客户端入口：把面板注册进 DSH
  icon.tsx        面板图标（Lucide waypoints）
  index.ts        宿主入口：注册 /brain-console/api 前缀（路由实现在 server/）
  page.tsx        组合层：视图切换、快捷键与整棵 JSX
  api.ts          管理器 HTTP 客户端 barrel（实现在 api/）
  server/
    http.ts       路由宿主类型、JSON 响应、8KB 请求体解析
    manager.ts    管理器探活、去重启动、spawn 命名启动器
    graphProxy.ts 图谱同源代理（10s 超时）
    routes.ts     /brain-console/api 路由分发
  api/
    core.ts       地址、宿主配置、JSON 请求、动作标签
    backups.ts    备份/恢复、缓存、自愈记录、历史
    health.ts     体检、存储阈值、cron/趋势阈值、失败边、索引与嵌入
  hooks/
    useConsoleFeed.ts      轮询 /units + /status + /autostart（5s）
    useHistory.ts          趋势采样（挂载/手动刷新各取一次）
    useLogDock.ts          日志面板：打开/静默刷新/暂停/行数/清空
    useConsoleActions.ts   写操作 barrel（实现在 hooks/actions/）
    usePanelPrefs.ts       本地偏好订阅 + 分组折叠
    useCronAlerts.ts       cron 过期/失效计数
    useUnitGroups.ts       分组派生（纯函数在 unitGroups.ts）
    usePanelDialogState.ts 面板弹窗开关
    useManagerControls.ts  开机启动/宿主拉起/关闭启动器
    actions/
      useActionBusy.ts       共享 busy/error
      useUnitActions.ts      启停、分组批量、接管、随管理器启动
      useMaintenanceActions.ts 立即备份
  ui/
    UnitSection.tsx   分组标题 + 卡片网格
    ServiceCard.tsx   单元卡片
    LogDock.tsx       底部日志控制台
    GraphView.tsx     神经全景：采样、筛选与交互编排
    graph/
      api.ts          采样 / 邻居 / 搜索的同源客户端
      orbit.ts        三维轨道相机、透视投影与取景（纯函数）
      useOrbitCamera.ts 旋转 / 平移 / 缩放的阻尼与节点跟随
      useGraphData.ts 去抖采样 + 点击展开合并
      usePalette.ts   跟随主题令牌的调色板
      settings.ts     采样与力参数偏好（localStorage）
      GraphCanvas.tsx WebGL 画布宿主、标签叠加层与单一帧循环
      GraphToolbar.tsx / GraphSidebar.tsx / GraphPopover.tsx / GraphRange.tsx
      layout/         三维八叉树斥力、三维网格碰撞、球面种子与仿真生命周期
      render/         标签避让与主题调色板
      render3d/       three.js 场景（节点/加权连线/方向箭头着色器）与指针输入
    TrendDialog.tsx   趋势图（状态/图表在 trend/）
    types/            按领域拆分的类型（manager/backup/checkup/maintenance）
    styles/           按域拆分的 CSS 片段（base/panel/trend/graph/settings/cards/dialogs/log/responsive）
    ...              其余对话框与共享原语
```

## 图标

`src/icon.tsx` → `BrainConsoleIcon`：**Lucide `waypoints`**（ISC，官方路径，非自绘）——四个节点由连接线串起来，
是「神经链接 / 服务接线」的语义。与 Windows 启动器 exe 内嵌的 `brain.ico` 是同一份图形（透明底），
面板和任务管理器视觉一致。

```tsx
icon: (size: number) => <BrainConsoleIcon size={size} />
```

## 面板布局

```
标题行   TiSenT Brain · 运行计数（点：填充=全部运行，绿圈=开机自启）· 最后刷新 · [刷新图标] [更多 ⋯]
         ⋯ 菜单：立即备份 / 清理备份… / 清理缓存…（都打开对话框）/ 开机启动（勾选态 = 已开启）
指标带   数据库 / 知识边 / 笔记 / 记忆 / 失败边 / 上次备份；前五项带 30 天迷你趋势线，
         点开趋势对话框可切 7 / 30 / 90 / 365 天窗口，滚轮缩放、拖拽平移、双击重置，
         悬停读单点数值
分组     核心服务 · 守护进程 · 插件 —— 每组一组卡片；组名后按状态出现「全部启动 / 全部重启 / 全部停止」
卡片操作 图标按钮：列表=日志、刷新=重启、方块=停止、三角=启动（悬停出文字提示）
         单元 ⋯ 菜单：随管理器启动（勾选=下次管理器启动时恢复）/ 接管为子进程（仅外部进程）
         正在看谁的日志，那张卡片的日志图标就是按下态（aria-pressed）
日志     点卡片日志图标在底部展开常驻控制台；打开期间 4 秒静默刷新，停在底部自动跟随，向上翻看不打断
         头部可按关键词过滤（本地匹配，Esc 清空，右边显示「命中 / 总数」），一键复制当前可见内容，
         可暂停自动刷新（暂停时图标变播放），点「120 行」循环 120 / 300 / 1000 行，清空日志需先确认
```

- 头部只留刷新图标与「更多」菜单：备份、清理、开机启动都收进菜单，不再并排堆四个文字按钮
- 运行计数那个点是双色状态：填充色 = 是否全部运行，外圈绿环 = 开机自启已开启；悬停胶囊看自启说明
- 分组表头的「全部启动」只启动该组里已停止的单元，逐个下发，失败的会在顶部提示里列出来
- 「全部停止」先弹确认框列出将被停止的单元；停止会写抑制清单并把持久意愿置为 False，
  这些单元不会随管理器启动恢复，需要手动再启动
- 「全部重启」同样先确认，只重启该组里在跑的单元；已停止的不动
- 两个批量动作都优先走管理器侧批量接口；管理器还是旧代码（404）时自动退回逐个下发
- 不再单独显示「自启」文字片，跑数由胶囊文字表达，点只承担自启状态
- 单元 ⋯ 菜单收纳两个低频动作：「随管理器启动」只改持久意愿（`/units/<name>/enabled`，不立即起停）；
  「接管为子进程」只在该单元不是管理器子进程时出现（`/units/<name>/adopt`，会重启它一次）
- 指标带的「失败边」是唯一可点开的指标：打开只读明细（源/目标笔记、失败次数、来源、权重、最后出现时间）；
  指标带里的数字来自最近的 `metrics_snapshots`（每 6 小时一行），明细里是实时数，两者可能差几条
- 趋势采样：`metrics_snapshots` 每 6 小时写一行（2026-11-07 起新增 `edges` / `notes` / `sessions` / `db_size_mb` 四列，
  老库由 `_ensure_columns()` 自动补列），所以折线要攒几天才有形状；点数不足时对话框明说「数据不足」
- 「失败边明细」入口移到了趋势对话框里（先看趋势，再点「查看失败边明细」）
- 状态灯：运行中绿 / 已停止灰 / 异常红（不自动重启，等人工处理）
- 依赖提示：卡片元信息显示 `依赖 brain_server` / `被 mcp_server 依赖`（来自管理器 registry 的 `depends`）；
  停止一个有「在跑依赖者」的单元会先确认（例如停 brain_server 前提示 mcp_server 依赖它）
- 异常置顶：异常单元排在该组最前；顶部计数条旁显示「N 个异常」chip，点一下滚到第一张异常卡
- 失败边明细：底栏「复制清单（N 条）」把当前列表复制成 TSV（source/target/failures/weight/confidence/origin/last_seen）
- 卡片 ⋯ 菜单：查看详情（脚本 / 启动参数 / PID / 父进程 / 托管方式 / 运行时长 / 健康 / 退出码 / 依赖）、
  随管理器启动、接管为子进程
- 快捷键：`r` 立即刷新、`/` 聚焦日志过滤框、`Esc` 收起日志面板（对话框开着时 Esc 只关对话框）；
  进入神经全景或设置页后这些快捷键让位，避免和图谱的缩放/平移抢键
- 窄屏（≤720px）：卡片操作按钮换到第二行、单元名不截断；日志底栏过滤框收窄、高度 160px
- 主题：颜色全部走 `--dsw-alias-*` token，亮/暗色自动适配（暗色已实拍核对页面、日志底栏、趋势图、详情、菜单）
- 卡片元信息：运行中显示运行时长、pid、是否外部进程；已停止显示是否随管理器启动
- 异常时直接给出探测原因（`连接被拒绝` / `探测超时` / `HTTP 500` / `健康接口返回非 JSON`）；
  意外退出（管理器子进程崩溃）会显示 `退出码 N`，与人工停止区分开
- 每次操作后重新拉 `/units`，不自行推断状态
- 样式只用 DSH 主题令牌，明暗主题和「内容字号」设置同时生效；按钮、菜单、状态灯、图标与
  悬停提示全部复用宿主 `@deepseek-ai/dsh-client-ui-primitives`，不另造一套控件

## 神经全景：只读浏览大脑图谱

图谱页只调用 `graph/sample`、`graph/neighbors`、`graph/search` 三个只读接口，不提供编辑、删除或写入；
「展开邻居」只是把已有数据并入当前视图。布局、相机与渲染全部在前端完成：
（客户端依赖 three.js，构建时打包进 `lib/client.js`，运行时不额外装包。）

- **采样**：默认 1500 条边（可选 600 / 1000 / 1500 / 2000 / 3000），最小权重滑块改动后 300ms 才重新请求；
  类型与网络筛选在本地完成，不额外打请求。采样失败在顶部给原因和「重试」，不会清空已有图。
- **布局**：三维 Barnes-Hut 八叉树斥力 + 三维网格碰撞（>300 节点走八叉树），每 tick 只改速度；
  种子按 Fibonacci 球面方向与立方根半径均匀铺满球体，节点集变化沿用上一次坐标，展开时新节点贴着已放置的邻居落位；
  每条边的弹力由数据驱动：权重越高目标距离越短、拉得越紧，层级 core/working/peripheral 依次放松，
  关系类型中 `LEADS_TO`/`CAUSED` 收紧让链对齐、`ANALOGOUS_TO` 放宽做跨区桥接；布局菜单的「按数据调节边长与强度」开关可切回纯度数驱动。
  力滑杆（斥力 / 连线长度 / 向心）只给仿真加热，不重建、不重新采样。
- **渲染**：three.js WebGL 绘制——所有节点合批成一个 `Points`（着色器画圆点、按深度衰减大小），
  所有连线合批成屏幕空间加粗的四边形（宽度按权重、颜色按关系类型、透明度按 core/working/peripheral 层级），
  方向性关系（`DEPENDS_ON` / `LEADS_TO` / `CAUSED` / `SUPPORTS`）在终点前画箭头。
  节点按后端 13 种类型使用固定色阶（概念 / 笔记 / 代码 / 实体 / 事件 / 思考 / 归纳 / 资产 / 身份 / 数据 / DCC / 实验 / 运行），
  概念节点的亮核半径按 `mastery` 相对当前采样的最大值缩放；远近有尺寸差与深度淡化。
  标签画在独立 2D 叠加层，按度数排序并做矩形避让。
- **相机**：滚轮以光标为锚点缩放、左键拖拽旋转、右键或 Shift 拖拽平移，搜索命中后跟随节点直到布局冷却；
  取景按 98 分位包围球不断收敛，用户一旦手动操作就交还控制权。
- **交互**：悬停节点或连线都会显示完整字段（节点：类型 / 度数 / 掌握 / 状态；边：源 → 目标 / 关系 / 权重 /
  网络 / 层级 / 最后出现），悬停节点同时高亮一跳邻居并常显其标签；拖拽节点会钉在面向相机的平面上，
  松手后交还受力；点击节点只选中并展开一次邻居。右侧详情栏列出选中节点的 ID、掌握、状态与按权重排序的关联边，
  点关联边可跳到另一端。画布上 `+`/`-` 缩放、方向键平移，搜索框 `Esc` 关闭。
- **标签**：11px 固定字号，投影后在屏幕空间避让；悬停/选中节点永远保留。缩放很小时透明度有下限，
  大图首次取景仍能看到高度数节点的名字。
- **收纳**：节点类型、关系类型、网络、采样参数收进「筛选」浮层，类型与关系色点同时充当图例；
  力参数收进「布局」浮层；右侧详情栏保留选中节点、关联边、高度数节点和当前视图统计。
  窄屏（≤900px）隐藏详情栏，画布独占。

## 备份清理：先列出、再确认

「清理备份」不是一键删除，打开对话框先做三件事：

1. 拉 `/actions/backups`，每条快照标成**保留**或**将删除**（默认保留最近 2 个）；
2. 保留数用 −/+ 调，**下限 1**——永远留一个回滚点（管理器侧也会再夹一次）；
3. 只有点「删除 N 个 · 释放 X」才调 `/actions/prune-backups`，删完重新列一遍并显示释放空间。

删除由 `brain_manager` 执行（它是唯一执行器），前端只下发 `keep`。

## 缓存清理：只清大脑自己的

缓存原本散在 `.brain` 各处（`__pycache__`、`.ruff_cache`、`tmp`、`data/graph_cache.json`…）。
2026-11-07 起统一到 `path_config.CACHE_DIR`（`<vault>/.brain/cache/`）：

```
.brain/cache/
  pycache/   ← PYTHONPYCACHEPREFIX（字节码）
  ruff/      ← RUFF_CACHE_DIR
  tmp/ graph/ web/   ← 大脑自己的临时/图谱/联网缓存
```

- 统一靠环境变量：`brain_manager` 给所有子进程注入 `PYTHONPYCACHEPREFIX` / `RUFF_CACHE_DIR`
- 外部工具的缓存（HF 下载、Codex 运行时、DSH 临时目录）**不归大脑管**，不在清理范围
- 面板按登记表列出：`safe` 默认勾选、`confirm`（可疑孤儿/大件）需手点、
  `protected`（图像向量库、旧向量库）展示但不可选
- 清理仍走「先列后确认」，删完重新统计并显示释放量

## 冒烟测试

`tests/smoke.mjs`：只读验证面板能加载、卡片/KPI 渲染、⋯ 菜单齐全、备份与缓存对话框能列出条目，
以及失败边明细（两跳入口：KPI → 趋势 → 明细）、趋势对话框、单元 ⋯ 菜单。共 23 项。
所有会改数据的端点（`/actions/backup`、`/actions/prune-backups`、`/actions/caches/prune`）
在测试里都拦截成假应答——跑一百遍也不会删任何东西。

```bash
npm run verify          # 类型检查 + 冒烟（提交前跑这个）
npm run smoke           # 只跑冒烟
```

面板地址自动发现：dsh web 每次重启 token 都会变，但它把完整地址写在
`<DSH_HOME>/dsh_web_token.txt`（优先 `DSH_HOME`，其次宿主仓库 `.dsh-home`，最后 `~/.dsh`）。
也可以用 `DSH_PANEL_URL` 或 `--url` 显式指定：

```bash
DSH_PANEL_URL='http://127.0.0.1:3080/?token=xxx' npm run smoke
node tests/smoke.mjs --url 'http://...' --shot smoke.png   # 可选截图
```

Playwright 从宿主仓库解析（`apps/web` 的依赖），插件自己不带 `node_modules`；
宿主路径可用 `DSH_REPO` 覆盖。全部通过退出码 0，任一项失败退出码 1。

## CI

`.github/workflows/brain-console.yml`（仓库根）：只在 `plugins/dsh-brain-console/**` 变更时触发，
单独安装 typescript/tsdown/类型包（不装整个 monorepo，约 1 分钟），跑 `typecheck` + `build`。

冒烟测试不在 CI 里跑——它需要真实运行的 dsh web + brain_manager。冒烟属于本地门禁：
提交前 `npm run verify`。
