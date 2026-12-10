/** 维护动作：立即备份一次。 */
import { useCallback } from 'react'
import { postManager } from '../../api.ts'
import { reasonOf } from '../../ui/errors.ts'
import type { ActionBusyState } from './useActionBusy.ts'

export interface MaintenanceActionsParams extends Pick<ActionBusyState, 'setBusy' | 'setActionError'> {
  load: (manual?: boolean) => Promise<void>
}

export interface MaintenanceActions {
  backup: () => Promise<void>
}

/**
 * 组装维护动作。
 * @param params - 刷新入口与共享 busy 状态
 * @returns 维护动作
 */
export function useMaintenanceActions({ load, setBusy, setActionError }: MaintenanceActionsParams): MaintenanceActions {
  // 立即备份一次（备份文件落在 .brain/backups，返回后刷新「上次备份」）
  const backup = useCallback(async (): Promise<void> => {
    setBusy('backup')
    setActionError(null)
    try {
      await postManager('/actions/backup')
      await load()
    } catch (error) {
      setActionError(`备份失败：${reasonOf(error)}`)
    } finally {
      setBusy(null)
    }
  }, [load, setBusy, setActionError])

  return { backup }
}
