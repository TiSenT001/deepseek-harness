/** 管理器控制：开机启动、由宿主拉起、关闭启动器。 */
import { useState } from 'react'
import { postManager } from '../api.ts'
import { reasonOf } from '../ui/errors.ts'
import type { AutostartState } from './useConsoleFeed.ts'

export interface ManagerControlsParams {
  autostart: AutostartState | null
  reload: () => Promise<void>
  setActionError: (message: string | null) => void
}

export interface ManagerControls {
  workingBusy: string | null
  toggleAutostart: () => Promise<void>
  startManager: () => Promise<void>
  shutdownManager: () => Promise<void>
}

/**
 * 管理宿主侧管理器动作。
 * @param params - 自动启动状态、刷新与错误写入
 * @returns 忙碌标记与动作
 */
export function useManagerControls({ autostart, reload, setActionError }: ManagerControlsParams): ManagerControls {
  const [workingBusy, setWorkingBusy] = useState<string | null>(null)

  // 开机启动开关（写 HKCU Run；管理器下次登录自启并按上次状态恢复服务）
  const toggleAutostart = async (): Promise<void> => {
    if (autostart === null || !autostart.supported) return
    setWorkingBusy('autostart')
    setActionError(null)
    try {
      await postManager('/autostart', { enabled: !autostart.enabled })
      await reload()
    } catch (error) {
      setActionError(`开机启动设置失败：${reasonOf(error)}`)
    } finally {
      setWorkingBusy(null)
    }
  }

  // 管理器没跑时，由 DSH 宿主代为拉起（浏览器无法 spawn 进程）
  const startManager = async (): Promise<void> => {
    setWorkingBusy('manager')
    try {
      const res = await fetch('/brain-console/api/manager/start', { method: 'POST' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await reload()
    } finally {
      setWorkingBusy(null)
    }
  }

  // 关闭启动器：停掉全部在跑单元并结束管理器
  const shutdownManager = async (): Promise<void> => {
    setWorkingBusy('manager-stop')
    try {
      await postManager('/manager/stop')
    } catch (error) {
      setActionError(`关闭启动器失败：${reasonOf(error)}`)
    } finally {
      setWorkingBusy(null)
    }
  }

  return { workingBusy, toggleAutostart, startManager, shutdownManager }
}
