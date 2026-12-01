/** 神经全景图：全局采样 + 点击下钻的力导向视图。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from './primitives.ts'
import { IconButton } from './IconButton.tsx'
import { reasonOf } from './errors.ts'
import { searchGraphNodes, type GraphEdge, type GraphNode } from './graph/api.ts'
import { alignCanvas } from './graph/canvas.ts'
import {
  cameraUsable, fitCamera, panBy, type Camera, type Viewport, zoomAt,
} from './graph/camera.ts'
import { drawGraph, hitTest, readGraphPalette } from './graph/render.ts'
import { ForceLayout } from './graph/simulation.ts'
import { PanelIcon } from './graph/icons.tsx'
import { typeBucket } from './graph/theme.ts'
import { GraphSidebar } from './graph/GraphSidebar.tsx'
import { GraphToolbar } from './graph/GraphToolbar.tsx'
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
  const [zoomLabel, setZoomLabel] = useState(1)
  const [palette] = useState(readGraphPalette)
  const [sideOpen, setSideOpen] = useState(true)

  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const cameraRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 })
  const viewRef = useRef<Viewport>({ width: 800, height: 520 })
  const layoutRef = useRef<ForceLayout | null>(null)
  const hoveredRef = useRef<string | null>(null)
  const selectedRef = useRef<string | null>(null)
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const previousRef = useRef(new Map<string, { x: number; y: number }>())
  const userCameraRef = useRef(false)

  // 重新采样时清空过滤与选中
  useEffect(() => {
    if (reloadToken === 0) return
    // 过滤本来就是空时保持引用不变，避免多触发一次布局重建（会吞掉冷却后的 fit）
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
      if (!userCameraRef.current && layoutRef.current !== null) {
        cameraRef.current = fitCamera(layoutRef.current.nodes, viewRef.current)
        setZoomLabel(cameraRef.current.zoom)
      }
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
    if (first || !userCameraRef.current) updateCamera(fitCamera(layout.nodes, viewRef.current))
    const tickPerFrame = visible.nodes.length > 500 ? 1 : 2
    let ticks = 0
    let frame = 0
    const step = (): void => {
      for (let i = 0; i < tickPerFrame; i += 1) {
        layout.tick()
        ticks += 1
      }
      // 冷却期间跟随布局自动取景；用户一旦手动缩放/平移就停止自动 fit
      if (!userCameraRef.current && (ticks % 15 === 0 || !layout.isCooling())) {
        updateCamera(fitCamera(layout.nodes, viewRef.current))
      }
      previousRef.current = layout.positions()
      draw()
      if (layout.isCooling()) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [visible, draw, updateCamera])

  // 悬停/选中变化重绘（布局冷却后 rAF 已停）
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

  // 滚轮缩放（需要非 passive 才能 preventDefault）
  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      const rect = canvas.getBoundingClientRect()
      const factor = Math.pow(1.0015, -event.deltaY)
      userCameraRef.current = true
      updateCamera(zoomAt(cameraRef.current, event.clientX - rect.left, event.clientY - rect.top, factor, viewRef.current))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [updateCamera])

  const centerOn = useCallback((node: { x: number; y: number }): void => {
    userCameraRef.current = true
    updateCamera({ x: node.x, y: node.y, zoom: Math.max(0.6, cameraRef.current.zoom) })
  }, [updateCamera])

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
    userCameraRef.current = false
    updateCamera(fitCamera(layout.nodes, viewRef.current))
  }

  const zoomBy = (factor: number): void => {
    userCameraRef.current = true
    updateCamera(zoomAt(cameraRef.current, viewRef.current.width / 2, viewRef.current.height / 2, factor, viewRef.current))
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
                  userCameraRef.current = true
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
            <div className="bc-graph-hint">滚轮缩放 · 拖拽平移 · 点击节点展开</div>
          </div>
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
