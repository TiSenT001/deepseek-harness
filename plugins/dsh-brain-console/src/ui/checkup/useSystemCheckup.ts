/** 体检数据：跑检查、清空历史并重跑。 */
import { useCallback, useEffect, useState } from 'react'
import { clearCheckupHistory, loadSystemCheckup } from '../../api.ts'
import { reasonOf } from '../errors.ts'
import type { CheckupResult } from '../types.ts'

/** 体检状态与动作。 */
export interface SystemCheckupState {
  result: CheckupResult | null
  running: boolean
  error: string | null
  clearing: boolean
  setError: (message: string | null) => void
  run: () => Promise<void>
  clearHistory: () => Promise<void>
}

/**
 * 管理体检结果。
 * @returns 结果、运行状态与动作
 */
export function useSystemCheckup(): SystemCheckupState {
  const [result, setResult] = useState<CheckupResult | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)

  const run = useCallback(async (): Promise<void> => {
    setRunning(true)
    setError(null)
    try {
      setResult(await loadSystemCheckup())
    } catch (e) {
      setError(reasonOf(e))
      setResult(null)
    } finally {
      setRunning(false)
    }
  }, [])

  useEffect(() => { void run() }, [run])

  const clearHistory = useCallback(async (): Promise<void> => {
    setClearing(true)
    try {
      await clearCheckupHistory()
      await run()
    } catch (e) {
      setError(`清空失败：${reasonOf(e)}`)
    } finally {
      setClearing(false)
    }
  }, [run])

  return { result, running, error, clearing, setError, run, clearHistory }
}
