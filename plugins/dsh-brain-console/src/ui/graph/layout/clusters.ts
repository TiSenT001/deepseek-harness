/** 图谱分团：按边的主导 network 把节点分成若干团，并给出三维团中心。 */
import type { GraphEdge, GraphNode } from '../api.ts'

/** 三维团中心。 */
export interface ClusterCenter {
  x: number
  y: number
  z: number
}

/** 分团结果。 */
export interface GraphClusters {
  /** 节点 → 团名（network 或「未分组」）。 */
  of: ReadonlyMap<string, string>
  /** 团名 → 团中心。 */
  centers: ReadonlyMap<string, ClusterCenter>
  /** 团及节点数，按节点数降序。 */
  names: readonly { name: string; count: number }[]
}

/** 黄金角，用于把团中心均匀铺到球面上。 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/** 团中心所在球半径：团之间留出足够空隙。 */
const CLUSTER_SPHERE_RADIUS = 1500

/**
 * 按边的主导 network 分团。
 * @param nodes - 全量节点
 * @param edges - 全量边
 * @returns 分团映射与团中心
 */
export function networkClusters(nodes: readonly GraphNode[], edges: readonly GraphEdge[]): GraphClusters {
  const scores = new Map<string, Map<string, number>>()
  const add = (id: string, network: string, weight: number): void => {
    const map = scores.get(id) ?? new Map<string, number>()
    map.set(network, (map.get(network) ?? 0) + weight)
    scores.set(id, map)
  }
  for (const edge of edges) {
    const network = edge.network !== null && edge.network !== undefined && edge.network.length > 0
      ? edge.network
      : '未分组'
    const weight = Number.isFinite(edge.weight) ? Math.max(0.01, edge.weight) : 0.01
    add(edge.source, network, weight)
    add(edge.target, network, weight)
  }

  const of = new Map<string, string>()
  const counts = new Map<string, number>()
  for (const node of nodes) {
    const map = scores.get(node.id)
    let best = '未分组'
    let bestScore = -1
    if (map !== undefined) {
      for (const [network, score] of map) {
        if (score > bestScore) {
          best = network
          bestScore = score
        }
      }
    }
    of.set(node.id, best)
    counts.set(best, (counts.get(best) ?? 0) + 1)
  }

  const names = [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((left, right) => right.count - left.count)
  const centers = new Map<string, ClusterCenter>()
  const total = Math.max(1, names.length)
  names.forEach((item, index) => {
    const y = 1 - (2 * (index + 0.5)) / total
    const ring = Math.sqrt(Math.max(0, 1 - y * y))
    const angle = GOLDEN_ANGLE * index
    const radius = CLUSTER_SPHERE_RADIUS + Math.sqrt(item.count) * 10
    centers.set(item.name, {
      x: Math.cos(angle) * ring * radius,
      y: y * radius,
      z: Math.sin(angle) * ring * radius,
    })
  })
  return { of, centers, names }
}
