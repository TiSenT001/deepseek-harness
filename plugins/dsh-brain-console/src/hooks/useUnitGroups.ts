/** 分组派生值：运行计数、异常数、分组顺序与依赖反查。 */
import type { Unit } from '../ui/types.ts'
import type { ConsolePrefs } from '../prefs.ts'

export interface UnitGroups {
  running: number
  abnormalCount: number
  groups: string[]
  /** 依赖反查：brain_server 被 mcp_server 依赖 → { brain_server: ['mcp_server'] } */
  dependentsByUnit: Record<string, string[]>
  toggleGroupCollapsed: (group: string) => void
}

/**
 * 从单元列表派生分组视图数据。
 * @param units - 受管单元
 * @param prefs - 面板偏好（分组顺序与折叠）
 * @param toggleGroupCollapsed - 折叠切换
 * @returns 分组派生值
 */
export function useUnitGroups(
  units: Unit[],
  prefs: ConsolePrefs,
  toggleGroupCollapsed: (group: string) => void,
): UnitGroups {
  const running = units.filter((unit) => unit.running).length
  // 运行中但健康探测失败的单元：顶部给一个红 chip
  const abnormalCount = units.filter((unit) => unit.state !== '运行中' && unit.state !== '已停止').length
  const rawGroups = Array.from(new Set(units.map((unit) => unit.group)))
  // 用户自定义顺序优先；新出现的分组按后端顺序追加在后面
  const groups = [
    ...prefs.groupOrder.filter((name) => rawGroups.includes(name)),
    ...rawGroups.filter((name) => !prefs.groupOrder.includes(name)),
  ]
  const dependentsByUnit: Record<string, string[]> = {}
  for (const unit of units) {
    for (const dependency of unit.depends ?? []) {
      dependentsByUnit[dependency] = [...(dependentsByUnit[dependency] ?? []), unit.name]
    }
  }
  return { running, abnormalCount, groups, dependentsByUnit, toggleGroupCollapsed }
}
