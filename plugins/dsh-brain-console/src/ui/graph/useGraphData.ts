/**
 * 全量图谱数据：一次拉取所有未遗忘节点与边，不做采样。
 */
import { useEffect, useRef, useState } from 'react'
import { reasonOf } from '../errors.ts'
import { loadGraphAll, type GraphSample } from './api.ts'

/** 全量加载状态。 */
export interface GraphDataState {
  sample: GraphSample | null
  loading: boolean
  error: string | null
  /** 每次全量加载完成自增；视图据此重新取景。 */
  loadToken: number
  reload: () => void
}

/**
 * 管理全量图谱加载。
 * @returns 图数据与重试动作
 */
export function useGraphData(): GraphDataState {
  const [sample, setSample] = useState<GraphSample | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadToken, setLoadToken] = useState(0)
  const [attempt, setAttempt] = useState(0)
  /** 最新一次请求的序号：慢请求回来时丢弃旧结果。 */
  const sequence = useRef(0)

  useEffect(() => {
    let cancelled = false
    const request = sequence.current + 1
    sequence.current = request
    setLoading(true)
    void (async () => {
      try {
        const data = await loadGraphAll()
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
    return () => { cancelled = true }
  }, [attempt])

  return {
    sample,
    loading,
    error,
    loadToken,
    reload: () => setAttempt((value) => value + 1),
  }
}
