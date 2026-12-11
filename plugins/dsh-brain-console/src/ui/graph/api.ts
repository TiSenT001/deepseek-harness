/**
 * 神经全景图（GraphView）的数据访问：走宿主同源代理，避免跨源 19995。
 */

/** 图谱节点。 */
export interface GraphNode {
  id: string
  type: string
  label: string
  degree: number
  mastery?: number | null
  state?: string | null
}

/** 图谱边。 */
export interface GraphEdge {
  source: string
  target: string
  weight: number
  network?: string | null
  tier?: string | null
  type?: string | null
  last_seen?: string
  hop?: number
}

/** 全局采样结果。 */
export interface GraphSample {
  nodes: GraphNode[]
  edges: GraphEdge[]
  node_count: number
  edge_count: number
  totals: { edges: number; nodes: number }
  sample: {
    mode?: string
    max_edges: number
    max_nodes: number
    min_weight: number
    networks: string[]
  }
}

/** 点击展开的多跳邻居。 */
export interface GraphNeighbors {
  start: string
  depth: number
  nodes: GraphNode[]
  edges: GraphEdge[]
  node_count: number
  edge_count: number
}

/** 同源图谱代理请求。 */
async function graphGet<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const query = new URLSearchParams(
    Object.entries(params).map(([key, value]) => [key, String(value)]),
  )
  const response = await fetch(`/brain-console/api/graph/${path}?${query.toString()}`, {
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return await response.json() as T
}

/**
 * 拉取全局采样图。
 * @param maxEdges - 采样边上限
 * @param maxNodes - 采样节点上限
 * @param minWeight - 最小边权
 */
export const loadGraphSample = (
  maxEdges: number,
  maxNodes: number,
  minWeight: number,
): Promise<GraphSample> =>
  graphGet<GraphSample>('sample', { max_edges: maxEdges, max_nodes: maxNodes, min_weight: minWeight })

/** 拉取全量图：所有未遗忘节点与边，不采样。 */
export const loadGraphAll = (): Promise<GraphSample> =>
  graphGet<GraphSample>('all', { max_edges: 200000, min_weight: 0 })

/** 搜索节点：结果可能缺 degree，补 1 供布局使用。 */
export const searchGraphNodes = async (query: string, limit = 12): Promise<GraphNode[]> => {
  const answer = await graphGet<{ query: string; nodes: GraphNode[]; count: number }>('search', { q: query, limit })
  return (answer.nodes ?? []).map((node) => ({
    ...node,
    degree: typeof node.degree === 'number' ? node.degree : 1,
  }))
}

/**
 * 从某个节点展开邻居。
 * @param concept - 起始节点 id
 * @param depth - 跳数
 * @param maxEdges - 边上限
 * @param minWeight - 最小边权；与当前筛选保持一致，展开的边不会被立刻过滤掉
 */
export const loadGraphNeighbors = (
  concept: string,
  depth = 1,
  maxEdges = 40,
  minWeight = 0.1,
): Promise<GraphNeighbors> =>
  graphGet<GraphNeighbors>('neighbors', { concept, depth, max_edges: maxEdges, min_weight: minWeight })
