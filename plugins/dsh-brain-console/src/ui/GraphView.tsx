/**
 * 神经全景视图：全量图谱先按模块分成点云团，点击团块进入模块内部力导向图。
 * 总览不画边；钻取后只画该模块内部节点/边。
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
import { useModuleLayout } from './graph/layout/useModuleLayout.ts'
import { buildModules, type GraphModules } from './graph/modules.ts'
import { GRAPH_DISPLAY, loadGraphSettings, saveGraphSettings, type GraphSettings } from './graph/settings.ts'
import { relationKey } from './graph/theme.ts'
import { useOrbitCamera } from './graph/useOrbitCamera.ts'
import { useGraphData } from './graph/useGraphData.ts'
import { usePalette } from './graph/usePalette.ts'

/** 搜索去抖窗口。 */
const SEARCH_DEBOUNCE_MS = 250
/** 高度数节点列表长度。 */
const TOP_NODES = 12
/** 空数据时的稳定模块集合。 */
const EMPTY_MODULES: GraphModules = buildModules([])
/** 空数据时复用的稳定数组。 */
const EMPTY_NODES: GraphNode[] = []
const EMPTY_EDGES: GraphEdge[] = []

export interface GraphViewProps {
  /** 回到服务面板。 */
  onBack: () => void
}

/** 无边网络在筛选里的显示名。 */
function networkOf(edge: GraphEdge): string {
  return edge.network === null || edge.network === undefined || edge.network === '' ? '未分组' : edge.network
}

/**
 * 渲染神经全景。
 * @param props - 返回回调
 * @returns 图谱视图
 */
export function GraphView({ onBack }: GraphViewProps): JSX.Element {
  const [settings, setSettings] = useState<GraphSettings>(loadGraphSettings)
  const data = useGraphData()
  const palette = usePalette()
  const modules = useMemo(
    () => (data.sample === null ? EMPTY_MODULES : buildModules(data.sample.nodes)),
    [data.sample],
  )

  const [types, setTypes] = useState<readonly string[]>([])
  const [relations, setRelations] = useState<readonly string[]>([])
  const [networks, setNetworks] = useState<readonly string[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [activeModule, setActiveModule] = useState<string | null>(null)
  const [sideOpen, setSideOpen] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GraphNode[]>([])
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)

  // 总览是全部节点；钻取后只保留当前模块。
  const scopeNodes = useMemo(() => {
    if (data.sample === null) return EMPTY_NODES
    if (activeModule === null) return data.sample.nodes
    return data.sample.nodes.filter((node) => modules.of.get(node.id) === activeModule)
  }, [data.sample, activeModule, modules])

  const scopeEdges = useMemo(() => {
    if (data.sample === null || activeModule === null) return EMPTY_EDGES
    return data.sample.edges.filter((edge) =>
      modules.of.get(edge.source) === activeModule && modules.of.get(edge.target) === activeModule)
  }, [data.sample, activeModule, modules])

  const visible = useMemo((): { nodes: GraphNode[]; edges: GraphEdge[] } => {
    const nodes = types.length === 0
      ? scopeNodes
      : scopeNodes.filter((node) => types.includes(node.type))
    const allowed = new Set(nodes.map((node) => node.id))
    const edges = scopeEdges.filter((edge) =>
      allowed.has(edge.source)
      && allowed.has(edge.target)
      && (networks.length === 0 || networks.includes(networkOf(edge)))
      && (relations.length === 0 || relations.includes(relationKey(edge.type))))
    return { nodes, edges }
  }, [scopeNodes, scopeEdges, types, relations, networks])

  const overview = activeModule === null
  // 总览用静态点云；钻取用模块内力导向。总览时力导向输入为空，不跑仿真。
  const moduleLayout = useModuleLayout(overview ? visible.nodes : EMPTY_NODES, modules)
  const forceLayout = useGraphLayout({
    nodes: overview ? EMPTY_NODES : visible.nodes,
    edges: overview ? EMPTY_EDGES : visible.edges,
    forces: settings.forces,
  })
  const layout = overview ? moduleLayout : forceLayout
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

  // 全量加载完成或切换模块后重新取景。
  useEffect(() => {
    fit()
    wakeRef.current()
  }, [data.loadToken, activeModule, fit])

  // 搜索/侧栏点节点：先钻取到所在模块，等布局就位后再定位。
  const pendingFocus = useRef<string | null>(null)
  const activateNode = useCallback((id: string): void => {
    const module = modules.of.get(id) ?? null
    if (overview && module !== null) {
      setActiveModule(module)
      setSelectedId(id)
      pendingFocus.current = id
      return
    }
    setSelectedId(id)
  }, [modules, overview])

  const focusNode = useCallback((id: string): void => {
    setSelectedId(id)
    const module = modules.of.get(id) ?? null
    if (module !== null && module !== activeModule) {
      setActiveModule(module)
      pendingFocus.current = id
      return
    }
    if (positionOf(id) !== undefined) {
      focusOn(id, 0.6)
      wakeRef.current()
    }
  }, [activeModule, focusOn, modules, positionOf])

  useEffect(() => {
    const id = pendingFocus.current
    if (id === null || overview) return
    if (positionOf(id) === undefined) return
    pendingFocus.current = null
    setSelectedId(id)
    focusOn(id, 0.6)
    wakeRef.current()
  }, [activeModule, overview, positionOf, signature, focusOn])

  const backToOverview = useCallback((): void => {
    pendingFocus.current = null
    setActiveModule(null)
    setSelectedId(null)
    fit()
    wakeRef.current()
  }, [fit])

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

  const statsText = data.sample === null
    ? (data.loading ? '正在加载全量图谱…' : '尚无数据')
    : overview
      ? `全量 ${data.sample.node_count} 节点 / ${data.sample.edge_count} 边 · ${modules.list.length} 个模块`
      : `模块 ${activeModule} · ${visible.nodes.length} 节点 / ${visible.edges.length} 边`

  const empty = data.sample !== null && visible.nodes.length === 0
  const groupLabels = overview
    ? modules.list.map((item) => ({ name: item.name, count: item.count, radius: item.radius, ...item.center }))
    : []

  return (
    <div className="bc-graph">
      <div className="bc-graph-head">
        <IconButton label="返回面板" icon={BackIcon} onClick={onBack} />
        <h2 className="bc-graph-title">神经全景</h2>
        {activeModule !== null && (
          <button type="button" className="bc-graph-action" onClick={backToOverview}>← 全部模块</button>
        )}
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
          showNodeLabels={!overview}
          groupLabels={groupLabels}
          hint={overview
            ? '滚轮缩放 · 拖拽旋转 · 点击点云进入模块 · 悬停节点看详情'
            : '滚轮缩放 · 拖拽旋转 · 点击节点查看完整字段'}
          onActivate={activateNode}
          wakeRef={wakeRef}
          onResize={() => {
            if (overview) {
              fit()
              wakeRef.current()
            }
          }}
        />
        {sideOpen && (
          <GraphSidebar
            selected={selected}
            edges={overview ? EMPTY_EDGES : (data.sample?.edges ?? EMPTY_EDGES)}
            nodesById={nodesById}
            onCenter={(id) => {
              focusOn(id)
              wakeRef.current()
            }}
            onClear={() => setSelectedId(null)}
            topNodes={topNodes}
            onSelect={activateNode}
            stats={{ nodes: visible.nodes.length, edges: visible.edges.length, networks: networkTotal }}
          />
        )}
        {empty && (
          <div className="bc-graph-overlay">
            <span>{types.length > 0 || networks.length > 0 || relations.length > 0 ? '当前筛选没有节点' : '还没有可显示的图数据'}</span>
          </div>
        )}
        {data.sample === null && data.loading && (
          <div className="bc-graph-overlay"><span>正在加载全量神经图谱…</span></div>
        )}
      </div>
    </div>
  )
}
