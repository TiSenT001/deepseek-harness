import type { JSX } from 'react'
/**
 * 神经全景：全量节点与边在一张 3D 力导向图里。
 * 按「code 路径首段 + 节点类型」给每个节点一个很弱的模块中心，避免全图收成一个球，
 * 但不拆分视图、跨模块边照常绘制。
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
import { buildModules } from './graph/modules.ts'
import { buildGalaxyBridges } from './graph/galaxyBridges.ts'
import { GRAPH_DISPLAY, loadGraphSettings, saveGraphSettings, type GraphSettings } from './graph/settings.ts'
import { relationKey } from './graph/theme.ts'
import { useOrbitCamera } from './graph/useOrbitCamera.ts'
import { useGraphData } from './graph/useGraphData.ts'
import { usePalette } from './graph/usePalette.ts'

/** 搜索去抖窗口。 */
const SEARCH_DEBOUNCE_MS = 250
/** 高度数节点列表长度。 */
const TOP_NODES = 12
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
    () => (data.sample === null ? null : buildModules(data.sample.nodes)),
    [data.sample],
  )
  const [focusModule, setFocusModule] = useState<string | null>('concept')
  useEffect(() => {
    if (modules === null) return
    setFocusModule((current) => {
      if (current !== null && modules.byName.has(current)) return current
      return modules.list[0]?.name ?? null
    })
  }, [modules])

  const [types, setTypes] = useState<readonly string[]>([])
  const [relations, setRelations] = useState<readonly string[]>([])
  const [networks, setNetworks] = useState<readonly string[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sideOpen, setSideOpen] = useState(true)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<readonly GraphNode[]>([])
  const [searching, setSearching] = useState(false)
  const [searchFailed, setSearchFailed] = useState(false)

  const attractors = useMemo(() => {
    if (data.sample === null || modules === null) return undefined
    const map = new Map<string, { x: number; y: number; z: number }>()
    for (const node of data.sample.nodes) {
      const module = modules.byName.get(modules.of.get(node.id) ?? '')
      if (module !== undefined) map.set(node.id, module.center)
    }
    return map
  }, [data.sample, modules])

  const bridges = useMemo(() => {
    if (data.sample === null || modules === null) return EMPTY_EDGES
    return buildGalaxyBridges(data.sample.nodes, data.sample.edges, modules)
  }, [data.sample, modules])

  const scope = useMemo((): {
    nodes: GraphNode[]
    edges: GraphEdge[]
    forceEdges: GraphEdge[]
    attractors: ReadonlyMap<string, { x: number; y: number; z: number }> | undefined
  } => {
    if (data.sample === null) {
      return { nodes: EMPTY_NODES, edges: EMPTY_EDGES, forceEdges: EMPTY_EDGES, attractors: undefined }
    }
    if (focusModule === null) {
      // 多星系：星系内边保留；跨星系边聚合成每对星系一条桥接线。
      const forceEdges = data.sample.edges.filter((edge) =>
        modules?.of.get(edge.source) === modules?.of.get(edge.target))
      return { nodes: data.sample.nodes, edges: [...forceEdges, ...bridges], forceEdges, attractors }
    }
    const nodes = data.sample.nodes.filter((node) => modules?.of.get(node.id) === focusModule)
    const edges = data.sample.edges.filter((edge) =>
      modules?.of.get(edge.source) === focusModule && modules?.of.get(edge.target) === focusModule)
    return { nodes, edges, forceEdges: edges, attractors: undefined }
  }, [data.sample, focusModule, modules, attractors, bridges])

  const visible = useMemo((): { nodes: GraphNode[]; edges: GraphEdge[]; forceEdges: GraphEdge[] } => {
    const nodes = types.length === 0
      ? scope.nodes
      : scope.nodes.filter((node) => types.includes(node.type))
    const allowed = new Set(nodes.map((node) => node.id))
    const keep = (edge: GraphEdge): boolean =>
      allowed.has(edge.source)
      && allowed.has(edge.target)
      && (networks.length === 0 || networks.includes(networkOf(edge)))
      && (relations.length === 0 || relations.includes(relationKey(edge.type)))
    return { nodes, edges: scope.edges.filter(keep), forceEdges: scope.forceEdges.filter(keep) }
  }, [scope, types, relations, networks])

  const layout = useGraphLayout({
    nodes: visible.nodes,
    edges: visible.forceEdges,
    forces: settings.forces,
    attractors: scope.attractors,
    ambient: true,
  })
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

  useEffect(() => {
    fit()
    wakeRef.current()
  }, [data.loadToken, focusModule, fit])

  const activateNode = useCallback((id: string): void => {
    setSelectedId(id)
  }, [])

  const focusNode = useCallback((id: string): void => {
    setSelectedId(id)
    const module = modules?.of.get(id) ?? null
    if (focusModule !== null && module !== null && module !== focusModule) {
      setFocusModule(module)
      return
    }
    if (positionOf(id) !== undefined) {
      focusOn(id, 0.6)
      wakeRef.current()
    }
  }, [focusModule, focusOn, modules, positionOf])

  useEffect(() => {
    if (selectedId === null) return
    if (positionOf(selectedId) === undefined) return
    focusOn(selectedId, 0.6)
    wakeRef.current()
  }, [positionOf, selectedId, signature, focusOn])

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
    : focusModule === null
      ? `全部星系 ${modules?.list.length ?? 0} 个 · ${data.sample.node_count} 节点 · ${visible.edges.length} 条边（星系内 + 聚合桥）`
      : `星系 ${focusModule} · ${visible.nodes.length} 节点 / ${visible.edges.length} 边 · 全量 ${data.sample.node_count} 节点`

  const empty = data.sample !== null && visible.nodes.length === 0
  const groupLabels = focusModule === null && modules !== null
    ? modules.list.map((item) => ({
        name: item.name,
        count: item.count,
        radius: item.radius,
        ...item.center,
      }))
    : []

  return (
    <div className="bc-graph">
      <div className="bc-graph-head">
        <IconButton label="返回面板" icon={BackIcon} onClick={onBack} />
        <h2 className="bc-graph-title">神经全景</h2>
        {modules !== null && (
          <select
            className="bc-graph-select"
            aria-label="选择星系"
            value={focusModule ?? ''}
            onChange={(event) => {
              setSelectedId(null)
              setFocusModule(event.target.value === '' ? null : event.target.value)
            }}
          >
            <option value="">全部星系（{modules.list.length}）</option>
            {modules.list.map((item) => (
              <option key={item.name} value={item.name}>{item.name}（{item.count}）</option>
            ))}
          </select>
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
          hint="滚轮缩放 · 拖拽旋转 · 点击节点查看完整字段"
          onActivate={activateNode}
          groupLabels={groupLabels}
          onGroupActivate={(name) => {
            setSelectedId(null)
            setFocusModule(name)
          }}
          wakeRef={wakeRef}
        />
        {sideOpen && (
          <GraphSidebar
            selected={selected}
            edges={data.sample?.edges ?? EMPTY_EDGES}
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
