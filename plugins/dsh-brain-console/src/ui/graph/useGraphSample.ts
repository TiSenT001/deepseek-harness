/**
 * 图谱数据：全局采样加载与邻居展开合并。
 */
import { useCallback, useEffect, useState } from 'react'
import { reasonOf } from '../errors.ts'
import {
  loadGraphNeighbors, loadGraphSample,
  type GraphNeighbors, type GraphNode, type GraphSample,
} from './api.ts'

/** 合并展开结果：节点按 id 去重，边按无向对去重，并按边重算度数。 */
function mergeGraph(current: GraphSample, neighbors: GraphNeighbors): GraphSample {
  const seenNode = new Set(current.nodes.map((node) => node.id))
  const nodes: GraphNode[] = [...current.nodes]
  for (const node of neighbors.nodes) {
    if (!seenNode.has(node.id)) {
      seenNode.add(node.id)
      nodes.push(node)
    }
  }
  const seenEdge = new Set(current.edges.map((edge) => {
    const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source]
    return `${a}|${b}`
  }))
  const edges = [...current.edges]
  for (const edge of neighbors.edges) {
    const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source]
    const key = `${a}|${b}`
    if (!seenEdge.has(key)) {
      seenEdge.add(key)
      edges.push(edge)
    }
  }
  const degree = new Map<string, number>()
  for (const edge of edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1)
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1)
  }
  return {
    ...current,
    nodes: nodes.map((node) => ({ ...node, degree: degree.get(node.id) ?? node.degree ?? 1 })),
    edges,
    node_count: nodes.length,
    edge_count: edges.length,
  }
}

/** 采样与展开状态。 */
export interface GraphSampleState {
  sample: GraphSample | null
  loading: boolean
  error: string | null
  /** 正在展开的节点 id */
  expanding: string | null
  /** 每次重新采样自增；视图据此清空过滤与选中 */
  reloadToken: number
  expand: (id: string) => Promise<void>
  setError: (message: string | null) => void
  /** 重新采样（失败后重试） */
  reload: () => void
}

/**
 * 管理全局采样与点击展开。
 * @param density - 采样边上限
 * @param minWeight - 最小边权
 */
export function useGraphSample(density: number, minWeight: number): GraphSampleState {
  const [sample, setSample] = useState<GraphSample | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanding, setExpanding] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    void (async () => {
      try {
        const data = await loadGraphSample(density, 800, minWeight)
        if (cancelled) return
        setSample(data)
        setReloadToken((token) => token + 1)
        setLoading(false)
      } catch (e) {
        if (cancelled) return
        setError(reasonOf(e))
        setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [density, minWeight, attempt])

  const expand = useCallback(async (id: string): Promise<void> => {
    setExpanding((current) => current ?? id)
    try {
      const neighbors = await loadGraphNeighbors(id, 1, 40)
      setSample((current) => current === null ? current : mergeGraph(current, neighbors))
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setExpanding(null)
    }
  }, [])

  return { sample, loading, error, expanding, reloadToken, expand, setError, reload: () => setAttempt((value) => value + 1) }
}
