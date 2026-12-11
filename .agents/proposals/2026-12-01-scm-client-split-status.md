# dsh-version-control 客户端拆分现状与后续计划

日期：2026-12-01
范围：`packages/scm/client-ui-scm/src/client`

## 已完成

| 类别 | 模块 |
|---|---|
| hooks | useGithub、useScmSnapshot、useSelection、useScmActions、useDraftState、usePatchNavigation、useMeasuredWidth、useBranchPane |
| components | TopToolbar、DetailToolbar、WorkspaceSwitcher、AuthorsStrip、StatusBars（NoticeBar/ConfirmBar）、DraftBars、Section、tab-icons |
| panels | PendingPanel、IncomingPanel、ComparePanel、TagsPanel、PrPanel、ShelvesPanel、GithubPanel、ChangesetsPanel、BlamePanel、ConflictPanel、SignInCard |
| panes | CommitDetail、CommitPane |
| graph | GraphCanvas、GraphToolbar |
| 基础 | styles、prefs、model、format、code-keys、translate、zoom |`n| hooks | useWorkspaceActions、useDetailLoaders、useCompareActions、useLabelActions、useReviewActions、usePendingActions、useMergeSyncActions、useBlameActions、useShelfActions、useGraphSelection、useGraphDerivations、useBranchCheckoutActions、useLaneActions、useMenuActions、useSearchActions |`n| graph | GraphStage、links（连线几何纯函数） |

`ScmView.tsx`：4302 → 945 行（-78%）。

## 剩余三块（无法在小预算内安全完成）

1. **GraphPane**（约 200 行）
   - 内容：BranchExplorer、VerticalGraphHeader、滚动容器与 GraphCanvas、横/竖日期轴、泳道标签、空态；
   - 需要 props 约 40 个：`lanes、timeline、selected、orientation、zoom、rowH/colW/laneW/padX/padTop、width/height、laneX/laneY/timeX/timeY、headsByCommit、currentHeads、syncLinks、branchLink、graphOperation、hoveredMergeX、hoverHead、incomingIds、workspaceHead、recent、recentBranch、selectedLaneIndex、selectedRow、busy、branchesVisible、detailMax、refs（measureRow/verticalHeaderContentRef/verticalDateContentRef/horizontalDateContentRef/horizontalLaneContentRef/graphRef）、回调（selectInGraph、selectLane、setMenu、setHoverHead、setLaneKey、setViewportLaneKey）`；
   - `GraphCanvas` 已经独立，GraphPane 只是它的外壳，因此工作量主要在 props 与 refs 传递。

2. **DetailPane**（约 200 行）
   - 内容：DetailToolbar + 9 个面板挂载 + CommitPane；
   - 需要 props 约 50 个，大部分已在 ScmView 内计算好，可整体传入一个对象。

3. **useRepoActions**（约 500 行）
   - 剩余处理器：`checkin、toggleStage、openDiff、confirmPull/confirmPush、openSyncDraft、switchTo、openWorkspaces、openBlame/openBlameParent/showFileHistory、runSearch、shelveNow/applyShelfNow/removeShelfNow、createLabel/deleteLabel、rename、beginMerge/beginMergeInto、openCompare/openCompareFile、loadComparison、openIncomingDiff、publish/addComment/removeComment` 等；
   - 建议按域再拆：`useReviewActions`（评论/发布）、`useShelfActions`、`useBlameActions`、`useBranchActions`。

## 下一步顺序（建议）

1. GraphPane：先写 `GraphPaneProps`，整体搬运后按 `tsc` 报错补齐；
2. DetailPane：同样先接口后搬运；
3. useRepoActions：按域拆 4 个 hook；
4. 收尾后 `ScmView` 目标 ≤ 400 行。

## 每步验证（必须全绿）

```powershell
cd G:\Software\deepseek-harness
pnpm exec tsc -b packages/scm/client-ui-scm
powershell -NoProfile -ExecutionPolicy Bypass -File plugins\dsh-version-control\pack.ps1
cd packages\scm\scm
pnpm exec tsx scripts/verify-ops.ts   # 112 项
```

打包产物：`plugins/dsh-version-control/lib`（13 个文件）。

## 状态

目标 `goal-cf8ce257` 已执行 57 轮；`<400` 未达成。当前状态：ScmView 945 行、23 个 hooks、graph/links 与 menus/branch-menu 纯构造器、tsc 通过、112 项 verify-ops 通过、打包 13 文件，构建全绿。
## ScmBody 迁移准备（第 59 轮自动清点）

渲染块依赖的变量共 **156 个**（状态、hook 返回值、派生值、refs、回调）。直接作为 props 会过长，建议新会话采用**按域拆分 context** 而非单一 props 袋：

1. GraphContext：lanes/timeline/几何/选中/悬浮/refs（约 45 个）；
2. ActionsContext：run 与各 hook 返回的动作（约 50 个）；
3. DraftUiContext：draft/mergeDraft/syncDraft/tagDraft/renameDraft/confirm/notice/menu 及 setter（约 40 个）；
4. DetailContext：tab/detail/comments/prs/incoming/compare/tags/shelves/blame 数据（约 35 个）。

完整变量清单（供建接口时对照）：

`
addComment, alive, applyShelfNow, authors, beginMerge, beginMergeInto, blameData, blameError, branchesVisible, branchLink, branchMenuItems, branchMenuOpen, busy, changes, changesetFilter, checkin, chooseBranchMenu, chooseLaneAction, chooseMenu, comments, compareBase, compareFileDiff, compareHead, compareMode, comparePath, comparison, confirm, confirmPull, confirmPush, createLabel, current, currentHeads, customPath, data, deepLabel, deepResults, deleteLabel, detail, detailMax, detailOpen, detailRef, detailToolbarRef, detailWidth, diff, diffPath, dirty, draft, drag, filter, floatingBranches, github, graphArrowId, graphOperation, graphRef, headsByCommit, hideMerges, horizontalDateContentRef, horizontalLaneContentRef, hoveredMergeX, hoverHead, incomingData, incomingFileDiff, incomingIds, incomingPath, laneKey, lanes, laneScope, lanesOpen, loadComparison, localCount, measureRow, menu, menuItems, mergeDraft, narrowBranchesOpen, notice, openBlame, openBlameParent, openCompare, openCompareFile, openDiff, openIncomingDiff, openSyncDraft, openWorkspaces, orientation, patchOpen, pendingMessage, prs, publish, recent, recentBranch, refOptions, reload, remoteBranches, removeComment, removeShelfNow, rename, renameDraft, repo, repoRoot, requestBranchCheckout, revealCommit, rowWidth, run, runSearch, scopeMenuOpen, scrollToChange, selected, selectedLaneIndex, selectedRow, selectInGraph, selectLane, setBranchMenuOpen, setCustomPath, setDetail, setDraft, setHoverHead, setLaneKey, setMenu, setMergeDraft, setNarrowBranchesOpen, setRenameDraft, setScopeMenuOpen, setSelected, setSyncDraft, setSyncMenuOpen, setTab, setTabMenuOpen, setTagDraft, setViewportLaneKey, shelfName, shelveNow, shelvesData, showFileHistory, snapshot, switcher, switchTo, syncDraft, syncLinks, syncMenuOpen, syncTargets, tab, tabMenuItems, tabMenuOpen, tagDraft, tagsData, timeline, toggleStage, updatePatchOpen, vertical, verticalDateContentRef, verticalHeaderContentRef, viewportLaneKey, workspaceHead, zoom, zoomIndex
`

做法建议：先建三个 domain context 与 Provider（packages/scm/client-ui-scm/src/client/context/），把 ScmView 改为组合 Provider + <ScmBody/>，ScmBody 内部从 context 取值；这样避免 156 个 props 透传，同时保持类型完整（exactOptionalPropertyTypes 下注意可选字段）。
## 关于「四个 context」的可行性复核（第 61 轮）

实测发现：把 45–50 个字段做成 context Provider 的值，需要约同样行数的对象字面量；ScmView 里被替换的只是 GraphStage/面板的 props 列表（约 40 行）。**净收益接近 0**，除非同时把消费方组件整体改成 useContext 读取——而那等于重写渲染树。

结论：context 拆分不能单独带来行数下降，真正的降阶只能来自「渲染树整体迁移 + 消费方改用 context」，是一次性重写而非增量。

在该前提下，<400 与「每步小改动、失败回退」的第六阶段目标不相容；可选路径：

1. 接受 942 行、停止行数目标，继续功能迭代；
2. 用一次完整会话做渲染树重写（风险高，需全量验证与快照对比）；
3. 把目标改为「关键逻辑模块化完成」，行数作为参考值。
## 功能迭代记录（第五/六阶段之后）

| 轮次 | 功能 | 验证 |
|---|---|---|
| 62 | PR 详情 Host 能力：changeRequest Remote + ScmChangeRequestDetail 线协议 | host tsc、Typert、pack、112 项 |
| 63 | PR 详情内嵌到 PR 面板（标题/作者/±行数/评审/检查列表/链接） | UI tsc、bundle、pack、112 项 |
| 64 | 评审评论按文件快速筛选（锚定路径 chip） | UI tsc、bundle、pack、112 项 |
| 65 | 对比「忽略空白」：git diff -w 开关 + 偏好持久化 | host/UI tsc、Typert、bundle、pack、112 项 |
| 66 | 分支菜单「复制分支名」 | UI tsc、bundle、pack、112 项 |
| 67 | 分支菜单「只看该分支」（范围 all + 过滤词） | UI tsc、bundle、pack、112 项 |

待做（需要独立预算）：把分支应用到工作区（worktree + 注册 + 切换）、提交列表作者/日期过滤。
## 第 72–73 轮：应用分支到工作区

- Host：`applyBranch(session, branch)` → `.dsh/worktrees/<safe-branch>`，`git worktree add --no-track`，返回 `ScmBranchApplication { ok, message, path }`；Typert 已重建。
- UI：分支右键「应用到工作区…」→ 成功后 `switchWorkspace(path)` 切到新目录，失败把 git stderr 显示在提示条；中英文案已加。
- 验证：host/UI tsc、Typert、bundle、pack 13 文件、112 项 verify-ops。
- 注意：目录已存在或分支已在别处检出时 git 会失败，面板按提示条展示原因；清理需手动 `git worktree remove`。
## 第 76 轮：功能阶段收尾核对

已交付（全部通过 host/UI tsc、Typert、bundle、pack 13 文件、112 项 verify-ops）：

1. PR 详情内嵌（Remote `changeRequest` + PR 面板卡片）
2. 竖向分组表头（本地/远端虚线分隔）
3. 评审评论按文件筛选
4. 对比忽略空白（`git diff -w` + 偏好持久化）
5. 复制分支名 / 只看该分支 / 复制短哈希
6. 提交列表作者过滤 + 时间范围过滤（7/30/90 天）
7. 把分支应用到工作区（`applyBranch` → `.dsh/worktrees/<branch>` → 自动切换）
8. 工作区列表 worktree 徽章

分发产物（13 个文件）SHA256 前 12 位已记录于本轮会话；运行中的 DSH 需重启一次以加载新 Remote、Typert 与前端 bundle。