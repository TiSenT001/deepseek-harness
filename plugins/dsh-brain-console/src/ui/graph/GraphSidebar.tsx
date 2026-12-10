/** 图谱右侧详情：选中节点的完整字段与关联边、高度数节点与当前可见统计。 */
import type { GraphEdge, GraphNode } from './api.ts'
import { ClearIcon } from './icons.tsx'
import {
  masteryText, relationColor, relationDirected, relationLabel, stateLabel, tierLabel, typeColor, typeLabel,
} from './theme.ts'

/** 关联边列表最多显示多少条；其余按权重截断。 */
const MAX_INCIDENT_EDGES = 40

export interface GraphSidebarProps {
  selected: GraphNode | null
  /** 全部采样边；关联边列表按选中节点过滤。 */
  edges: readonly GraphEdge[]
  /** 采样节点索引；用于把边的另一端解析成标签。 */
  nodesById: ReadonlyMap<string, GraphNode>
  onExpand: (id: string) => void
  onCenter: (id: string) => void
  onClear: () => void
  topNodes: readonly GraphNode[]
  onSelect: (id: string) => void
  stats: { nodes: number; edges: number; networks: number }
}

/** 边的完整说明，用作关联边条目的悬停提示。 */
function edgeDetail(edge: GraphEdge): string {
  const parts = [relationLabel(edge.type), `权重 ${edge.weight.toFixed(2)}`]
  if (edge.network !== null && edge.network !== undefined && edge.network.length > 0) parts.push(edge.network)
  parts.push(tierLabel(edge.tier))
  if (edge.last_seen !== undefined && edge.last_seen.length > 0) parts.push(`最后 ${edge.last_seen.split('T')[0]}`)
  return parts.join(' · ')
}

/**
 * 渲染图谱侧栏。
 * @param props - 选中节点、关联边、高度数节点与统计
 * @returns 侧栏
 */
export function GraphSidebar(props: GraphSidebarProps): JSX.Element {
  const { selected, edges, nodesById, onExpand, onCenter, onClear, topNodes, onSelect, stats } = props
  const incident = selected === null
    ? []
    : edges
      .filter((edge) => edge.source === selected.id || edge.target === selected.id)
      .sort((left, right) => right.weight - left.weight)
  return (
    <aside className="bc-graph-side" aria-label="图谱详情">
      {selected === null ? (
        <div className="bc-graph-side-empty">点击节点查看详情</div>
      ) : (
        <section className="bc-graph-selected">
          <header className="bc-graph-selected-head">
            <span className="bc-graph-dot" style={{ background: typeColor(selected.type) }} />
            <span className="bc-graph-selected-label" title={selected.label}>{selected.label}</span>
            <button type="button" className="bc-graph-icon-btn" aria-label="取消选中" title="取消选中" onClick={onClear}>
              <ClearIcon size={11} />
            </button>
          </header>
          <p className="bc-graph-selected-meta">
            {typeLabel(selected.type)} · 度数 {selected.degree}
          </p>
          <dl className="bc-graph-fields">
            <div><dt>掌握</dt><dd>{masteryText(selected.mastery)}</dd></div>
            <div><dt>状态</dt><dd>{stateLabel(selected.state)}</dd></div>
            <div><dt>ID</dt><dd title={selected.id}>{selected.id}</dd></div>
          </dl>
          <div className="bc-graph-selected-actions">
            <button type="button" className="bc-graph-action" onClick={() => onExpand(selected.id)}>展开邻居</button>
            <button type="button" className="bc-graph-action" onClick={() => onCenter(selected.id)}>居中</button>
          </div>
        </section>
      )}

      {selected !== null && (
        <section className="bc-graph-side-section">
          <h3 className="bc-graph-side-title">关联边 {incident.length}</h3>
          {incident.length === 0 && <p className="bc-graph-side-empty">当前采样没有关联边</p>}
          {incident.length > 0 && (
            <ul className="bc-graph-edge-list">
              {incident.slice(0, MAX_INCIDENT_EDGES).map((edge) => {
                const outgoing = edge.source === selected.id
                const neighbourId = outgoing ? edge.target : edge.source
                const neighbour = nodesById.get(neighbourId)
                const arrow = relationDirected(edge.type) ? (outgoing ? '→' : '←') : '—'
                return (
                  <li key={`${edge.source}|${edge.target}|${edge.type ?? ''}`}>
                    <button
                      type="button"
                      className="bc-graph-edge-btn"
                      title={edgeDetail(edge)}
                      onClick={() => onSelect(neighbourId)}
                    >
                      <span className="bc-graph-edge-dir">{arrow}</span>
                      <span className="bc-graph-dot" style={{ background: relationColor(edge.type) }} />
                      <span className="bc-graph-edge-label">{neighbour?.label ?? neighbourId}</span>
                      <span className="bc-graph-edge-weight">{edge.weight.toFixed(2)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {incident.length > MAX_INCIDENT_EDGES && (
            <p className="bc-graph-pop-note">仅显示权重最高的 {MAX_INCIDENT_EDGES} 条</p>
          )}
        </section>
      )}

      <section className="bc-graph-side-section">
        <h3 className="bc-graph-side-title">高度数节点</h3>
        {topNodes.length === 0 && <p className="bc-graph-side-empty">当前筛选没有节点</p>}
        <ul className="bc-graph-node-list">
          {topNodes.map((node) => (
            <li key={node.id}>
              <button type="button" className="bc-graph-node-btn" onClick={() => onSelect(node.id)}>
                <span className="bc-graph-dot" style={{ background: typeColor(node.type) }} />
                <span className="bc-graph-node-label" title={node.label}>{node.label}</span>
                <span className="bc-graph-node-degree">{node.degree}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="bc-graph-side-section">
        <h3 className="bc-graph-side-title">当前视图</h3>
        <dl className="bc-graph-stats-list">
          <div><dt>节点</dt><dd>{stats.nodes}</dd></div>
          <div><dt>边</dt><dd>{stats.edges}</dd></div>
          <div><dt>网络</dt><dd>{stats.networks}</dd></div>
        </dl>
      </section>
    </aside>
  )
}
