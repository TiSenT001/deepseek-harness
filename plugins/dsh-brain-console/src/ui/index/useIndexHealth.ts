/** 索引健康数据：拉取、任务轮询、补嵌/清理动作。 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { cancelEmbed, loadEmbedStatus, loadIndexHealth, pruneZombieHeartbeats, startEmbed } from '../../api.ts'
import { reasonOf } from '../errors.ts'
import type { EmbedJobStatus, IndexHealth } from '../types.ts'

/** 索引健康状态与动作。 */
export interface IndexHealthState {
  health: IndexHealth | null
  job: EmbedJobStatus | null
  error: string | null
  busy: boolean
  load: () => Promise<void>
  run: (mode: string) => Promise<void>
  pruneZombies: () => Promise<void>
  cancel: () => Promise<void>
}

/**
 * 管理索引健康数据与后台任务进度。
 * @returns 状态与动作
 */
export function useIndexHealth(): IndexHealthState {
  const [health, setHealth] = useState<IndexHealth | null>(null)
  const [job, setJob] = useState<EmbedJobStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const timer = useRef<number | null>(null)

  const load = useCallback(async (): Promise<void> => {
    try {
      setHealth(await loadIndexHealth())
      setError(null)
    } catch (e) {
      setError(reasonOf(e))
    }
  }, [])

  const poll = useCallback((): void => {
    if (timer.current !== null) return
    timer.current = window.setInterval(() => {
      void (async () => {
        try {
          const status = await loadEmbedStatus()
          setJob(status)
          if (status.state !== 'running') {
            if (timer.current !== null) {
              window.clearInterval(timer.current)
              timer.current = null
            }
            await load()
          }
        } catch (e) {
          setError(reasonOf(e))
        }
      })()
    }, 1000)
  }, [load])

  useEffect(() => {
    void (async () => {
      await load()
      try {
        const status = await loadEmbedStatus()
        setJob(status)
        if (status.state === 'running') poll()
      } catch {
        // 状态接口不可用时只显示只读健康信息
      }
    })()
    return () => {
      if (timer.current !== null) window.clearInterval(timer.current)
    }
  }, [load, poll])

  const run = useCallback(async (mode: string): Promise<void> => {
    setBusy(true)
    try {
      const result = await startEmbed(mode)
      if (result.status) setJob(result.status)
      if (result.ok) poll()
      else setError(result.error ?? '任务未启动')
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setBusy(false)
    }
  }, [poll])

  const pruneZombies = useCallback(async (): Promise<void> => {
    setBusy(true)
    try {
      await pruneZombieHeartbeats()
      await load()
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setBusy(false)
    }
  }, [load])

  const cancel = useCallback(async (): Promise<void> => {
    try {
      await cancelEmbed()
    } catch (e) {
      setError(reasonOf(e))
    }
  }, [])

  return { health, job, error, busy, load, run, pruneZombies, cancel }
}
