/**
 * 模块总览的静态布局：每个模块一团点云，按模块网格中心散布；不做力导向。
 */
import { useCallback, useMemo, useRef } from 'react'
import type { GraphNode } from '../api.ts'
import type { GraphModules } from '../modules.ts'
import { nodeRadiusOf } from './seed.ts'
import type { SimNode } from './simulation.ts'
import type { GraphLayoutApi, LayoutSimulation } from './useLayout.ts'

/** 确定性的 0…1 伪随机，保证节点在团内位置稳定。 */
function hash01(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/**
 * 节点 id 的稳定哈希。
 * @param id - 节点 id
 * @returns 32 位整数
 */
function hashId(id: string): number {
  let hash = 2166136261
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * 生成模块点云布局。
 * @param nodes - 当前可见节点
 * @param modules - 模块分团
 * @returns 每个节点的坐标
 */
export function modulePointCloud(nodes: readonly GraphNode[], modules: GraphModules): SimNode[] {
  return nodes.map((node) => {
    const module = modules.byName.get(modules.of.get(node.id) ?? '')
    const hash = hashId(node.id)
    const u = hash01(hash)
    const v = hash01(hash + 1)
    const w = hash01(hash + 2)
    // 球内均匀采样：r = R * cbrt(u)，方向由另外两个哈希值确定。
    const phi = Math.acos(2 * v - 1)
    const theta = 2 * Math.PI * w
    const radius = (module?.radius ?? 160) * Math.cbrt(u)
    const center = module?.center ?? { x: 0, y: 0, z: 0 }
    return {
      id: node.id,
      label: node.label,
      type: node.type,
      degree: node.degree,
      mastery: node.mastery ?? null,
      state: node.state ?? null,
      radius: nodeRadiusOf(node.degree),
      x: center.x + Math.sin(phi) * Math.cos(theta) * radius,
      y: center.y + Math.sin(phi) * Math.sin(theta) * radius,
      z: center.z + Math.cos(phi) * radius,
      vx: 0,
      vy: 0,
      vz: 0,
      fx: null,
      fy: null,
      fz: null,
    }
  })
}

/**
 * 模块总览的静态布局句柄。
 * @param nodes - 当前可见节点
 * @param modules - 模块分团
 * @returns 与力导向布局相同的接口
 */
export function useModuleLayout(nodes: readonly GraphNode[], modules: GraphModules): GraphLayoutApi {
  const positions = useMemo(() => modulePointCloud(nodes, modules), [nodes, modules])
  const positionsRef = useRef<readonly SimNode[]>(positions)
  positionsRef.current = positions
  const signature = useMemo(
    () => `modules:${modules.list.map((item) => item.name).join(',')}:${nodes.length}`,
    [modules, nodes.length],
  )
  const simRef = useRef<LayoutSimulation | null>(null)
  simRef.current = positions.length === 0
    ? null
    : { nodes: positions, advance: () => ({ cooling: false, ticked: false }) }
  const byId = useMemo(() => new Map(positions.map((node) => [node.id, node])), [positions])
  const positionOf = useCallback((id: string) => byId.get(id), [byId])
  const noop = useCallback((): void => {}, [])
  return {
    simRef,
    positionsRef,
    signature,
    pin: noop,
    movePin: noop,
    unpin: noop,
    positionOf,
    isCooling: () => false,
  }
}
