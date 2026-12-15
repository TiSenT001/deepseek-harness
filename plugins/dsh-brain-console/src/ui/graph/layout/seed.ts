/**
 * 确定性三维初始布局：已有节点沿用上次坐标，新节点贴着已放置的邻居，
 * 其余按 Fibonacci 球面方向铺满球体。不使用随机数，同一份数据每次种子一致。
 */
import type { GraphEdge, GraphNode } from '../api.ts'
import type { SimNode } from './simulation.ts'

/** 参考空间尺度：只用来定种子间距，不做取景。 */
const WORLD_SIZE = 680 * 600 * 600

/** 节点世界半径：度数越大越大，夹在 5…24。 */
export function nodeRadiusOf(degree: number): number {
  return Math.max(3, Math.min(1.6 * Math.sqrt(degree + 1), 9))
}

/** 已存在节点的坐标表。 */
export type LayoutSeed = ReadonlyMap<string, { x: number; y: number; z: number }>

/** 种子点全挤在一起时视为无效：否则整图会塌成一个点。 */
function usableSeed(seed: LayoutSeed | undefined): LayoutSeed | undefined {
  if (seed === undefined || seed.size < 2) return undefined
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const point of seed.values()) {
    minX = Math.min(minX, point.x)
    maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y)
    maxY = Math.max(maxY, point.y)
    minZ = Math.min(minZ, point.z)
    maxZ = Math.max(maxZ, point.z)
  }
  return maxX - minX + (maxY - minY) + (maxZ - minZ) < 1 ? undefined : seed
}

/** 黄金角，用于球面方向与邻居偏移。 */
const GOLDEN_ANGLE = 2.399963229728653

/** 确定性 0…1 伪随机（整数 hash），避免使用 Math.random 导致每次布局不同。 */
function hash01(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/**
 * 生成仿真节点。
 * @param nodes - 采样/展开合并后的节点
 * @param edges - 节点之间的边
 * @param seed - 上一次布局的坐标（展开或改筛选时保持稳定）
 * @param degreeOf - 可见度数（只统计当前显示的边）
 * @returns 带初始坐标、零速度与半径的仿真节点
 */
export function seedNodes(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  degreeOf: (node: GraphNode) => number,
  seed?: LayoutSeed,
  attractors?: ReadonlyMap<string, { x: number; y: number; z: number }>,
  radialTargets?: Float64Array,
): SimNode[] {
  const count = Math.max(1, nodes.length)
  const spacing = Math.cbrt(WORLD_SIZE / count) * 0.62
  const neighbours = new Map<string, string[]>()
  for (const edge of edges) {
    const list = neighbours.get(edge.source)
    if (list === undefined) neighbours.set(edge.source, [edge.target])
    else list.push(edge.target)
    const reverse = neighbours.get(edge.target)
    if (reverse === undefined) neighbours.set(edge.target, [edge.source])
    else reverse.push(edge.source)
  }
  const previous = usableSeed(seed)
  const placed = new Map<string, { x: number; y: number; z: number }>()

  return nodes.map((node, index) => {
    const degree = degreeOf(node)
    const radius = nodeRadiusOf(degree)
    const place = (x: number, y: number, z: number): SimNode => {
      placed.set(node.id, { x, y, z })
      return {
        id: node.id,
        label: node.label,
        type: node.type,
        degree,
        mastery: typeof node.mastery === 'number' ? node.mastery : null,
        state: typeof node.state === 'string' && node.state.length > 0 ? node.state : null,
        radius,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        fx: null,
        fy: null,
        fz: null,
      }
    }
    const known = previous?.get(node.id)
    if (known !== undefined) return place(known.x, known.y, known.z)
    // 新节点贴着已经在场上的邻居落位，展开时不会从原点飞出来。
    const anchors = (neighbours.get(node.id) ?? [])
      .map((id) => placed.get(id))
      .filter((point): point is { x: number; y: number; z: number } => point !== undefined)
    if (anchors.length > 0) {
      const x = anchors.reduce((sum, point) => sum + point.x, 0) / anchors.length
      const y = anchors.reduce((sum, point) => sum + point.y, 0) / anchors.length
      const z = anchors.reduce((sum, point) => sum + point.z, 0) / anchors.length
      const angle = index * GOLDEN_ANGLE
      return place(
        x + Math.cos(angle) * spacing * 0.35,
        y + Math.sin(angle * 1.7) * spacing * 0.3,
        z + Math.sin(angle) * spacing * 0.35,
      )
    }
    // 核心-外围分层：按目标半径落在不同壳层，方向随机。
    // 多星系：先按球面落在所属星系中心附近，避免立方体种子让无内部边的星系变成方块。
    const attractor = attractors?.get(node.id)
    if (attractor !== undefined) {
      const spread = Math.max(620, spacing * 16)
      const theta = hash01(index * 3 + 1) * Math.PI * 2
      const cosPhi = hash01(index * 3 + 2) * 2 - 1
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi))
      const radius = Math.cbrt(hash01(index * 3 + 3)) * spread * 0.55
      return place(
        attractor.x + Math.cos(theta) * sinPhi * radius,
        attractor.y + cosPhi * radius,
        attractor.z + Math.sin(theta) * sinPhi * radius,
      )
    }
    const target = radialTargets?.[index]
    if (target !== undefined) {
      const theta = hash01(index * 5 + 1) * Math.PI * 2
      const cosPhi = hash01(index * 5 + 2) * 2 - 1
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi))
      const radius = target * (0.85 + hash01(index * 5 + 3) * 0.3)
      return place(
        Math.cos(theta) * sinPhi * radius,
        cosPhi * radius,
        Math.sin(theta) * sinPhi * radius,
      )
    }
    // 没有模块中心时均匀随机铺在立方体里，交给力导向自己收簇。
    const spread = spacing * Math.cbrt(count) * 1.5
    return place(
      (hash01(index * 3 + 1) - 0.5) * spread,
      (hash01(index * 3 + 2) - 0.5) * spread,
      (hash01(index * 3 + 3) - 0.5) * spread,
    )
  })
}
