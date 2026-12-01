/** 图谱侧栏：选中节点详情、高度数节点与图例。 */
import { Button } from '../primitives.ts'
import type { GraphNode } from './api.ts'
import { nodeColor, type GraphPalette } from './render.ts'
import { TYPE_ITEMS, typeBucket, typeLabel } from './theme.ts'

export interface GraphSidebarProps {
  selectedNode: GraphNode | null
  onExpandSelected: () => void
  onCenterSelected: () => void
  sortedNodes: GraphNode[]
  onSelectNode: (node: GraphNode) => void
  palette: GraphPalette
}

/**
 * 渲染图谱侧栏。
 * @param props - 选中节点与高度数列表
 * @returns 侧栏元素
 */
export function GraphSidebar(props: GraphSidebarProps): JSX.Element {
  const { selectedNode, onExpandSelected, onCenterSelected, sortedNodes, onSelectNode, palette } = props
  return (
    <aside className="bc-graph-side">
      {selectedNode !== null && (
        <div className="bc-graph-selected">
          <div className="bc-graph-selected-title">已选中</div>
          <div className="bc-graph-selected-id" title={selectedNode.id}>{selectedNode.id}</div>
          <div className="bc-graph-selected-meta">
            类型 {typeLabel(selectedNode.type)} · 度数 {selectedNode.degree}
          </div>
          <div className="bc-graph-selected-actions">
            <Button size="sm" variant="ghost" onClick={onExpandSelected}>展开邻居</Button>
            <Button size="sm" variant="ghost" onClick={onCenterSelected}>居中</Button>
          </div>
        </div>
      )}
      <h3>高度数节点</h3>
      <div className="bc-graph-node-list">
        {sortedNodes.map((node) => (
          <button
            key={node.id}
            type="button"
            className="bc-graph-node-btn"
            title={node.id}
            onClick={() => onSelectNode(node)}
          >
            <span className="bc-graph-node-label">{node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}</span>
            <span className="bc-graph-node-degree">{node.degree}</span>
          </button>
        ))}
      </div>
      <div className="bc-graph-legend">
        {TYPE_ITEMS.map((item) => (
          <span className="bc-graph-legend-item" key={item.key}>
            <span className="bc-graph-dot" style={{ background: nodeColor(typeBucket(item.key), palette) }} />
            {item.label}
          </span>
        ))}
      </div>
      <p className="bc-index-note">点击圆点或左侧节点展开邻居；滚轮缩放，拖拽平移。</p>
    </aside>
  )
}
