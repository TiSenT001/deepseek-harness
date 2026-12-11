/** Pending-change actions: preview the diff, stage or unstage one path, and check in. */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmChange, ScmFileDiff } from '@deepseek-ai/dsh-scm/types'
import type { ScmActionsState } from './useScmActions.ts'
import type { ScmTab } from './useSelection.ts'

/** Everything the pending actions read and report through. */
export interface PendingActionsOptions {
  readonly fileDiff: (path: string, staged: boolean, untracked: boolean, signal: AbortSignal) => Promise<RemoteResult<ScmFileDiff>>
  readonly alive: MutableRefObject<boolean>
  readonly run: ScmActionsState['run']
  readonly pendingMessage: string
  readonly setPendingMessage: Dispatch<SetStateAction<string>>
  readonly setDiff: Dispatch<SetStateAction<ScmFileDiff | null>>
  readonly setDiffPath: Dispatch<SetStateAction<string | null>>
  readonly setTab: Dispatch<SetStateAction<ScmTab>>
  readonly setSelected: Dispatch<SetStateAction<string | null>>
  readonly notify: (ok: boolean, text: string) => void
}

/** Entries the pending panel calls. */
export interface PendingActionsState {
  readonly openDiff: (change: ScmChange) => Promise<void>
  readonly toggleStage: (change: ScmChange) => void
  readonly checkin: () => Promise<void>
}

/**
 * Own the pending-change actions.
 * @param options - the diff reader, writer, and the panel's state sinks.
 * @returns the pending actions.
 */
export function usePendingActions(options: PendingActionsOptions): PendingActionsState {
  const {
    fileDiff, alive, run, pendingMessage, setPendingMessage, setDiff, setDiffPath, setTab, setSelected, notify,
  } = options

  const openDiff = async (change: ScmChange): Promise<void> => {
    setDiffPath(change.path)
    const staged = change.unstaged ? false : change.staged
    const result = await fileDiff(change.path, staged, change.status === 'untracked', new AbortController().signal)
    if (!alive.current) return
    if (result.ok) setDiff(result.value)
    else notify(false, result.error.message)
  }

  const toggleStage = (change: ScmChange): void => {
    if (change.staged) void run('unstage', { kind: 'unstage', paths: [change.path] })
    else void run('stage', { kind: 'stage', paths: [change.path] })
  }

  const checkin = async (): Promise<void> => {
    const message = pendingMessage.trim()
    const operation = await run('checkin', { kind: 'commitPending', message })
    if (operation?.ok !== true) return
    setPendingMessage('')
    setDiff(null)
    setDiffPath(null)
    setTab('commit')
    setSelected(operation.head ?? null)
  }

  return { openDiff, toggleStage, checkin }
}
