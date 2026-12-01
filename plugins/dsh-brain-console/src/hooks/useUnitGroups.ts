/** 分组派生纯函数：运行计数、异常计数、顺序与依赖反查。 */
import type { Unit } from '../ui/types.ts'
import type { ConsolePrefs } from '../prefs.ts'
import { deriveUnitGroups, type DerivedUnitGroups } from './unitGroups.ts'

export interface UnitGroups extends DerivedUnitGroups {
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
  return { ...deriveUnitGroups(units, prefs), toggleGroupCollapsed }
}
