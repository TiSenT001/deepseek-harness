/**
 * 布局生命周期：节点集变化时重建仿真（沿用旧坐标），力参数变化只热更新。
 * 帧循环由画布统一驱动，这里不自己跑 requestAnimationFrame。
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { GraphEdge, GraphNode } from '../api.ts'
import type { GraphClusters } from './clusters.ts'
import type { GraphForces } from './forces.ts'
import { Simulation, type SimNode } from './simulation.ts'

/** 输入：当前可见图与力参数。 */
export interface GraphLayoutInput {
  nodes: readonly GraphNode[]
  edges: readonly GraphEdge[]
  forces: GraphForces
  /** 分团信息；null/undefined 表示单球布局。 */
  clusters?: GraphClusters | null
}

/** 布局仿真最小接口：力导向仿真与静态球面布局都满足。 */
export interface LayoutSimulation {
  readonly nodes: readonly SimNode[]
  advance: (now: number) => { cooling: boolean; ticked: boolean }
}

/** 布局句柄：画布读坐标，视图中转拖拽动作。 */
export interface GraphLayoutApi {
  /** 当前仿真；为空表示没有可布局的节点。 */
  simRef: { current: LayoutSimulation | null }
  /** 节点坐标数组，仿真原地改写。 */
  positionsRef: { current: readonly SimNode[] }
  /** 节点集 + 边集签名；变化表示需要重新取景。 */
  signature: string
  pin: (id: string) => void
  movePin: (id: string, x: number, y: number, z: number) => void
  unpin: (id: string) => void
  /** 按 id 找当前坐标。 */
  positionOf: (id: string) => SimNode | undefined
  /** 仿真是否仍在冷却：相机取景等它停下再定格。 */
  isCooling: () => boolean
}

/** 首屏同步预热的步数：铺开种子球，避免第一帧挤在原点。 */
const WARMUP_TICKS = 30

/**
 * 管理仿真会话。
 * @param input - 可见节点、边与力参数
 * @returns 坐标引用与拖拽动作
 */
export function useGraphLayout({ nodes, edges, forces, clusters }: GraphLayoutInput): GraphLayoutApi {
  const simRef = useRef<Simulation | null>(null)
  const positionsRef = useRef<readonly SimNode[]>([])
  const forcesRef = useRef(forces)
  forcesRef.current = forces

  const clusterKey = clusters === null || clusters === undefined
    ? ''
    : clusters.names.map((item) => item.name).join(',')
  const signature = useMemo(() => {
    const nodeIds = nodes.map((node) => node.id).sort()
    const edgeKeys = edges
      .map((edge) => (edge.source < edge.target ? `${edge.source}|${edge.target}` : `${edge.target}|${edge.source}`))
      .sort()
    return `${clusterKey}\u0000${nodeIds.join('\n')}\u0000${edgeKeys.join('\n')}`
  }, [nodes, edges, clusterKey])

  /** 已经作用到当前仿真的力参数对象；引用相同说明构造函数已应用过。 */
  const appliedForces = useRef(forces)

  useEffect(() => {
    if (nodes.length === 0) {
      simRef.current = null
      positionsRef.current = []
      return
    }
    const seed = simRef.current === null ? undefined : simRef.current.positions()
    const simulation = new Simulation(nodes, edges, forcesRef.current, seed, clusters ?? undefined)
    // 首次布局同步预热；沿用旧坐标的重建不需要，否则图会突然散开。
    // 全量图 (>5000) 预热会阻塞首帧，直接交给帧循环渐进收敛。
    if (seed === undefined && nodes.length <= 5000) simulation.warmup(WARMUP_TICKS)
    simRef.current = simulation
    positionsRef.current = simulation.nodes
    appliedForces.current = forcesRef.current
    // signature 已经覆盖 nodes/edges 的内容，避免数组换引用就重建。
  }, [signature])

  useEffect(() => {
    if (appliedForces.current === forces) return
    appliedForces.current = forces
    simRef.current?.setForces(forces)
  }, [forces])

  const pin = useCallback((id: string) => {
    const node = simRef.current?.nodes.find((candidate) => candidate.id === id)
    if (node !== undefined) simRef.current?.pin(id, node.x, node.y, node.z)
  }, [])

  const movePin = useCallback((id: string, x: number, y: number, z: number) => {
    simRef.current?.movePin(id, x, y, z)
  }, [])

  const unpin = useCallback((id: string) => {
    simRef.current?.unpin(id)
  }, [])

  const positionOf = useCallback(
    (id: string) => simRef.current?.nodes.find((node) => node.id === id),
    [],
  )

  const isCooling = useCallback(() => simRef.current?.cooling === true, [])

  return {
    simRef,
    positionsRef,
    signature,
    pin,
    movePin,
    unpin,
    positionOf,
    isCooling,
  }
}
