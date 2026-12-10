/**
 * 神经全景视图：全局采样 + 点击展开，只读浏览大脑图谱。
 * 布局、相机、渲染、输入各自独立，本文件只做数据组合与交互编排。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from './IconButton.tsx'
import type { GraphEdge, GraphNode } from './graph/api.ts'
import { searchGraphNodes } from './graph/api.ts'
import { GraphCanvas } from './graph/GraphCanvas.tsx'
import { GraphSidebar } from './graph/GraphSidebar.tsx'
import { GraphToolbar } from './graph/GraphToolbar.tsx'
import { BackIcon, PanelIcon } from './graph/icons.tsx'
import { DEFAULT_FORCES } from './graph/layout/forces.ts'
import { useGraphLayout } from './graph/layout/useLayout.ts'
import { GRAPH_DISPLAY, loadGraphSettings, saveGraphSettings, type GraphSettings } from './graph/settings.ts'
import { relationKey } from './graph/theme.ts'
import { useOrbitCamera } from './graph/useOrbitCamera.ts'
import { useGraphData } from './graph/useGraphData.ts'
import { usePalette } from './graph/usePalette.ts'

/** 搜索去抖窗口。 */
const SEARCH_DEBOUNCE_MS = 250
/** 高度数节点列表长度。 */
const TOP_NODES = 12

export interface GraphViewProps {
  /** 回到服务面板。 */
  onBack: () => void
}

/** 无边网络在筛选里的显示名。 */
function networkOf(edge: GraphEdge): string {
  return edge.network === null || edge.network === undefined || edge.network === '' ? '未分组' : edge.network
}

/** 空采样时复用的稳定数组，避免每次渲染都重建布局输入。 */
const EMPTY_NODES: readonly GraphNode[] = []
const EMPTY_EDGES: readonly GraphEdge[] = []

/**
 * 渲染神经全景。
 * @param props - 返回回调
 * @returns 图谱视图
 */
export function GraphView({ onBack }: GraphViewProps): JSX.Element {
  const [settings, setSettings] = useState<GraphSettings>(loadGraphSettings)
  const data = useGraphData(settings.density, settings.minWeight)
  const palette = usePalette()

  const [types, setTypes] = useState<readonly string[]>([])
  const [relations, setRelations] = useState<readonly string[]>([])
  const [networks, setNetworks] = useState<readonly string[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sideOpen, setSideOpen] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GraphNode[]>([])
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)

  const visible = useMemo((): { nodes: GraphNode[]; edges: GraphEdge[] } => {
    const sample = data.sample
    if (sample === null) return { nodes: [], edges: [] }
    const nodes = types.length === 0
      ? sample.nodes
      : sample.nodes.filter((node) => types.includes(node.type))
    const allowed = new Set(nodes.map((node) => node.id))
    const edges = sample.edges.filter((edge) =>
      allowed.has(edge.source)
      && allowed.has(edge.target)
      && (networks.length === 0 || networks.includes(networkOf(edge)))
      && (relations.length === 0 || relations.includes(relationKey(edge.type)))
      && edge.weight >= settings.minWeight)
    return { nodes, edges }
  }, [data.sample, types, relations, networks, settings.minWeight])

  const layout = useGraphLayout({
    nodes: data.sample?.nodes ?? EMPTY_NODES,
    edges: data.sample?.edges ?? EMPTY_EDGES,
    forces: settings.forces,
  })
  // 布局跑全部采样节点：类型/网络筛选只影响绘制，不会把整张图重排。
  const visibleIds = useMemo(
    () => new Set(visible.nodes.map((node) => node.id)),
    [visible.nodes],
  )
  const visiblePoints = useCallback(
    () => layout.positionsRef.current.filter((node) => visibleIds.has(node.id)),
    [layout.positionsRef, visibleIds],
  )
  const camera = useOrbitCamera(visiblePoints, layout.isCooling, layout.positionOf)
  const wakeRef = useRef<() => void>(() => {})
  const { fit, focusOn, panBy, zoomBy } = camera
  const { positionOf, signature } = layout

  const selected = useMemo(
    () => data.sample?.nodes.find((node) => node.id === selectedId) ?? null,
    [data.sample, selectedId],
  )

  const topNodes = useMemo(
    () => [...visible.nodes].sort((left, right) => right.degree - left.degree).slice(0, TOP_NODES),
    [visible.nodes],
  )

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const node of data.sample?.nodes ?? []) counts[node.type] = (counts[node.type] ?? 0) + 1
    return counts
  }, [data.sample])

  const relationCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const edge of data.sample?.edges ?? []) {
      const key = relationKey(edge.type)
      counts[key] = (counts[key] ?? 0) + 1
    }
    return counts
  }, [data.sample])

  const nodesById = useMemo(() => {
    const index = new Map<string, GraphNode>()
    for (const node of data.sample?.nodes ?? []) index.set(node.id, node)
    return index
  }, [data.sample])

  const networkCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const edge of data.sample?.edges ?? []) {
      const name = networkOf(edge)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return [...counts.entries()]
      .sort((left, right) => right[1] - left[1])
      .map(([name, count]) => ({ name, count }))
  }, [data.sample])

  const networkTotal = networkCounts.length
  const updateSettings = useCallback((patch: Partial<GraphSettings>): void => {
    setSettings(saveGraphSettings(patch))
  }, [])

  // 新的全局采样完成后重新取景；展开邻居时保持当前视野。
  useEffect(() => {
    fit()
    wakeRef.current()
  }, [data.loadToken, fit])

  const expandedRef = useRef(new Set<string>())
  useEffect(() => {
    expandedRef.current = new Set()
  }, [data.loadToken])

  const activate = useCallback((id: string): void => {
    setSelectedId(id)
    if (expandedRef.current.has(id)) return
    expandedRef.current.add(id)
    void data.expand(id, settings.minWeight)
  }, [data, settings.minWeight])

  const centerOn = useCallback((id: string): void => {
    focusOn(id)
    wakeRef.current()
  }, [focusOn])

  /** 搜索命中可能不在当前采样里：先展开，再滑过去。 */
  const pendingFocus = useRef<string | null>(null)
  const focusNode = useCallback((id: string): void => {
    setSelectedId(id)
    if (positionOf(id) !== undefined) {
      focusOn(id, 0.6)
      wakeRef.current()
      return
    }
    pendingFocus.current = id
    void data.expand(id, settings.minWeight)
  }, [data, focusOn, positionOf, settings.minWeight])

  useEffect(() => {
    const id = pendingFocus.current
    if (id === null) return
    if (positionOf(id) === undefined) return
    pendingFocus.current = null
    focusOn(id, 0.6)
    wakeRef.current()
  }, [signature, positionOf, focusOn])

  useEffect(() => {
    const text = query.trim()
    if (text.length === 0) {
      setResults([])
      setSearching(false)
      setSearchFailed(false)
      return undefined
    }
    let cancelled = false
    setSearching(true)
    setSearchFailed(false)
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const nodes = await searchGraphNodes(text, 12)
          if (!cancelled) setResults(nodes)
        } catch {
          if (!cancelled) {
            setResults([])
            setSearchFailed(true)
          }
        } finally {
          if (!cancelled) setSearching(false)
        }
      })()
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target !== null
        && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        zoomBy(1.2)
        wakeRef.current()
      } else if (event.key === '-') {
        event.preventDefault()
        zoomBy(1 / 1.2)
        wakeRef.current()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        panBy(-60, 0)
        wakeRef.current()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        panBy(60, 0)
        wakeRef.current()
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        panBy(0, -60)
        wakeRef.current()
      } else if (event.key === 'ArrowDown') {
        event.preventDefault()
        panBy(0, 60)
        wakeRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [panBy, zoomBy])

  const totals = data.sample?.totals
  const statsText = totals === undefined
    ? (data.loading ? '正在采样…' : '尚无数据')
    : `${visible.edges.length} 边 / ${visible.nodes.length} 节点 · 全库 ${totals.edges} 边${data.loading ? ' · 采样中…' : ''}`

  const empty = data.sample !== null && visible.nodes.length === 0
  const expandingLabel = data.expanding === null
    ? null
    : (data.sample?.nodes.find((node) => node.id === data.expanding)?.label ?? data.expanding)

  return (
    <div className="bc-graph">
      <div className="bc-graph-head">
        <IconButton label="返回面板" icon={BackIcon} onClick={onBack} />
        <h2 className="bc-graph-title">神经全景</h2>
        <span className="bc-graph-stats">{statsText}</span>
        <span className="bc-graph-side-toggle">
          <IconButton
            label={sideOpen ? '收起详情' : '展开详情'}
            icon={PanelIcon}
            active={sideOpen}
            onClick={() => setSideOpen((open) => !open)}
          />
        </span>
      </div>

      <GraphToolbar
        zoom={camera.zoom}
        query={query}
        results={results}
        searching={searching}
        failed={searchFailed}
        onQuery={setQuery}
        onPick={(id) => {
          setQuery('')
          focusNode(id)
        }}
        filters={{
          typeCounts,
          relationCounts,
          networkCounts,
          selectedTypes: new Set(types),
          selectedRelations: new Set(relations),
          selectedNetworks: new Set(networks),
          onToggleType: (key) => {
            setTypes((current) => current.includes(key)
              ? current.filter((item) => item !== key)
              : [...current, key])
          },
          onToggleRelation: (key) => {
            setRelations((current) => current.includes(key)
              ? current.filter((item) => item !== key)
              : [...current, key])
          },
          onToggleNetwork: (name) => {
            setNetworks((current) => current.includes(name)
              ? current.filter((item) => item !== name)
              : [...current, name])
          },
          onClear: () => {
            setTypes([])
            setRelations([])
            setNetworks([])
          },
          settings,
          onDensity: (density) => updateSettings({ density }),
          onMinWeight: (minWeight) => updateSettings({ minWeight }),
        }}
        forces={settings.forces}
        onForces={(forces) => updateSettings({ forces })}
        onResetForces={() => updateSettings({ forces: DEFAULT_FORCES })}
        onZoomIn={() => { zoomBy(1.2); wakeRef.current() }}
        onZoomOut={() => { zoomBy(1 / 1.2); wakeRef.current() }}
        onResetView={() => { fit(); wakeRef.current() }}
      />

      {data.error !== null && (
        <div className="bc-backup-error bc-graph-error" role="alert">
          <span>图谱加载失败：{data.error}</span>
          <button type="button" className="bc-graph-action" onClick={data.reload}>重试</button>
        </div>
      )}

      <div className="bc-graph-body" data-side={sideOpen ? 'open' : 'closed'}>
        <GraphCanvas
          layout={layout}
          camera={camera}
          palette={palette}
          display={GRAPH_DISPLAY}
          edges={visible.edges}
          visibleIds={visibleIds}
          selectedId={selectedId}
          expandingLabel={expandingLabel}
          hint="滚轮缩放 · 拖拽旋转 · 中键或 Shift 拖拽平移 · 点击节点展开邻居 · 悬停节点或连线看完整字段"
          onActivate={activate}
          wakeRef={wakeRef}
        />
        {sideOpen && (
          <GraphSidebar
            selected={selected}
            edges={data.sample?.edges ?? EMPTY_EDGES}
            nodesById={nodesById}
            onExpand={(id) => { void data.expand(id, settings.minWeight) }}
            onCenter={centerOn}
            onClear={() => setSelectedId(null)}
            topNodes={topNodes}
            onSelect={activate}
            stats={{ nodes: visible.nodes.length, edges: visible.edges.length, networks: networkTotal }}
          />
        )}
        {empty && (
          <div className="bc-graph-overlay">
            <span>{types.length > 0 || networks.length > 0 ? '当前筛选没有节点' : '还没有可显示的图数据'}</span>
          </div>
        )}
        {data.sample === null && data.loading && (
          <div className="bc-graph-overlay"><span>正在采样神经图谱…</span></div>
        )}
      </div>
    </div>
  )
}
