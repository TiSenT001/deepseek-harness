/**
 * 面板的写操作：单元启停、分组批量、随管理器启动、接管、备份。
 *
 * 所有动作都走同一套节奏：置 busy → 请求管理器 → 重新拉 /units（以管理器为准）
 * → 清 busy。失败收敛成一行提示放在 actionError 里。
 *
 * 「停止有在跑依赖者的单元先确认」是页面层的交互决策，不放在这里：
 * 这里只负责真正下发。
 */
import { useActionBusy } from './actions/useActionBusy.ts'
import { useMaintenanceActions } from './actions/useMaintenanceActions.ts'
import { useUnitActions } from './actions/useUnitActions.ts'
import type { Unit, UnitAction } from '../ui/types.ts'
import type { LogState } from './useLogDock.ts'

export interface ConsoleActionsParams {
  /** 当前单元列表（批量启动要挑出已停止的） */
  units: Unit[]
  /** 重新拉取面板数据 */
  load: (manual?: boolean) => Promise<void>
  /** 当前打开的日志（重启后要跟着刷新） */
  log: LogState | null
  readLog: (name: string, silent?: boolean, lines?: number) => Promise<void>
}

export interface ConsoleActions {
  busy: string | null
  actionError: string | null
  setActionError: (value: string | null) => void
  act: (name: string, action: UnitAction) => Promise<void>
  startGroup: (group: string) => Promise<void>
  stopGroupNow: (group: string, names: string[]) => Promise<void>
  restartGroupNow: (group: string, names: string[]) => Promise<void>
  setUnitEnabled: (name: string, enabled: boolean) => Promise<void>
  adoptUnit: (name: string) => Promise<void>
  backup: () => Promise<void>
}

/**
 * 组装面板写操作。
 * @param params - 单元列表、刷新入口与日志读取
 * @returns busy/error 状态与各动作
 */
export function useConsoleActions({ units, load, log, readLog }: ConsoleActionsParams): ConsoleActions {
  const state = useActionBusy()
  const unit = useUnitActions({ units, load, log, readLog, setBusy: state.setBusy, setActionError: state.setActionError })
  const maintenance = useMaintenanceActions({ load, setBusy: state.setBusy, setActionError: state.setActionError })

  return {
    busy: state.busy,
    actionError: state.actionError,
    setActionError: state.setActionError,
    ...unit,
    ...maintenance,
  }
}
