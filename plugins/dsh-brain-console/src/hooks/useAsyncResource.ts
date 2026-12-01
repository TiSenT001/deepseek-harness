/** 异步资源：统一的加载/错误/刷新状态，供列表类对话框复用。 */
import { useCallback, useEffect, useState } from 'react'
import { reasonOf } from '../ui/errors.ts'

export interface AsyncResource<T> {
  data: T | null
  error: string | null
  loading: boolean
  reload: () => Promise<void>
  setData: (value: T | null) => void
  setError: (message: string | null) => void
}

/**
 * 管理一次异步拉取。
 * @param fetcher - 稳定的拉取函数（import 的 api 函数或 useCallback 包装）
 * @returns 数据、错误、加载状态与刷新函数
 */
export function useAsyncResource<T>(fetcher: () => Promise<T>): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      setData(await fetcher())
      setError(null)
    } catch (e) {
      setError(reasonOf(e))
    } finally {
      setLoading(false)
    }
  }, [fetcher])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, error, loading, reload, setData, setError }
}
