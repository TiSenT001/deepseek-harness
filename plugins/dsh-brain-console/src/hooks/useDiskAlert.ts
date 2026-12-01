/** 磁盘告警读数：随面板刷新拉取存储概览，并允许设置页回传新阈值。 */
import { useEffect, useState } from 'react'
import { loadStorageSummary } from '../api.ts'

export interface DiskAlertState {
  diskFree: number | null
  diskTotal: number | null
  diskThresholds: { warn_gb: number; critical_percent: number } | null
  diskPercent: number | null
  setDiskThresholds: (thresholds: { warn_gb: number; critical_percent: number }) => void
}

/**
 * 拉取磁盘读数与告警阈值。
 * @param updatedAt - 面板数据刷新时间；变化时重新拉取
 * @returns 磁盘状态与阈值 setter
 */
export function useDiskAlert(updatedAt: string | null): DiskAlertState {
  const [diskFree, setDiskFree] = useState<number | null>(null)
  const [diskTotal, setDiskTotal] = useState<number | null>(null)
  const [diskThresholds, setDiskThresholds] = useState<{ warn_gb: number; critical_percent: number } | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const summary = await loadStorageSummary()
        setDiskFree(summary.disk?.free_bytes ?? null)
        setDiskTotal(summary.disk?.total_bytes ?? null)
        setDiskThresholds(summary.thresholds ?? null)
      } catch {
        // 管理器短暂不可用：保留读数，下次刷新再试
      }
    })()
  }, [updatedAt])

  const diskPercent = diskFree !== null && diskTotal !== null && diskTotal > 0
    ? (diskFree / diskTotal) * 100
    : null

  return { diskFree, diskTotal, diskThresholds, diskPercent, setDiskThresholds }
}
