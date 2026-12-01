/** 神经全景图：全局采样 + 点击下钻的力导向视图。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './primitives.ts'
import { IconButton } from './IconButton.tsx'
import { reasonOf } from './errors.ts'
import { searchGraphNodes, type GraphEdge, type GraphNode } from './graph/api.ts'
import { alignCanvas } from './graph/canvas.ts'
import { hitTest } from './graph/render.ts'
import { drawGraph, readGraphPalette } from './graph/render.ts'
import { ForceLayout } from './graph/simulation.ts'
import { typeBucket } from './graph/theme.ts'
import { GraphCanvas } from './graph/GraphCanvas.tsx'
import { GraphSidebar } from './graph/GraphSidebar.tsx'
import { GraphToolbar } from './graph/GraphToolbar.tsx'
import { PanelIcon } from './graph/icons.tsx'
import { useGraphCamera } from './graph/useGraphCamera.ts'
import { useGraphSample } from './graph/useGraphSample.ts'

export interface GraphViewProps {
  /** 返回主面板。 */
  onBack: () => void
}

/**
 * 渲染神经全景视图。
 * @param props - 返回回调
 * @returns 图谱视图元素
 */
export function GraphView({ onBack }: GraphViewProps): JSX.Element {
  const [density, setDensity] = useState(1500)
  const [minWeight, setMinWeight] = useState(0.2)
  const { sample, loading, error, expanding, reloadToken, expand, setError, reload } = useGraphSample(density, minWeight)

  const [networks, setNetworks] = useState<Set<string>>(new Set())
  const [types, setTypes] = useState<Set<string>>(new Set())
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pendingFocus, setPendingFocus] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<GraphNode[]>([])
  const [searching, setSearching] = useState(false)
  const [sideOpen, setSideOpen] = useState(true)
  const [palette] = useState(readGraphPalette)

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const layoutRef = useRef<ForceLayout | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const selectedRef = useRef<string | null>(null)
  const previousRef = useRef(new Map<string, { x: number; y: number }>())

  const drawRef = useRef<() => void>(() => {})
  const redraw = useCallback((): void => { drawRef.current() }, [])
  const camera = useGraphCamera(redraw)
  const { cameraRef, viewRef, userRef, zoomLabel, update, fit, reset, zoomBy, pan, zoomAtPoint } = camera

  // 重新采样时清空过滤与选中
  useEffect(() => {
    if (reloadToken === 0) return
    setNetworks((current) => current.size === 0 ? current : new Set())
    setTypes((current) => current.size === 0 ? current : new Set())
    setSelectedId(null)
    setHoveredId(null)
    setSearchQuery('')
    setSearchResults([])
    previousRef.current = new Map()
  }, [reloadToken])

  const visible = useMemo(() => {
    if (sample === null) return { nodes: [] as GraphNode[], edges: [] as GraphEdge[] }
    const typeFilter = types.size > 0 ? types : null
    const nodes = sample.nodes.filter((node) => typeFilter === null || typeFilter.has(typeBucket(node.type)))
    const allowed = new Set(nodes.map((node) => node.id))
    const networkFilter = networks.size > 0 ? networks : null
    const edges = sample.edges.filter((edge) => {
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
  }, [cameraRef, viewRef, palette])

  useEffect(() => { drawRef.current = draw }, [draw])

  // 尺寸同步（DPR 缩放）；未手动操作时保持取景
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (wrap === null || canvas === null) return
    const resize = (): void => {
      const rect = wrap.getBoundingClientRect()
      alignCanvas(canvas, rect.width, rect.height, viewRef)
      if (!userRef.current && layoutRef.current !== null) fit(layoutRef.current.nodes)
      draw()
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [draw, loading, userRef, viewRef, fit])

  // 布局：首次取景，冷却期跟随，用户手动操作后保持相机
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
    if (first || !userRef.current) fit(layout.nodes)
    const tickPerFrame = visible.nodes.length > 500 ? 1 : 2
    let ticks = 0
    let frame = 0
    const step = (): void => {
      for (let i = 0; i < tickPerFrame; i += 1) {
        layout.tick()
        ticks += 1
      }
      if (!userRef.current && (ticks % 15 === 0 || !layout.isCooling())) fit(layout.nodes)
      previousRef.current = layout.positions()
      draw()
      if (layout.isCooling()) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [visible, draw, fit, userRef, viewRef])

  // 悬停/选中变化重绘
  useEffect(() => {
    hoveredRef.current = hoveredId
    draw()
  }, [hoveredId, draw])

  useEffect(() => {
    selectedRef.current = selectedId
    draw()
  }, [selectedId, draw])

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
  }, [searchQuery, setError])

  const centerOn = useCallback((node: { x: number; y: number }): void => {
    update({ x: node.x, y: node.y, zoom: Math.max(0.6, cameraRef.current.zoom) }, true)
  }, [cameraRef, update])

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

  // 展开后等布局跑几拍再定位，避免落在旧坐标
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
  }, [pendingFocus, centerOn])

  const resetView = (): void => {
    const layout = layoutRef.current
    if (layout === null) return
    reset(layout.nodes)
  }

  const hitTestAt = useCallback((x: number, y: number): string | null => {
    const hit = hitTest(layoutRef.current ?? new ForceLayout([], []), cameraRef.current, viewRef.current, x, y)
    return hit?.id ?? null
  }, [cameraRef, viewRef])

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
        <div className="bc-graph-head-actions">
          <IconButton
            label={sideOpen ? '收起详情' : '展开详情'}
            icon={PanelIcon}
            active={sideOpen}
            onClick={() => setSideOpen((value) => !value)}
          />
          <Button size="sm" variant="ghost" onClick={onBack}>返回面板</Button>
        </div>
      </div>

      <GraphToolbar
        density={density}
        onDensity={setDensity}
        minWeight={minWeight}
        onMinWeight={setMinWeight}
        zoomLabel={zoomLabel}
        onZoomIn={() => zoomBy(1.25)}
        onZoomOut={() => zoomBy(0.8)}
        onResetView={resetView}
        searchQuery={searchQuery}
        onSearchQuery={setSearchQuery}
        searchResults={searchResults}
        searching={searching}
        onPickSearch={(node) => {
          setSearchQuery('')
          setSearchResults([])
          focusNode(node.id)
        }}
        networks={networkList}
        selectedNetworks={networks}
        onToggleNetwork={(network) => setNetworks((current) => toggleSet(current, network))}
        selectedTypes={types}
        onToggleType={(type) => setTypes((current) => toggleSet(current, type))}
      />

      {error !== null && (
        <div className="bc-backup-error">
          {error}
          <Button size="sm" variant="ghost" onClick={reload}>重试</Button>
        </div>
      )}

      {loading ? (
        <div className="bc-graph-empty">正在采样…</div>
      ) : visible.nodes.length === 0 ? (
        <div className="bc-graph-empty">没有可展示的节点：调低最小权重或清空过滤。</div>
      ) : (
        <div className="bc-graph-body">
          <GraphCanvas
            canvasRef={canvasRef}
            wrapRef={wrapRef}
            nodes={visible.nodes.length}
            edges={visible.edges.length}
            zoomLabel={zoomLabel}
            selectedId={selectedId}
            hoveredId={hoveredId}
            hoverPoint={hoverPoint}
            expanding={expanding}
            hint="滚轮缩放 · 拖拽平移 · 点击节点展开"
            hitTestAt={hitTestAt}
            onPan={(dx, dy) => pan(dx, dy)}
            onHover={(id, point) => { setHoveredId(id); setHoverPoint(point) }}
            onPick={(id) => { setSelectedId(id); void expand(id) }}
            onWheel={(point, factor) => zoomAtPoint(point.x, point.y, factor)}
          />
          {sideOpen && (
          <GraphSidebar
            selectedNode={selectedNode}
            onExpandSelected={() => {
              if (selectedNode !== null) void expand(selectedNode.id)
            }}
            onCenterSelected={() => {
              const node = layoutRef.current?.nodes.find((candidate) => candidate.id === selectedId)
              if (node !== undefined) centerOn(node)
            }}
            sortedNodes={sortedNodes}
            onSelectNode={(node) => {
              setSelectedId(node.id)
              void expand(node.id)
            }}
            palette={palette}
          />
          )}
        </div>
      )}
    </div>
  )
}
