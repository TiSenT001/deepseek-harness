/** 面板快捷键：r 刷新、/ 聚焦日志过滤、Esc 收起日志（有对话框时交给对话框）。 */
import { useEffect } from 'react'

export interface ConsoleShortcutsOptions {
  /** 刷新面板数据 */
  refresh: () => void
  /** 收起日志 dock */
  closeLog: () => void
}

/**
 * 注册面板快捷键。
 * @param options - 刷新与收起日志回调
 */
export function useConsoleShortcuts({ refresh, closeLog }: ConsoleShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target instanceof HTMLElement ? event.target : null
      const typing = target !== null
        && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (event.key === 'Escape') {
        if (document.querySelector('[role="dialog"]') !== null) return
        closeLog()
        return
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.key === 'r') {
        event.preventDefault()
        refresh()
      }
      if (event.key === '/') {
        event.preventDefault()
        document.querySelector<HTMLInputElement>('.bc-dock-filter')?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [refresh, closeLog])
}
