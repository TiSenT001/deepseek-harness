/** 神经全景图：全局采样 + 点击下钻的力导向视图。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './primitives.ts'
import { reasonOf } from './errors.ts'
import {
  loadGraphNeighbors, loadGraphSample, searchGraphNodes,
  type GraphEdge, type GraphNeighbors, type GraphNode, type GraphSample,
} from './graph/api.ts'
import {
  cameraUsable, fitCamera, panBy, type Camera, type Viewport, zoomAt,
} from './graph/camera.ts'
import { drawGraph, hitTest, nodeColor, readGraphPalette } from './graph/render.ts'
import { ForceLayout } from './graph/simulation.ts'

export interface GraphViewProps {
  /** 返回主面板。 */
  onBack: () => void
}

const DENSITIES = [600, 1000, 1500, 2000]
const TYPE_ITEMS: { key: string; label: string }[] = [
  { key: 'concept', label: '概念' },
  { key: 'note', label: '笔记' },
  { key: 'code', label: '代码' },
  { key: 'other', label: '其他' },
]

/** 合并展开结果：节点按 id 去重，边按无向对去重。 */
function mergeGraph(current: GraphSample, neighbors: GraphNeighbors): GraphSample {
  const seenNode = new Set(current.nodes.map((node) => node.id))
  const nodes = [...current.nodes]
  for (const node of neighbors.nodes) {
    if (!seenNode.has(node.id)) {
      seenNode.add(node.id)
      nodes.push(node)
    }
  }
  const seenEdge = new Set(current.edges.map((edge) => {
    const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source]
    return `${a}|${b}`
  }))
  const edges = [...current.edges]
  for (const edge of neighbors.edges) {
    const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source]
    const key = `${a}|${b}`
    if (!seenEdge.has(key)) {
      seenEdge.add(key)
      edges.push(edge)
    }
  }
  const degree = new Map<string, number>()
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
  }
  const degreeNodes = nodes.map((node) => ({
    ...node,
    degree: degree.get(node.id) ?? node.degree ?? 1,
  }))
  return {
    ...current,
    nodes: degreeNodes,
    edges,
    node_count: degreeNodes.length,
    edge_count: edges.length,
  }
}

/**
 * 渲染神经全景视图。
 * @param props - 返回回调
 * @returns 图谱视图元素
 */
export function GraphView({ onBack }: GraphViewProps): JSX.Element {
  const [sample, setSample] = useState<GraphSample | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [density, setDensity] = useState(1500)
  const [minWeight, setMinWeight] = useState(0.2)
  const [networks, setNetworks] = useState<Set<string>>(new Set())
  const [types, setTypes] = useState<Set<string>>(new Set())
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GraphNode[]>([])
  const [searching, setSearching] = useState(false)
  const [zoomLabel, setZoomLabel] = useState(1)
  const [expanding, setExpanding] = useState<string | null>(null)
  const [palette] = useState(readGraphPalette)

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 })
  const viewRef = useRef<Viewport>({ width: 800, height: 520 })
  const layoutRef = useRef<ForceLayout | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const selectedRef = useRef<string | null>(null)
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const previousRef = useRef(new Map<string, { x: number; y: number }>())

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const data = await loadGraphSample(density, 800, minWeight)
        if (cancelled) return
        setSample(data)
        previousRef.current = new Map()
        setNetworks(new Set())
        setTypes(new Set())
        setHoveredId(null)
        setLoading(false)
      } catch (e) {
        if (cancelled) return
        setError(reasonOf(e))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [density, minWeight])

  const visible = useMemo(() => {
    const source = sample
    if (source === null) return { nodes: [] as GraphNode[], edges: [] as GraphEdge[] }
    const typeFilter = types.size > 0 ? types : null
    const nodes = source.nodes.filter((node) => {
      if (typeFilter === null) return true
      return typeFilter.has(node.type) || (node.type !== 'concept' && node.type !== 'note' && node.type !== 'code' && typeFilter.has('other'))
    })
    const allowed = new Set(nodes.map((node) => node.id))
    const networkFilter = networks.size > 0 ? networks : null
    const edges = source.edges.filter((edge) => {
      if (!allowed.has(edge.source) || !allowed.has(edge.target)) return false
      if (networkFilter !== null && !networkFilter.has(edge.network ?? '')) return false
      return true
    })
    return { nodes, edges }
  }, [sample, networks, types])

  const draw = useCallback((): void => {
    const canvas = canvasRef.current
    const layout = layoutRef.current
    if (canvas === null || layout === null) return
    drawGraph(canvas, layout, {
      camera: cameraRef.current,
      view: viewRef.current,
      hoveredId: hoveredRef.current,
      selectedId: selectedRef.current,
      palette,
      dpr: window.devicePixelRatio || 1,
    })
  }, [palette])

  const updateCamera = useCallback((next: Camera): void => {
    if (!cameraUsable(next)) return
    cameraRef.current = next
    setZoomLabel(next.zoom)
    draw()
  }, [draw])

  // 尺寸同步（DPR 缩放）
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (wrap === null || canvas === null) return
    const resize = (): void => {
      const rect = wrap.getBoundingClientRect()
      alignCanvas(canvas, rect.width, rect.height, viewRef)
      draw()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [draw, loading])

  // 布局：首次 fit，展开/过滤时保留相机与已有坐标
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null || visible.nodes.length === 0) {
      layoutRef.current = null
      return
    }
    const wrap = wrapRef.current
    if (wrap !== null) {
      const rect = wrap.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) alignCanvas(canvas, rect.width, rect.height, viewRef)
    }
    const first = layoutRef.current === null
    const layout = new ForceLayout(visible.nodes, visible.edges, previousRef.current)
    layoutRef.current = layout
    if (first) {
      updateCamera(fitCamera(layout.nodes, viewRef.current))
    }
    let fitted = !first
    let frame = 0
    const step = (): void => {
      layout.tick()
      layout.tick()
      if (!fitted && !layout.isCooling()) {
        fitted = true
        updateCamera(fitCamera(layout.nodes, viewRef.current))
      }
      previousRef.current = layout.positions()
      draw()
      if (layout.isCooling()) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [visible, draw, updateCamera])

  // 搜索防抖
  useEffect(() => {
    const query = searchQuery.trim()
    if (query === '') {
      setSearchResults([])
      setSearching(false)
      return
    }
    setSearching(true)
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          setSearchResults(await searchGraphNodes(query))
        } catch (e) {
          setError(reasonOf(e))
        } finally {
          setSearching(false)
        }
      })()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchQuery])

  // 悬停变化重绘（布局冷却后 rAF 已停）
  useEffect(() => {
    hoveredRef.current = hoveredId
    draw()
  }, [hoveredId, draw])

  useEffect(() => {
    selectedRef.current = selectedId
    draw()
  }, [selectedId, draw])

  // 滚轮缩放（需要非 passive 才能 preventDefault）
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const factor = Math.pow(1.0015, -event.deltaY)
      updateCamera(zoomAt(cameraRef.current, event.clientX - rect.left, event.clientY - rect.top, factor, viewRef.current))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [updateCamera])

  const expand = async (id: string): Promise<void> => {
    if (expanding !== null) return
    setExpanding(id)
    try {
      const neighbors = await loadGraphNeighbors(id, 1, 40)
      setSample((current) => current === null ? current : mergeGraph(current, neighbors))
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setExpanding(null)
    }
  }

  const centerOn = (node: { x: number; y: number }): void => {
    updateCamera({ x: node.x, y: node.y, zoom: Math.max(0.6, cameraRef.current.zoom) })
  }

  const focusNode = (id: string): void => {
    setSelectedId(id)
    const node = layoutRef.current?.nodes.find((candidate) => candidate.id === id)
    if (node !== undefined) {
      centerOn(node)
      return
    }
    setPendingFocus(id)
    void expand(id)
  }

  useEffect(() => {
    if (pendingFocus === null) return
    let attempts = 0
    let timer = 0
    const locate = (): void => {
      const node = layoutRef.current?.nodes.find((candidate) => candidate.id === pendingFocus)
      if (node !== undefined && attempts >= 3) {
        setPendingFocus(null)
        centerOn(node)
        return
      }
      attempts += 1
      if (attempts < 12) {
        timer = window.setTimeout(locate, 150)
      } else {
        setPendingFocus(null)
      }
    }
    locate()
    return () => window.clearTimeout(timer)
  }, [pendingFocus, updateCamera])

  const resetView = (): void => {
    const layout = layoutRef.current
    if (layout === null) return
    updateCamera(fitCamera(layout.nodes, viewRef.current))
  }

  const toggleSet = (set: Set<string>, value: string): Set<string> => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    return next
  }

  const sortedNodes = useMemo(
    () => [...(sample?.nodes ?? [])].sort((a, b) => b.degree - a.degree).slice(0, 12),
    [sample],
  )
  const selectedNode = sample?.nodes.find((node) => node.id === selectedId) ?? null
  const networkList = sample?.sample.networks ?? []
  const totals = sample?.totals
  const stats = totals === undefined
    ? '采样中…'
    : `${totals.edges.toLocaleString()} 边 / ${totals.nodes.toLocaleString()} 节点 · 当前采样 ${visible.edges.length} 边 / ${visible.nodes.length} 节点`

  return (
    <div className="bc-graph">
      <div className="bc-graph-head">
        <div>
          <h2>神经全景</h2>
          <p className="bc-graph-stats">{stats}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={onBack}>返回面板</Button>
      </div>

      <div className="bc-graph-toolbar">
        <label>
          密度
          <select
            className="bc-graph-select"
            value={density}
            aria-label="采样密度"
            onChange={(event) => setDensity(Number(event.target.value))}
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
            onChange={(event) => setMinWeight(Number(event.target.value))}
          />
          <span className="bc-graph-value">{minWeight.toFixed(2)}</span>
        </label>
        <span className="bc-graph-value">缩放 {zoomLabel.toFixed(2)}×</span>
        <Button size="sm" variant="ghost" aria-label="放大" onClick={() => {
          updateCamera(zoomAt(cameraRef.current, viewRef.current.width / 2, viewRef.current.height / 2, 1.25, viewRef.current))
        }}>放大</Button>
        <Button size="sm" variant="ghost" aria-label="缩小" onClick={() => {
          updateCamera(zoomAt(cameraRef.current, viewRef.current.width / 2, viewRef.current.height / 2, 0.8, viewRef.current))
        }}>缩小</Button>
        <Button size="sm" variant="ghost" onClick={resetView}>重置视图</Button>
        <div className="bc-graph-search">
          <input
            className="bc-graph-search-input"
            placeholder="搜索节点（概念 / 笔记 / 代码）"
            aria-label="搜索节点"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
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
                  onClick={() => {
                    setSearchQuery('')
                    setSearchResults([])
                    focusNode(node.id)
                  }}
                >
                  <span>{node.label}</span>
                  <span className="bc-graph-node-degree">{node.type}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bc-graph-filters">
        <span className="bc-graph-filter-label">类型</span>
        {TYPE_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            className="bc-graph-chip"
            data-active={types.has(item.key) || undefined}
            onClick={() => setTypes((current) => toggleSet(current, item.key))}
          >
            {item.label}
          </button>
        ))}
        {networkList.length > 0 && <span className="bc-graph-filter-label">网络</span>}
        {networkList.map((network) => (
          <button
            key={network}
            type="button"
            className="bc-graph-chip"
            data-active={networks.has(network) || undefined}
            onClick={() => setNetworks((current) => toggleSet(current, network))}
          >
            {network}
          </button>
        ))}
      </div>

      {error !== null && <div className="bc-backup-error">{error}</div>}

      {loading ? (
        <div className="bc-graph-empty">正在采样…</div>
      ) : visible.nodes.length === 0 ? (
        <div className="bc-graph-empty">没有可展示的节点：调低最小权重或清空过滤。</div>
      ) : (
        <div className="bc-graph-body">
          <div className="bc-graph-canvas-wrap" ref={wrapRef}>
            <canvas
              ref={canvasRef}
              className="bc-graph-canvas"
              data-nodes={visible.nodes.length}
              data-edges={visible.edges.length}
              data-zoom={zoomLabel.toFixed(2)}
              data-selected={selectedId ?? ''}
              onPointerDown={(event) => {
                (event.currentTarget as HTMLCanvasElement).setPointerCapture(event.pointerId)
                dragRef.current = { x: event.clientX, y: event.clientY, moved: false }
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current
                const canvas = event.currentTarget as HTMLCanvasElement
                if (drag !== null) {
                  const dx = event.clientX - drag.x
                  const dy = event.clientY - drag.y
                  if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
                  drag.x = event.clientX
                  drag.y = event.clientY
                  updateCamera(panBy(cameraRef.current, dx, dy))
                  return
                }
                const rect = canvas.getBoundingClientRect()
                const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
                const hit = hitTest(layoutRef.current ?? new ForceLayout([], []), cameraRef.current, viewRef.current, point.x, point.y)
                setHoveredId(hit?.id ?? null)
                setHoverPoint(hit !== null ? point : null)
              }}
              onPointerUp={(event) => {
                const drag = dragRef.current
                dragRef.current = null
                if (drag === null || drag.moved) return
                const canvas = event.currentTarget as HTMLCanvasElement
                const rect = canvas.getBoundingClientRect()
                const hit = hitTest(layoutRef.current ?? new ForceLayout([], []), cameraRef.current, viewRef.current, event.clientX - rect.left, event.clientY - rect.top)
                if (hit !== null) {
                  setSelectedId(hit.id)
                  void expand(hit.id)
                }
              }}
              onPointerLeave={() => {
                setHoveredId(null)
                setHoverPoint(null)
              }}
            />
            {expanding !== null && <div className="bc-graph-expanding">正在展开 {expanding}…</div>}
            {hoveredId !== null && hoverPoint !== null && (
              <div className="bc-graph-tooltip" style={{ left: hoverPoint.x + 12, top: hoverPoint.y + 12 }}>
                {hoveredId}
              </div>
            )}
          </div>
          <aside className="bc-graph-side">
            {selectedNode !== null && (
              <div className="bc-graph-selected">
                <div className="bc-graph-selected-title">已选中</div>
                <div className="bc-graph-selected-id" title={selectedNode.id}>{selectedNode.id}</div>
                <div className="bc-graph-selected-meta">
                  类型 {TYPE_ITEMS.find((item) => item.key === selectedNode.type)?.label ?? selectedNode.type} · 度数 {selectedNode.degree}
                </div>
                <div className="bc-graph-selected-actions">
                  <Button size="sm" variant="ghost" onClick={() => void expand(selectedNode.id)}>展开邻居</Button>
                  <Button size="sm" variant="ghost" onClick={() => {
                    const node = layoutRef.current?.nodes.find((candidate) => candidate.id === selectedNode.id)
                    if (node !== undefined) centerOn(node)
                  }}>居中</Button>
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
                  onClick={() => {
                    setSelectedId(node.id)
                    void expand(node.id)
                  }}
                >
                  <span className="bc-graph-node-label">{node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label}</span>
                  <span className="bc-graph-node-degree">{node.degree}</span>
                </button>
              ))}
            </div>
            <div className="bc-graph-legend">
              {['concept', 'note', 'code', 'other'].map((type) => (
                <span className="bc-graph-legend-item" key={type}>
                  <span className="bc-graph-dot" style={{ background: nodeColor(type === 'other' ? 'x' : type, palette) }} />
                  {TYPE_ITEMS.find((item) => item.key === type)?.label ?? type}
                </span>
              ))}
            </div>
            <p className="bc-index-note">点击圆点或左侧节点展开邻居；滚轮缩放，拖拽平移。</p>
          </aside>
        </div>
      )}
    </div>
  )
}

/** 把 canvas 按 CSS 尺寸 × DPR 对齐。 */
function alignCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  viewRef: { current: Viewport },
): void {
  const dpr = window.devicePixelRatio || 1
  viewRef.current = { width, height }
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
}
