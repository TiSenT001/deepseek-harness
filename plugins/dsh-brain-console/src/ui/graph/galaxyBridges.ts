/**
 * 星系聚合桥：每个星系选一个度数最高的节点做代表，
 * 每对星系之间只生成一条桥接线，避免全部星系模式被上万条跨星系边糊住。
 */
import type { GraphEdge, GraphNode } from './api.ts'
import type { GraphModules } from './modules.ts'

/** 一对星系聚合后的桥接统计。 */
interface BridgePair {
  a: string
  b: string
  count: number
}

/**
 * 生成星系间聚合桥。
 * @param nodes - 全量节点
 * @param edges - 全量边
 * @param modules - 星系划分
 * @returns 每对星系一条的合成边（type = BRIDGE）
 */
export function buildGalaxyBridges(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  modules: GraphModules,
): GraphEdge[] {
  const aggregator = new Map<string, GraphNode>()
  for (const node of nodes) {
    const name = modules.of.get(node.id)
    if (name === undefined) continue
    const current = aggregator.get(name)
    if (current === undefined
      || node.degree > current.degree
      || (node.degree === current.degree && node.id < current.id)) {
      aggregator.set(name, node)
    }
  }
  const pairs = new Map<string, BridgePair>()
  for (const edge of edges) {
    const left = modules.of.get(edge.source)
    const right = modules.of.get(edge.target)
    if (left === undefined || right === undefined || left === right) continue
    const a = left < right ? left : right
    const b = left < right ? right : left
    const key = `${a}\u0000${b}`
    const pair = pairs.get(key)
    if (pair === undefined) pairs.set(key, { a, b, count: 1 })
    else pair.count += 1
  }
  const result: GraphEdge[] = []
  for (const pair of pairs.values()) {
    const source = aggregator.get(pair.a)
    const target = aggregator.get(pair.b)
    if (source === undefined || target === undefined) continue
    result.push({
      source: source.id,
      target: target.id,
      weight: Math.min(0.45, 0.15 + Math.log1p(pair.count) / 30),
      network: null,
      tier: 'peripheral',
      type: 'BRIDGE',
      last_seen: '',
      hop: 0,
    })
  }
  return result.sort((left, right) => right.weight - left.weight)
}
