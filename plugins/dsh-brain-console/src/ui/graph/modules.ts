/** 图谱模块团：按 code 路径首段 / 节点类型分组，并给出三维布局位置。 */
import type { GraphNode } from './api.ts'

/** 一个模块团。 */
export interface GraphModule {
  name: string
  count: number
  center: { x: number; y: number; z: number }
  /** 团点云半径（世界单位）。 */
  radius: number
}

/** 模块分团结果。 */
export interface GraphModules {
  /** 节点 → 模块名。 */
  of: ReadonlyMap<string, string>
  list: readonly GraphModule[]
  byName: ReadonlyMap<string, GraphModule>
}

/** 模块中心所在球面半径。 */
const CLUSTER_SPHERE_RADIUS = 1700
/** 黄金角，用于把模块中心铺到球面。 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
/** 最多保留的模块数，其余并入「其他」。 */
const MAX_MODULES = 11

/**
 * 节点 id → 模块名：code 取路径第一段，其余取节点类型。
 * @param id - 节点 id
 * @returns 模块名
 */
export function moduleOf(id: string): string {
  const colon = id.indexOf(':')
  if (colon < 0) return '其他'
  const prefix = id.slice(0, colon)
  const rest = id.slice(colon + 1)
  if (prefix === 'code') {
    const segment = rest.split('.')[0] ?? ''
    return segment.length > 0 ? `code/${segment}` : 'code'
  }
  if (prefix === 'note') return 'note'
  return prefix
}

/**
 * 把节点分模块并摆到网格上。
 * @param nodes - 全量节点
 * @returns 分团结果
 */
export function buildModules(nodes: readonly GraphNode[]): GraphModules {
  const counts = new Map<string, number>()
  const of = new Map<string, string>()
  for (const node of nodes) {
    const name = moduleOf(node.id)
    of.set(node.id, name)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const names = [...counts.entries()].sort((left, right) =>
    right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
  const keep = new Set(names.slice(0, MAX_MODULES - 1).map(([name]) => name))
  const keptCounts = new Map<string, number>()
  for (const [name, count] of names) {
    const group = keep.has(name) ? name : '其他'
    keptCounts.set(group, (keptCounts.get(group) ?? 0) + count)
  }
  for (const [id, name] of of) {
    if (!keep.has(name)) of.set(id, '其他')
  }
  const kept = [...keptCounts.entries()].sort((left, right) =>
    right[1] - left[1] || (left[0] < right[0] ? -1 : 1))
  // 软模块中心铺在一个大球面上：全图仍是一张连续图，但不会全被斥力推成一个球。
  const total = Math.max(1, kept.length)
  const list: GraphModule[] = kept.map(([name, count], index) => {
    const y = 1 - (2 * (index + 0.5)) / total
    const ring = Math.sqrt(Math.max(0, 1 - y * y))
    const angle = GOLDEN_ANGLE * index
    const reach = CLUSTER_SPHERE_RADIUS + Math.sqrt(count) * 12
    return {
      name,
      count,
      center: {
        x: Math.cos(angle) * ring * reach,
        y: y * reach,
        z: Math.sin(angle) * ring * reach,
      },
      radius: Math.min(520, 110 + 6.5 * Math.sqrt(count)),
    }
  })
  return { of, list, byName: new Map(list.map((item) => [item.name, item])) }
}
