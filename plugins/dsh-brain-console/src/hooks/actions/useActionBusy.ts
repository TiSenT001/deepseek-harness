/** 面板动作的共享 busy/error 状态。 */
import { useState } from 'react'

export interface ActionBusyState {
  busy: string | null
  actionError: string | null
  setBusy: (value: string | null) => void
  setActionError: (value: string | null) => void
}

/**
 * 创建动作共享状态。
 * @returns busy/error 与 setter
 */
export function useActionBusy(): ActionBusyState {
  const [busy, setBusy] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  return { busy, actionError, setBusy, setActionError }
}
