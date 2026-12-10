/**
 * 静态球面布局：全量图不做力导向，按 Fibonacci 球面均匀铺点。
 * 位置只由节点集决定，切换筛选不重排；帧循环无需 tick。
 */
import { useCallback, useMemo, useRef } from 'react'
import type { GraphNode } from '../api.ts'
import type { SimNode } from './simulation.ts'
import { nodeRadiusOf } from './seed.ts'
import type { GraphLayoutApi, LayoutSimulation } from './useLayout.ts'

/** 黄金角，用于球面均匀采样。 */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

/**
 * 把节点铺到球面。
 * @param nodes - 全量节点
 * @returns 带坐标的布局节点
 */
export function sphereNodes(nodes: readonly GraphNode[]): SimNode[] {
  const total = nodes.length
  if (total === 0) return []
  // 按 id 排序后再铺点：后端返回按度数排序，直接铺会让高度数节点挤在球顶。
  const ordered = [...nodes].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
  // 球半径随节点数增长：1 万节点时约 2200 世界单位，节点仍彼此分离。
  const sphereRadius = Math.max(600, 220 + 78 * Math.cbrt(total))
  return ordered.map((node, index) => {
    const y = 1 - (2 * (index + 0.5)) / total
    const ring = Math.sqrt(Math.max(0, 1 - y * y))
    const angle = GOLDEN_ANGLE * index
    return {
      id: node.id,
      label: node.label,
      type: node.type,
      degree: node.degree,
      mastery: node.mastery ?? null,
      state: node.state ?? null,
      radius: nodeRadiusOf(node.degree),
      x: Math.cos(angle) * ring * sphereRadius,
      y: y * sphereRadius,
      z: Math.sin(angle) * ring * sphereRadius,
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
 * 静态球面布局的布局句柄。
 * @param nodes - 全量节点
 * @returns 与力导向布局相同的接口
 */
export function useSphereLayout(nodes: readonly GraphNode[]): GraphLayoutApi {
  const positions = useMemo(() => sphereNodes(nodes), [nodes])
  const positionsRef = useRef<readonly SimNode[]>(positions)
  positionsRef.current = positions
  const signature = useMemo(
    () => `${nodes.length}:${nodes[0]?.id ?? ''}:${nodes[nodes.length - 1]?.id ?? ''}`,
    [nodes],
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
