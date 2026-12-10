/**
 * 图谱数据：全局采样 + 点击展开邻居的合并。
 *
 * 采样走宿主的同源代理（`/brain-console/api/graph/*`），只读；
 * 权重与密度变化去抖后重新采样，展开结果按无向边去重后并入当前图。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { reasonOf } from '../errors.ts'
import {
  loadGraphNeighbors, loadGraphSample,
  type GraphNeighbors, type GraphSample,
} from './api.ts'

/** 采样参数变化后的去抖窗口：拖滑块不会每个刻度打一次请求。 */
const DEBOUNCE_MS = 300
/** 全局采样最多保留的节点数（服务端上限 2000）。 */
const MAX_NODES = 1200
/** 单次展开返回的最大边数。 */
const EXPAND_EDGES = 60

/** 无向边键。 */
function edgeKey(edge: { source: string; target: string }): string {
  return edge.source < edge.target ? `${edge.source}|${edge.target}` : `${edge.target}|${edge.source}`
}

/** 合并展开结果：节点按 id、边按无向对去重，度数按合并后的边重算。 */
function mergeGraph(current: GraphSample, neighbours: GraphNeighbors): GraphSample {
  const nodes = [...current.nodes]
  const known = new Set(nodes.map((node) => node.id))
  for (const node of neighbours.nodes) {
    if (known.has(node.id)) continue
    known.add(node.id)
    nodes.push({ ...node, degree: typeof node.degree === 'number' ? node.degree : 1 })
  }
  const edges = [...current.edges]
  const seen = new Set(edges.map(edgeKey))
  for (const edge of neighbours.edges) {
    const key = edgeKey(edge)
    if (seen.has(key)) continue
    seen.add(key)
    edges.push(edge)
  }
  const degree = new Map<string, number>()
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
  }
  return {
    ...current,
    nodes: nodes.map((node) => ({ ...node, degree: degree.get(node.id) ?? 1 })),
    edges,
    node_count: nodes.length,
    edge_count: edges.length,
  }
}

/** 采样与展开状态。 */
export interface GraphDataState {
  sample: GraphSample | null
  loading: boolean
  error: string | null
  /** 点击展开的节点 id。 */
  expanding: string | null
  /** 每次新的全局采样完成自增；视图据此重新取景。 */
  loadToken: number
  expand: (id: string, minWeight: number) => Promise<void>
  reload: () => void
}

/**
 * 管理全局采样与点击展开。
 * @param density - 采样边上限
 * @param minWeight - 最小边权
 * @returns 图数据与展开动作
 */
export function useGraphData(density: number, minWeight: number): GraphDataState {
  const [sample, setSample] = useState<GraphSample | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanding, setExpanding] = useState<string | null>(null)
  const [loadToken, setLoadToken] = useState(0)
  const [attempt, setAttempt] = useState(0)
  /** 最新一次请求的序号：慢请求回来时丢弃旧结果。 */
  const sequence = useRef(0)

  useEffect(() => {
    let cancelled = false
    const request = sequence.current + 1
    sequence.current = request
    setLoading(true)
    // 首次采样立即发出；之后拖滑块才去抖。
    const delay = sample === null ? 0 : DEBOUNCE_MS
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const data = await loadGraphSample(density, MAX_NODES, minWeight)
          if (cancelled || sequence.current !== request) return
          setSample(data)
          setError(null)
          setLoadToken((token) => token + 1)
          setLoading(false)
        } catch (e) {
          if (cancelled || sequence.current !== request) return
          setError(reasonOf(e))
          setLoading(false)
        }
      })()
    }, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [density, minWeight, attempt])

  const expand = useCallback(async (id: string, minWeight: number): Promise<void> => {
    setExpanding(id)
    try {
      const neighbours = await loadGraphNeighbors(id, 1, EXPAND_EDGES, minWeight)
      setSample((current) => current === null ? current : mergeGraph(current, neighbours))
      setError(null)
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setExpanding((current) => (current === id ? null : current))
    }
  }, [])

  return {
    sample,
    loading,
    error,
    expanding,
    loadToken,
    expand,
    reload: () => setAttempt((value) => value + 1),
  }
}
