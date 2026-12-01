/** 单元启停、分组批量、随管理器启动与接管。 */
import { useCallback } from 'react'
import {
  ACTION_LABEL, postJson, postManager,
  type BatchRestartResult, type BatchStartResult, type BatchStopResult,
} from '../../api.ts'
import { reasonOf } from '../../ui/errors.ts'
import type { Unit, UnitAction } from '../../ui/types.ts'
import type { LogState } from '../useLogDock.ts'
import type { ActionBusyState } from './useActionBusy.ts'

export interface UnitActionsParams extends Pick<ActionBusyState, 'setBusy' | 'setActionError'> {
  /** 当前单元列表（批量启动要挑出已停止的） */
  units: Unit[]
  /** 重新拉取面板数据 */
  load: (manual?: boolean) => Promise<void>
  /** 当前打开的日志（重启后要跟着刷新） */
  log: LogState | null
  readLog: (name: string, silent?: boolean, lines?: number) => Promise<void>
}

export interface UnitActions {
  act: (name: string, action: UnitAction) => Promise<void>
  startGroup: (group: string) => Promise<void>
  stopGroupNow: (group: string, names: string[]) => Promise<void>
  restartGroupNow: (group: string, names: string[]) => Promise<void>
  setUnitEnabled: (name: string, enabled: boolean) => Promise<void>
  adoptUnit: (name: string) => Promise<void>
}

/**
 * 组装单元级动作。
 * @param params - 单元列表、刷新入口、日志与共享 busy 状态
 * @returns 单元动作
 */
export function useUnitActions({ units, load, log, readLog, setBusy, setActionError }: UnitActionsParams): UnitActions {
  const act = useCallback(async (name: string, action: UnitAction): Promise<void> => {
    setBusy(`${name}:${action}`)
    setActionError(null)
    try {
      await postManager(`/units/${name}/${action}`)
      await load()
      if (log?.name === name) await readLog(name)
    } catch (error) {
      setActionError(`${name} ${ACTION_LABEL[action]}失败：${reasonOf(error)}`)
    } finally {
      setBusy(null)
    }
  }, [load, log, readLog, setBusy, setActionError])

  // 分组批量启动：优先走管理器侧批量接口（一次请求、服务端顺序下发）；
  // 老版本管理器没有该路由（404）时退回逐个下发，面板不必等服务端升级。
  const startGroup = useCallback(async (group: string): Promise<void> => {
    const targets = units.filter((unit) => unit.group === group && !unit.running)
    if (targets.length === 0) return
    setBusy(`group:${group}`)
    setActionError(null)
    const failures: string[] = []
    try {
      const batch = await postJson<BatchStartResult>('/units/start-batch', { group }).catch((error: unknown) => {
        if (error instanceof Error && error.message === 'HTTP 404') return null
        throw error
      })
      if (batch === null) {
        for (const unit of targets) {
          try {
            await postManager(`/units/${unit.name}/start`)
          } catch (error) {
            failures.push(`${unit.name}：${reasonOf(error)}`)
          }
        }
      } else {
        for (const item of batch.failed) failures.push(`${item.name}：${item.error}`)
      }
      await load()
    } catch (error) {
      setActionError(`${group}批量启动失败：${reasonOf(error)}`)
      return
    } finally {
      setBusy(null)
    }
    if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没启动：${failures.join('；')}`)
  }, [load, units, setBusy, setActionError])

  const stopGroupNow = useCallback(async (group: string, names: string[]): Promise<void> => {
    setBusy(`stop-group:${group}`)
    setActionError(null)
    const failures: string[] = []
    try {
      const batch = await postJson<BatchStopResult>('/units/stop-batch', { group }).catch((error: unknown) => {
        if (error instanceof Error && error.message === 'HTTP 404') return null
        throw error
      })
      if (batch === null) {
        for (const name of names) {
          try {
            await postManager(`/units/${name}/stop`)
          } catch (error) {
            failures.push(`${name}：${reasonOf(error)}`)
          }
        }
      } else {
        for (const item of batch.failed) failures.push(`${item.name}：${item.error}`)
      }
      await load()
    } catch (error) {
      setActionError(`${group}批量停止失败：${reasonOf(error)}`)
      return
    } finally {
      setBusy(null)
    }
    if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没停下来：${failures.join('；')}`)
  }, [load, setBusy, setActionError])

  const restartGroupNow = useCallback(async (group: string, names: string[]): Promise<void> => {
    setBusy(`restart-group:${group}`)
    setActionError(null)
    const failures: string[] = []
    try {
      const batch = await postJson<BatchRestartResult>('/units/restart-batch', { group }).catch((error: unknown) => {
        if (error instanceof Error && error.message === 'HTTP 404') return null
        throw error
      })
      if (batch === null) {
        for (const name of names) {
          try {
            await postManager(`/units/${name}/restart`)
          } catch (error) {
            failures.push(`${name}：${reasonOf(error)}`)
          }
        }
      } else {
        for (const item of batch.failed) failures.push(`${item.name}：${item.error}`)
      }
      await load()
      if (log !== null && names.includes(log.name)) await readLog(log.name, true)
    } catch (error) {
      setActionError(`${group}批量重启失败：${reasonOf(error)}`)
      return
    } finally {
      setBusy(null)
    }
    if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没重启：${failures.join('；')}`)
  }, [load, log, readLog, setBusy, setActionError])

  // 单元级设置：随管理器启动（只改持久意愿，不立即起停）
  const setUnitEnabled = useCallback(async (name: string, enabled: boolean): Promise<void> => {
    setBusy(`${name}:enabled`)
    setActionError(null)
    try {
      await postManager(`/units/${name}/enabled`, { enabled })
      await load()
    } catch (error) {
      setActionError(`${name} 设置失败：${reasonOf(error)}`)
    } finally {
      setBusy(null)
    }
  }, [load, setBusy, setActionError])

  // 接管：把外部进程重启为管理器直接子进程（会中断一次）
  const adoptUnit = useCallback(async (name: string): Promise<void> => {
    setBusy(`${name}:adopt`)
    setActionError(null)
    try {
      await postManager(`/units/${name}/adopt`)
      await load()
    } catch (error) {
      setActionError(`${name} 接管失败：${reasonOf(error)}`)
    } finally {
      setBusy(null)
    }
  }, [load, setBusy, setActionError])

  return { act, startGroup, stopGroupNow, restartGroupNow, setUnitEnabled, adoptUnit }
}
