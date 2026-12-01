/** 面板本地偏好：订阅 prefs 变更，并提供分组折叠切换。 */
import { useEffect, useState } from 'react'
import { loadPrefs, savePrefs, subscribePrefs, type ConsolePrefs } from '../prefs.ts'

export interface PanelPrefs {
  prefs: ConsolePrefs
  toggleGroupCollapsed: (group: string) => void
}

/**
 * 管理面板本地偏好。
 * @returns 当前偏好与折叠切换
 */
export function usePanelPrefs(): PanelPrefs {
  const [prefs, setPrefs] = useState<ConsolePrefs>(() => loadPrefs())
  useEffect(() => subscribePrefs(setPrefs), [])

  const toggleGroupCollapsed = (group: string): void => {
    const collapsed = prefs.collapsedGroups.includes(group)
    savePrefs({
      collapsedGroups: collapsed
        ? prefs.collapsedGroups.filter((name) => name !== group)
        : [...prefs.collapsedGroups, group],
    })
  }

  return { prefs, toggleGroupCollapsed }
}
