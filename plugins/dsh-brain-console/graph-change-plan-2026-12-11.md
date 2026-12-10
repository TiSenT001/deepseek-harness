# dsh-brain-console 图谱改动方案与对话总结

日期：2026-12-11
范围：`plugins/dsh-brain-console`（DSH 宿主加载的 3D 神经图谱可视化插件），以及外部 brain 服务 `G:\个人知识库\.brain`

---

## 一、本次对话总结

### 背景
本会话延续上一阶段的图谱可视化迭代。上一阶段已完成并验证「方向轴（按字段沿轴排列）」特征；本阶段用户提出新需求后，在中途明确喊「停」，因此本阶段只做了调查和一处源码改动，尚未构建/验证。

### 上一阶段已完成并验证（方向轴特征）
- `src/ui/graph/layout/forces.ts`：新增 `AxisField` 类型、`axisField` / `axisStrength` 力参数、`axisValuesOf` 纯函数（度数对数压缩 / 掌握度居中 / 类型分带）。
- `src/ui/graph/layout/simulation.ts`：轴激活时 X 方向让位给字段投影，Y/Z 保持自由聚类；跨度自适应保持各向同性。
- `src/ui/graph/GraphLayoutMenu.tsx`：「布局」弹层加「方向轴」分区（字段 chip + 轴向强度滑块）。
- 验证全绿：`typecheck`、`build`、`test:unit` 46/46、`smoke` 23/23；线上截图确认度数轴下 hub 被拉到右侧、聚类保留、控制台无报错。

### 本阶段进行中（被「停」打断）
用户需求（原话）：**「能不能直接显示完整字段，不要有点击显示完整字段以及边数限制？」**

拆解为两点：
1. 节点/边的**字段直接显示全文**，不要截断成省略号、不要靠悬停/点击才看完整。
2. 去掉**边数限制**，尽量展示全库的边。

调查结论：
- **标签截断**在前端：`src/ui/graph/render/labels.ts` 把超过 18 字符的标签截成 `前17字 + …`（两处）。
- **边数限制**分两层：
  - 前端：`useGraphData.ts` 把 `settings.density` 作为 `max_edges` 传给后端；`settings.ts` 的 `DENSITY_OPTIONS = [600, 1000, 1500, 2000, 3000]`，`MAX_NODES = 1200`。
  - 后端（外部服务）：`G:\个人知识库\.brain\memory_os\graph\graph_browse.py` 第 290–291 行把 `max_edges` 硬封到 **3000**、`max_nodes` 封到 **2000**，并在第 364 行按样本内度数裁节点。后端当前运行的是冻结构建 `tools/launcher/py/brain_server.exe`，**改源码后必须重建并重启 brain_server 才生效**。
- 实测探测（直连 `http://127.0.0.1:19995/graph/sample`）：
  - 全库总量：24771 边 / 14912 节点。
  - `max_edges=999999` → 后端仍回 `sample.max_edges=3000`（确认被封）。
  - `max_edges=0` → 后端当成默认 1500 处理。
  - `max_edges=3000 & min_weight=0` → 返回 2269 边 / 1951 节点。

已做的改动（**仅 1 个文件，未构建、未验证**）：
- `src/ui/graph/render/labels.ts`：去掉 18 字符截断（标签全文绘制）；碰撞盒 `MAX_WIDTH` 160 → 360；可见标签预算由「>200 画 26 / >120 画 60」放宽为「>400 画 50 / >150 画 100」。

未完成：
- 前端「不限制」选项（settings / 菜单 / useGraphData）。
- 后端封顶的去除与 brain_server 重建重启。
- 任何构建、单测、浏览器验证。

用户随后要求导出对话记录（已告知 TRAE 自带的 Export Chat 入口），并要求本文件。

---

## 二、改动方案

### 需求拆解
1. **完整字段直接显示**：画布上的节点标签不截断、不省略，直接画全文；悬停提示保留（仍可看度数/权重等元信息）。
2. **去掉边数限制**：让图谱能展示全库的边，而非被 3000 边封顶。

### A. 前端改动（本仓库内）

#### A1. 标签显示全文 —— 已改，待验证
文件：`src/ui/graph/render/labels.ts`
- 删除两处 `node.label.length > 18 ? … : node.label` 截断，统一用 `node.label` 全文。
- `MAX_WIDTH` 160 → 360（仅碰撞避让盒宽度，文字仍按真实宽度绘制）。
- 可见标签预算：`>200 ? 26 : >120 ? 60` → `>400 ? 50 : >150 ? 100`（大图多显示一些标签，碰撞避让保证不重叠）。
- 验证项：浏览器截图确认无 `…` 省略号、长标签不互相覆盖、控制台无报错；`test:unit` / `smoke` 全绿。

#### A2. 边数上限增加「不限制」选项 —— 未做
文件：
- `src/ui/graph/settings.ts`
  - `DENSITY_OPTIONS` 增加一个哨兵值（如 `0`）表示「不限制」。
  - `DEFAULT_GRAPH_SETTINGS.density` 是否默认 `0` 待确认（见决策点）。
  - `loadGraphSettings` 兼容历史已存的数值。
- `src/ui/graph/GraphFilterMenu.tsx`
  - 采样下拉中显示「不限制」选项。
- `src/ui/graph/useGraphData.ts`
  - `density === 0` 时，`max_edges` 传一个足够大的数（如 `1_000_000`），让后端取到自己的上限。
  - `MAX_NODES` 由 1200 提到 2000（后端 `max_nodes` 当前上限），匹配拉满请求。
- 注意：仅靠前端无法突破后端 3000 边封顶——「不限制」在前端只是把请求拉满，真实返回量仍取决于 B 是否同步改后端。

### B. 后端改动（工作区外：`G:\个人知识库\.brain`）

文件：`memory_os/graph/graph_browse.py`
- 第 290 行：`max_edges = min(max(int(max_edges or 1500), 100), 3000)` → 去掉 `3000` 封顶（或抬高到足够大，如 `100_000`）。
- 第 291 行：`max_nodes = min(max(int(max_nodes or 800), 50), 2000)` → 去掉 `2000` 封顶（或抬高）。
- 生效前提：重建 `tools/launcher/py/brain_server.exe` 并重启 brain_server（当前跑的是冻结构建，源码改动不自动生效）。
- 风险：全量 24771 边 / 14912 节点下，前端力导向仿真与 WebGL 渲染的性能/帧率需实测观察；若卡顿，前端仍保留一个较大的安全上限（而非完全不封顶）作为兜底。

### C. 验证清单
1. `npm run typecheck`、`npm run build`（插件目录，用 `npm.cmd`）。
2. `npm run test:unit`、`npm run smoke` 全绿。
3. 浏览器（新开导航加载新 `lib/client.js`）：
   - 全文标签：无省略号、无重叠、控制台无红错。
   - 选中「不限制」后边数显著增加（接近全库量）、布局能收敛、交互不卡。
4. 若改了后端：重建重启后，`/graph/sample` 返回 `edge_count` 接近 `totals.edges`。

### 决策点（需用户确认后再动手）
1. **是否改后端** `G:\个人知识库\.brain\memory_os\graph\graph_browse.py` 并重建重启 brain_server？（涉及工作区外文件 + 重建流程）
2. **全量是否仍要安全上限**：前端/后端完全不封顶，还是保留一个较大上限（如 50000 边）防性能崩溃？
3. **「不限制」是否设为默认值**，还是仅作为可选项、默认沿用当前 1500？

---

## 三、当前代码状态（截至停手时）

| 文件 | 状态 |
|------|------|
| `src/ui/graph/render/labels.ts` | 已改（去截断 + 放宽宽度/预算），**未构建、未验证** |
| `src/ui/graph/settings.ts` | 未动 |
| `src/ui/graph/GraphFilterMenu.tsx` | 未动 |
| `src/ui/graph/useGraphData.ts` | 未动 |
| `G:\个人知识库\.brain\memory_os\graph\graph_browse.py` | 未动（后端封顶仍在） |
| 构建 / 单测 / smoke / 浏览器 | 均未运行 |

> 提醒：`labels.ts` 的改动目前是「未验证半成品」。若决定不继续本方案，应把该文件回退到改动前，避免留下不一致状态。
