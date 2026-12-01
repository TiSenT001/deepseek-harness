/** 图谱工具栏：搜索、采样密度、权重、缩放与类型/网络过滤。 */
import { Button } from '../primitives.ts'
import type { GraphNode } from './api.ts'
import { TYPE_ITEMS } from './theme.ts'

const DENSITIES = [600, 1000, 1500, 2000]

export interface GraphToolbarProps {
  density: number
  onDensity: (density: number) => void
  minWeight: number
  onMinWeight: (weight: number) => void
  zoomLabel: number
  onZoomIn: () => void
  onZoomOut: () => void
  onResetView: () => void
  searchQuery: string
  onSearchQuery: (query: string) => void
  searchResults: GraphNode[]
  searching: boolean
  onPickSearch: (node: GraphNode) => void
  networks: string[]
  selectedNetworks: Set<string>
  onToggleNetwork: (network: string) => void
  selectedTypes: Set<string>
  onToggleType: (type: string) => void
}

/**
 * 渲染图谱工具栏。
 * @param props - 搜索、采样与过滤状态
 * @returns 工具栏元素
 */
export function GraphToolbar(props: GraphToolbarProps): JSX.Element {
  const {
    density, onDensity, minWeight, onMinWeight, zoomLabel, onZoomIn, onZoomOut, onResetView,
    searchQuery, onSearchQuery, searchResults, searching, onPickSearch,
    networks, selectedNetworks, onToggleNetwork, selectedTypes, onToggleType,
  } = props

  return (
    <div className="bc-graph-toolbar">
      <div className="bc-graph-toolbar-row">
        <div className="bc-graph-search">
          <input
            className="bc-graph-search-input"
            placeholder="搜索节点（概念 / 笔记 / 代码）"
            aria-label="搜索节点"
            value={searchQuery}
            onChange={(event) => onSearchQuery(event.target.value)}
          />
          {searching && <span className="bc-graph-value">搜索中…</span>}
          {searchQuery.trim() !== '' && (
            <div className="bc-graph-search-results">
              {searchResults.length === 0 && !searching && <div className="bc-graph-search-empty">没有匹配</div>}
              {searchResults.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  className="bc-graph-search-item"
                  title={node.id}
                  onClick={() => onPickSearch(node)}
                >
                  <span>{node.label}</span>
                  <span className="bc-graph-node-degree">{node.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <label>
          密度
          <select
            className="bc-graph-select"
            value={density}
            aria-label="采样密度"
            onChange={(event) => onDensity(Number(event.target.value))}
          >
            {DENSITIES.map((value) => <option key={value} value={value}>{value} 边</option>)}
          </select>
        </label>
        <label>
          最小权重
          <input
            type="range"
            min="0.05"
            max="1"
            step="0.05"
            value={minWeight}
            aria-label="最小权重"
            onChange={(event) => onMinWeight(Number(event.target.value))}
          />
          <span className="bc-graph-value">{minWeight.toFixed(2)}</span>
        </label>
        <span className="bc-graph-value">缩放 {zoomLabel.toFixed(2)}×</span>
        <Button size="sm" variant="ghost" aria-label="放大" onClick={onZoomIn}>放大</Button>
        <Button size="sm" variant="ghost" aria-label="缩小" onClick={onZoomOut}>缩小</Button>
        <Button size="sm" variant="ghost" onClick={onResetView}>重置视图</Button>
      </div>
      <div className="bc-graph-toolbar-row bc-graph-filters">
        <span className="bc-graph-filter-label">类型</span>
        {TYPE_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            className="bc-graph-chip"
            data-active={selectedTypes.has(item.key) || undefined}
            onClick={() => onToggleType(item.key)}
          >
            {item.label}
          </button>
        ))}
        {networks.length > 0 && <span className="bc-graph-filter-label">网络</span>}
        {networks.map((network) => (
          <button
            key={network}
            type="button"
            className="bc-graph-chip"
            data-active={selectedNetworks.has(network) || undefined}
            onClick={() => onToggleNetwork(network)}
          >
            {network}
          </button>
        ))}
      </div>
    </div>
  )
}
