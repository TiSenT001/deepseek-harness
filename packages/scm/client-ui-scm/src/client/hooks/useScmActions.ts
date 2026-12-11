/** One write operation: busy state, operation-code notice, graph highlight, and reload. */

import { useCallback } from 'react'
import type { MutableRefObject } from 'react'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { ScmAction, ScmOperation, ScmSnapshotResult } from '@deepseek-ai/dsh-scm/types'
import { CODE_KEYS } from '../code-keys.ts'
import type { GraphOperation } from '../graph/GraphCanvas.tsx'
import type { Translate } from '../translate.ts'

/** Everything a write operation reports through. */
export interface ScmActionsOptions {
  readonly act: (action: ScmAction, signal: AbortSignal) => Promise<RemoteResult<ScmOperation>>
  readonly t: Translate
  readonly alive: MutableRefObject<boolean>
  readonly reload: (signal?: AbortSignal) => Promise<void>
  readonly snapshot: ScmSnapshotResult | null
  readonly begin: (label: string) => void
  readonly end: () => void
  readonly notify: (ok: boolean, text: string) => void
  readonly clearConfirm: () => void
  readonly setGraphOperation: (operation: GraphOperation | null) => void
  readonly setRecent: (commit: string | null) => void
}

/** The write entry the panel's buttons call. */
export interface ScmActionsState {
  readonly run: (label: string, action: ScmAction) => Promise<ScmOperation | null>
}

/**
 * Run one write operation and publish its outcome: busy label, localized notice,
 * graph highlight, and a reload.
 * @param options - the remote writer and the panel's notice and graph sinks.
 * @returns the write entry.
 */
export function useScmActions(options: ScmActionsOptions): ScmActionsState {
  const {
    act, t, alive, reload, snapshot, begin, end, notify, clearConfirm, setGraphOperation, setRecent,
  } = options

  const run = useCallback(async (label: string, action: ScmAction): Promise<ScmOperation | null> => {
    clearConfirm()
    begin(label)
    const controller = new AbortController()
    try {
      const result = await act(action, controller.signal)
      if (!alive.current) return null
      if (!result.ok) {
        notify(false, result.error.message)
        return null
      }
      const operation = result.value
      const key = CODE_KEYS[operation.code]
      // Failures name the stderr reason; only successes fall back to a canned line.
      const text = operation.ok
        ? (key === undefined ? operation.message : t(key))
        : (operation.message.length > 0 ? operation.message : t(key ?? 'notice.failed'))
      const output = operation.output.trim()
      const mergeCommit = action.kind === 'mergeInto'
        ? (/^[0-9a-f]{40,64}$/i.test(output) ? output : null)
        : action.kind === 'merge' ? operation.head ?? null : null
      const highlightsHead = action.kind === 'commitPending' || action.kind === 'commitAll' || action.kind === 'cherryPick'
        || action.kind === 'dropCommit' || action.kind === 'rebase' || action.kind === 'continueOperation' || mergeCommit !== null
      const head = mergeCommit ?? operation.head ?? null
      notify(operation.ok, operation.ok && highlightsHead && head !== null ? `${text} · ${head.slice(0, 7)}` : text)
      if (operation.ok) {
        setGraphOperation(null)
        if (highlightsHead && head !== null) setRecent(head)
        else setRecent(null)
        if (action.kind === 'createBranch') {
          setGraphOperation({ kind: 'createBranch', name: action.name, from: action.from ?? operation.head ?? null })
        } else if ((action.kind === 'pull' || action.kind === 'push') && snapshot !== null && snapshot.ok && snapshot.repo.branch !== null) {
          const local = snapshot.repo.branch
          const upstream = action.kind === 'pull'
            ? action.source ?? snapshot.repo.upstream
            : action.target ?? snapshot.repo.upstream ?? `origin/${local}`
          if (upstream !== null) setGraphOperation({ kind: action.kind, local, upstream })
        } else if ((action.kind === 'merge' || action.kind === 'mergeInto') && mergeCommit !== null) {
          const source = snapshot !== null && snapshot.ok
            ? snapshot.branches.find(branch => branch.name === action.source)?.head ?? action.source
            : action.source
          setGraphOperation({ kind: 'merge', commit: mergeCommit, source })
        }
      }
      await reload()
      return operation
    } finally {
      if (alive.current) end()
    }
  }, [act, t, alive, reload, snapshot, begin, end, notify, clearConfirm, setGraphOperation, setRecent])

  return { run }
}
