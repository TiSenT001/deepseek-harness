/** 定时任务健康度：顶部只显示过期/失效计数。 */
import { useEffect, useState } from 'react'
import { loadIndexHealth } from '../api.ts'

export interface CronAlerts {
  stale: number
  zombies: number
}

/**
 * 读取 cron 告警计数；管理器不可达时保留上一次读数。
 * @param updatedAt - 面板刷新时间戳，用作重试触发
 * @returns 计数或 null（尚未取到）
 */
export function useCronAlerts(updatedAt: string | null): CronAlerts | null {
  const [alerts, setAlerts] = useState<CronAlerts | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const health = await loadIndexHealth()
        setAlerts({
          stale: health.stale_crons?.length ?? 0,
          zombies: health.zombie_crons?.length ?? 0,
        })
      } catch {
        // 管理器短暂不可用：不清空读数，下次刷新再试
      }
    })()
  }, [updatedAt])

  return alerts
}
